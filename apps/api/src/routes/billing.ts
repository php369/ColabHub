import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { PaymentRecord } from '../models/PaymentRecord';
import { Institute } from '../models/Institute';
import { User } from '../models/User';
import { sendNotification } from '../services/notifications/notificationService';
import { createCheckout, previewCheckout, createContinuationCheckout, CheckoutError } from '../services/paymentGateway/checkoutService';
import {
  getPlanChangeRequirements,
  requestPlanChange,
  createPlanChangeCheckout,
  cancelPendingPlanChange,
  summarizePendingReplacement,
  PlanChangeError,
  type RequestPlanChangeInput,
} from '../services/paymentGateway/planChangeService';
import { processRazorpayWebhook, WebhookVerificationError, deferUnlimitedPromoHold, isUnlimitedPromoHold, hasPaymentMethodSnapshot, resolvePaymentMethodFromSubscription } from '../services/paymentGateway/webhookService';
import { getRazorpayGateway } from '../services/paymentGateway/razorpayGateway';
import { gstinMatchesStateName, STANDARD_TIER_MONTHLY_PRICE_PAISE } from '../services/paymentGateway/pricingService';
import { computeRecurringSnapshot } from '../services/paymentGateway/promoRecurring';
import { PromoCode } from '../models/PromoCode';
import { config } from '../config/environment';
import { audit } from '../services/auditService';
import { invalidateInstituteCache, getEffectiveAccessState } from '../services/instituteService';
import { logger } from '../utils/logger';
import { invoicePdfFilename } from '../services/paymentGateway/invoiceService';
import { StorageService } from '../services/storageService';
import {
  beginAccessLockout,
  canResumeSubscription,
  computedRetentionEndsAt,
  loadInstituteByResumeToken,
  isBillingDeskOpen,
  isHonorPeriod,
  isContinuationPendingAuth,
  hasAuthorizedContinuation,
  canRequestResumeOrExport,
  isExportGrantActive,
  resolveNextBillingDate,
} from '../services/paymentGateway/billingLifecycle';
import { checkoutPreviewRateLimiter, onboardingCheckoutRateLimiter } from '../middleware/userRateLimit';

/**
 * M4/M3 billing routes.
 *
 * `POST /checkout` was admin-only in M4 (the throwaway verification entry point
 * MONETIZATION_PLAN.md's M4 section called for — checkout doesn't actually depend on M2's form; it
 * reads pre-filled state straight off the `Institute` document). M3 widens it to institute-admin
 * too, for the Billing page's "set up payment" action — see the route below for why that's the
 * only payment-method action M3 exposes (never "retry"/"update" an existing subscription).
 *
 * `POST /webhook` is intentionally unauthenticated — Razorpay has no user JWT to send. It bypasses
 * `authenticate` (and therefore the `accessState` gate) entirely, same free pass `/auth/me`
 * already gets, and is exempted from the global rate limiter (see middleware/userRateLimit.ts) so
 * a legitimate Razorpay retry burst can't get 429'd.
 *
 * `GET /status` and `GET /invoices` are institute-admin-scoped (MD2: billing access must survive
 * `suspended-non-payment` — see middleware/auth.ts's exemption for this route prefix) plus
 * global-admin for support/debugging.
 */

const router = Router();

const checkoutSchema = z.object({
  // M3: optional now that institute-admin can call this too — it never supplies its own
  // instituteId (see the pin below), only the global admin does. Presence for an admin caller is
  // checked manually below so the error stays a clean VALIDATION_ERROR either way.
  instituteId: z.string().min(1).optional(),
  promoCode: z.string().trim().max(40).optional(),
});

router.post('/checkout', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: parsed.error.errors },
    });
  }
  // M3: never trust a non-admin caller's own instituteId claim — same pattern as every other
  // MD7-widened route. An institute-admin can only ever open checkout for their own institute.
  const instituteId = req.user!.role === 'institute-admin' ? req.user!.instituteId! : parsed.data.instituteId;
  if (!instituteId) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'instituteId is required' },
    });
  }
  try {
    const institute = await Institute.findById(instituteId);
    if (!institute) {
      return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
    }
    const result = isHonorPeriod(institute) || isContinuationPendingAuth(institute)
      ? await createContinuationCheckout(instituteId)
      : await createCheckout({ instituteId, promoCode: parsed.data.promoCode });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

/* ------------------------------------------------------------------ *
 * MD17–MD20 — Standard <-> Institution tier changes.
 * institute-admin only; the target is always the caller's own institute.
 * ------------------------------------------------------------------ */

function sendPlanChangeError(res: Response, error: unknown): boolean {
  if (error instanceof PlanChangeError) {
    res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    return true;
  }
  if (error instanceof CheckoutError) {
    res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    return true;
  }
  return false;
}

router.get('/plan-change/requirements', authenticate, authorize('institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const data = await getPlanChangeRequirements(req.user!.instituteId!);
  res.json({ success: true, data });
}));

const planChangeSchema = z.object({
  targetPlan: z.enum(['standard', 'institution']),
  // Institution-upgrade only: the total seat count, as the onboarding wizard collects it.
  seatLimit: z.number().int().min(1).max(10_000_000).optional(),
  note: z.string().trim().max(2000).optional(),
  effectiveMode: z.enum(['immediate', 'cycle-end']).optional(),
}).strict();

router.post('/plan-change', authenticate, authorize('institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = planChangeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: parsed.error.errors } });
  }
  try {
    const data = await requestPlanChange(req.user!.instituteId!, parsed.data as RequestPlanChangeInput);
    res.status(201).json({ success: true, data });
  } catch (error) {
    if (!sendPlanChangeError(res, error)) throw error;
  }
}));

router.post('/plan-change/checkout', authenticate, authorize('institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  try {
    const data = await createPlanChangeCheckout(req.user!.instituteId!);
    res.status(201).json({ success: true, data });
  } catch (error) {
    if (!sendPlanChangeError(res, error)) throw error;
  }
}));

router.post('/plan-change/cancel', authenticate, authorize('institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  try {
    const data = await cancelPendingPlanChange(req.user!.instituteId!);
    res.json({ success: true, data });
  } catch (error) {
    if (!sendPlanChangeError(res, error)) throw error;
  }
}));

// No `authenticate` — Razorpay sends no user token. Body arrives as a raw Buffer (see app.ts's
// route-specific express.raw() registered ahead of the global express.json()).
router.post('/webhook', asyncHandler(async (req: Request, res: Response) => {
  const signature = req.headers['x-razorpay-signature'] as string | undefined;
  const eventId = req.headers['x-razorpay-event-id'] as string | undefined;
  const rawBody = req.body as Buffer;

  try {
    await processRazorpayWebhook(rawBody, signature, eventId);
    res.status(200).json({ success: true });
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      logger.warn(`Razorpay webhook rejected: ${error.message}`);
      return res.status(400).json({ success: false, error: { code: 'WEBHOOK_VERIFICATION_FAILED', message: error.message } });
    }
    // A real processing failure: return 5xx so Razorpay retries, rather than silently dropping
    // an event the dedupe ledger has already recorded as "received" — asyncHandler forwards to
    // errorHandler, which returns 500.
    throw error;
  }
}));

function resumeUnavailableResponse(res: Response) {
  return res.status(404).json({
    success: false,
    error: { code: 'RESUME_LINK_INVALID', message: 'This resume link is invalid or has expired.' },
  });
}

router.get('/resume/:token', checkoutPreviewRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const institute = await loadInstituteByResumeToken(req.params.token);
  if (!institute) return resumeUnavailableResponse(res);
  const preview = await previewCheckout({ instituteId: String(institute._id) });
  res.json({
    success: true,
    data: {
      instituteName: institute.name,
      legalName: institute.legalName,
      retentionEndsAt: computedRetentionEndsAt(institute),
      pointOfContact: institute.pointOfContact,
      cycleOneAmountPaise: preview.totalPaise,
      subtotalPaise: preview.subtotalPaise,
      taxPaise: preview.taxPaise,
    },
  });
}));

router.post('/resume/:token', onboardingCheckoutRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const institute = await loadInstituteByResumeToken(req.params.token);
  if (!institute) return resumeUnavailableResponse(res);
  try {
    const result = await createCheckout({ instituteId: String(institute._id), viaResumeToken: true });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

router.post('/request-resume', authenticate, authorize('institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.user!.instituteId);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (!canRequestResumeOrExport(institute)) {
    return res.status(403).json({
      success: false,
      error: { code: 'REQUEST_WINDOW_CLOSED', message: 'The 7-day window to request restore has ended. Contact ColabHub.' },
    });
  }
  if (institute.resumeRequestedAt) {
    return res.json({ success: true, data: { alreadyRequested: true, requestedAt: institute.resumeRequestedAt } });
  }
  institute.resumeRequestedAt = new Date();
  await institute.save();
  invalidateInstituteCache();
  await notifyPlatformAdmins('billing.resume-requested', {
    instituteName: institute.name,
    pocName: institute.pointOfContact?.name ?? '',
  });
  await audit({ req, action: 'billing.resume-requested', entity: 'Institute', entityId: institute._id });
  res.json({ success: true, data: { requestedAt: institute.resumeRequestedAt } });
}));

router.post('/request-export', authenticate, authorize('institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.user!.instituteId);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (!canRequestResumeOrExport(institute)) {
    return res.status(403).json({
      success: false,
      error: { code: 'REQUEST_WINDOW_CLOSED', message: 'The 7-day window to request an export has ended. Contact ColabHub.' },
    });
  }
  if (institute.exportRequestedAt) {
    return res.json({ success: true, data: { alreadyRequested: true, requestedAt: institute.exportRequestedAt } });
  }
  institute.exportRequestedAt = new Date();
  await institute.save();
  invalidateInstituteCache();
  await notifyPlatformAdmins('billing.export-requested', {
    instituteName: institute.name,
    pocName: institute.pointOfContact?.name ?? '',
  });
  await audit({ req, action: 'billing.export-requested', entity: 'Institute', entityId: institute._id });
  res.json({ success: true, data: { requestedAt: institute.exportRequestedAt } });
}));

async function notifyPlatformAdmins(templateKey: string, data: Record<string, string>) {
  const admins = await User.find({ role: 'admin' }).select('_id email');
  for (const admin of admins) {
    await sendNotification({
      userId: admin._id,
      email: admin.email,
      templateKey,
      data,
      channels: admin.email ? ['in-app', 'email'] : ['in-app'],
    });
  }
}

function resolveScopedInstituteId(req: Request): string | undefined {
  return req.user!.role === 'admin' ? (req.query.instituteId as string | undefined) : req.user!.instituteId;
}

router.get('/status', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveScopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const institute = await Institute.findById(instituteId).select(
    'plan requestedTier seatLimit adminSetPrice accessState billingStatus nextBillingDate gracePeriodEndsAt accessSuspendedAt dataRetentionEndsAt dataPurgedAt razorpaySubscriptionId paymentMethodStatus billToUniversity legalName gstin billingAddress payerAddress cancelAtCycleEnd cardOnFile recurringCycleAmounts appliedPromoCode promoEndsAfterPaidCount pointOfContact.name pointOfContact.email pointOfContact.phone billingDeskEndsAt resumeRequestedAt exportRequestedAt exportGrantExpiresAt continuationSubscriptionId continuationStartsAt pendingReplacement'
  );
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  // M3.1: the billing portal's Checkout.js card-change modal needs this key id client-side —
  // it's Razorpay's *public* key (the counterpart to the secret used server-side), the same one
  // every Checkout.js integration on this site already embeds in page source, so returning it
  // here is not a credential leak. Omitted (undefined) in log-only mode, same as everywhere else.
  const razorpayKeyId = config.RAZORPAY_KEY_ID;
  if (isUnlimitedPromoHold(institute) && institute.razorpaySubscriptionId) {
    await deferUnlimitedPromoHold(institute);
  }
  let nextBillingDate = institute.nextBillingDate;
  if (institute.razorpaySubscriptionId && !institute.cancelAtCycleEnd && !institute.continuationSubscriptionId) {
    try {
      const live = await getRazorpayGateway().fetchSubscription(institute.razorpaySubscriptionId);
      const resolved = await resolveNextBillingDate(institute, {
        chargeAt: live.chargeAt,
        startAt: live.startAt,
        paidCount: live.paidCount,
      });
      nextBillingDate = resolved;
      const storedMs = institute.nextBillingDate?.getTime();
      const resolvedMs = resolved?.getTime();
      if (storedMs !== resolvedMs) {
        if (resolved) {
          await Institute.updateOne({ _id: institute._id }, { $set: { nextBillingDate: resolved } });
        } else {
          await Institute.updateOne({ _id: institute._id }, { $unset: { nextBillingDate: '' } });
        }
        invalidateInstituteCache();
      }
    } catch (error) {
      logger.debug('Could not sync nextBillingDate from Razorpay', {
        instituteId: String(institute._id),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  // Backfill the payment-method snapshot for checkouts that never had a charge to read it from
  // (₹0 / 100%-off recurring, where `subscription.charged` never fires). Self-disabling — only
  // runs while cardOnFile is empty; no-ops in log-only mode.
  if (institute.razorpaySubscriptionId && !hasPaymentMethodSnapshot(institute.cardOnFile)) {
    try {
      const snapshot = await resolvePaymentMethodFromSubscription(institute.razorpaySubscriptionId);
      if (snapshot) {
        await Institute.updateOne({ _id: institute._id }, { $set: { cardOnFile: snapshot } });
        institute.cardOnFile = snapshot;
        invalidateInstituteCache();
      }
    } catch (error) {
      logger.debug('Could not backfill payment-method snapshot on billing status', {
        instituteId: String(institute._id),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const data = institute.toJSON();
  if (nextBillingDate) data.nextBillingDate = nextBillingDate;
  data.accessState = getEffectiveAccessState(institute);
  const retentionEndsAt = computedRetentionEndsAt(institute);
  res.json({
    success: true,
    data: {
      ...data,
      razorpayKeyId,
      dataRetentionEndsAt: retentionEndsAt,
      canExport: isExportGrantActive(institute),
      canResume: canResumeSubscription(institute),
      canKeepSubscription: isHonorPeriod(institute) || isContinuationPendingAuth(institute),
      continuationPending: isContinuationPendingAuth(institute),
      continuationAuthorized: hasAuthorizedContinuation(institute),
      billingDeskOpen: isBillingDeskOpen(institute),
      canRequestResume: canRequestResumeOrExport(institute) && !institute.resumeRequestedAt,
      canRequestExport: canRequestResumeOrExport(institute) && !institute.exportRequestedAt,
      resumeRequestedAt: institute.resumeRequestedAt,
      exportRequestedAt: institute.exportRequestedAt,
      billingDeskEndsAt: institute.billingDeskEndsAt,
      exportGrantExpiresAt: institute.exportGrantExpiresAt,
      cancelAtCycleEnd: !!institute.cancelAtCycleEnd && !hasAuthorizedContinuation(institute),
      // MD17–MD20: a scheduled/in-flight tier change, if any (drives the Billing "Plan" section).
      planChange: summarizePendingReplacement(institute),
    },
  });
}));

// M3: same shape/caps as institutes.ts's billingAddressInputSchema / Institute.ts's
// BillingAddressSchema — the billing-edit form's own copy, since institutes.ts doesn't export it.
const billingAddressSchema = z.object({
  line1: z.string().trim().min(1).max(300),
  line2: z.string().trim().max(300).optional(),
  city: z.string().trim().min(1).max(100),
  district: z.string().trim().max(100).optional(),
  state: z.string().trim().min(1).max(100),
  pin: z.string().trim().min(1).max(12),
  country: z.string().trim().max(100).optional(),
});

const billingDetailsSchema = z.object({
  billToUniversity: z.boolean(),
  legalName: z.string().trim().max(200).optional(),
  gstin: z.string().trim().toUpperCase().max(15).regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Enter a valid 15-character GSTIN').optional(),
  billingAddress: billingAddressSchema.optional(),
  payerAddress: billingAddressSchema.optional(),
}).strict();

/**
 * PATCH /billing/details — M3: the Billing page's editable legal name / GSTIN / billing address /
 * reimbursement-toggle section (MONETIZATION_PLAN.md M3's "editable billing/tax details section").
 * Same cross-field validation institutes.ts's onboarding submit runs (MD12), reused here rather
 * than re-derived, since this affects only *future* invoices — issued ones are immutable snapshots
 * on their own PaymentRecord.
 *
 * M4's deferral note (checkoutService.ts's `recurringCycleAmounts` comment): an institute that
 * changes its billing-address state after signup got a stale CGST/SGST-vs-IGST split on every
 * recurring invoice until this route existed to fix it. It's a pure recompute off already-known
 * inputs (no Razorpay call, `computeCycleAmounts` already has its own test coverage) — done here,
 * every time the addressee state could plausibly have changed, rather than left deferred again.
 */
router.patch('/details', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveScopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }

  const parsed = billingDetailsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid billing details', details: parsed.error.errors },
    });
  }
  const data = parsed.data;

  // MD12: cross-field requiredness the schema itself can't express, plus the GSTIN-state
  // cross-check — same specific inline errors institutes.ts's onboarding submit uses.
  if (data.billToUniversity) {
    if (!data.legalName || !data.gstin || !data.billingAddress) {
      return res.status(400).json({
        success: false,
        error: { code: 'UNIVERSITY_DETAILS_INCOMPLETE', message: 'University legal name, GSTIN, and billing address are required' },
      });
    }
    if (!gstinMatchesStateName(data.gstin, data.billingAddress.state)) {
      return res.status(400).json({
        success: false,
        error: { code: 'GSTIN_STATE_MISMATCH', message: "The GSTIN's embedded state code does not match the billing address state — since state is derived from the PIN code, double-check the GSTIN" },
      });
    }
  } else if (!data.payerAddress) {
    return res.status(400).json({
      success: false,
      error: { code: 'PAYER_ADDRESS_MISSING', message: 'Your billing address is required' },
    });
  }

  const institute = await Institute.findById(instituteId);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }

  const before = {
    billToUniversity: institute.billToUniversity,
    legalName: institute.legalName,
    gstin: institute.gstin,
    billingAddress: institute.billingAddress,
    payerAddress: institute.payerAddress,
  };

  institute.billToUniversity = data.billToUniversity;
  institute.legalName = data.billToUniversity ? data.legalName : undefined;
  institute.gstin = data.billToUniversity ? data.gstin : undefined;
  // Cast: same zod-refine-vs-strictNullChecks-off quirk as institutes.ts's onboarding submit —
  // the UNIVERSITY_DETAILS_INCOMPLETE/PAYER_ADDRESS_MISSING check above already guarantees
  // whichever address is kept here is fully present.
  institute.billingAddress = data.billToUniversity ? (data.billingAddress as { line1: string; city: string; state: string; pin: string; line2?: string; country?: string }) : undefined;
  institute.payerAddress = data.billToUniversity ? undefined : (data.payerAddress as { line1: string; city: string; state: string; pin: string; line2?: string; country?: string });

  // Recompute the frozen cycle-2+ split only when there's a live recurring subscription and a
  // known monthly amount to recompute it from — a not-yet-subscribed or comped/waived institute
  // has nothing to recompute.
  const monthlyAmountPaise = institute.plan === 'standard'
    ? STANDARD_TIER_MONTHLY_PRICE_PAISE
    : institute.plan === 'institution'
      ? institute.adminSetPrice
      : undefined;
  if (institute.razorpaySubscriptionId && monthlyAmountPaise) {
    const providerState = config.PROVIDER_ADDRESS_STATE;
    const addresseeState = institute.billToUniversity ? institute.billingAddress!.state : institute.payerAddress!.state;
    const sameState = !!providerState && addresseeState.trim().toLowerCase() === providerState.trim().toLowerCase();
    let recurringPromo: { discountType: 'percent' | 'flat'; discountValue: number } | undefined;
    if (institute.appliedPromoCode) {
      const applied = await PromoCode.findOne({ code: institute.appliedPromoCode, active: true, duration: 'recurring' });
      if (applied) recurringPromo = { discountType: applied.discountType, discountValue: applied.discountValue };
    }
    institute.recurringCycleAmounts = computeRecurringSnapshot(monthlyAmountPaise, sameState, recurringPromo);
  }

  await institute.save();
  invalidateInstituteCache();

  await audit({
    req,
    action: 'billing.details-updated',
    entity: 'Institute',
    entityId: institute._id,
    before,
    after: {
      billToUniversity: institute.billToUniversity,
      legalName: institute.legalName,
      gstin: institute.gstin,
      billingAddress: institute.billingAddress,
      payerAddress: institute.payerAddress,
    },
  });

  res.json({
    success: true,
    data: {
      billToUniversity: institute.billToUniversity,
      legalName: institute.legalName,
      gstin: institute.gstin,
      billingAddress: institute.billingAddress,
      payerAddress: institute.payerAddress,
      recurringCycleAmounts: institute.recurringCycleAmounts,
    },
  });
}));

/**
 * GET /invoices — ColabHub ledger only (MD11). Hosted page is `/billing/invoice/{ourInvoiceNumber}`.
 */
router.get('/invoices', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveScopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const records = await PaymentRecord.find({ instituteId }).sort({ timestamp: -1 }).limit(100);
  res.json({ success: true, data: records.map((rec) => rec.toJSON()) });
}));

function providerFromConfig() {
  return {
    legalName: config.PROVIDER_LEGAL_NAME ?? 'ColabHub',
    gstin: config.PROVIDER_GSTIN,
    line1: config.PROVIDER_ADDRESS_LINE1,
    city: config.PROVIDER_ADDRESS_CITY,
    state: config.PROVIDER_ADDRESS_STATE,
    pin: config.PROVIDER_ADDRESS_PIN,
    country: config.PROVIDER_ADDRESS_COUNTRY ?? 'India',
    email: config.INVOICE_EMAIL ?? 'info@colabhub.in',
  };
}

async function loadScopedInvoice(req: Request, invoiceNumber: string) {
  const record = await PaymentRecord.findOne({ ourInvoiceNumber: invoiceNumber, status: 'success' });
  if (!record) return null;
  if (req.user!.role !== 'admin' && String(record.instituteId) !== req.user!.instituteId) {
    return null;
  }
  const institute = await Institute.findById(record.instituteId).select('name plan requestedTier cardOnFile');
  return { record, institute };
}

function hostedInvoicePayload(record: InstanceType<typeof PaymentRecord>, institute: { name?: string; plan?: string; requestedTier?: string; cardOnFile?: unknown } | null) {
  const periodEnd = new Date(record.timestamp);
  periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1);
  const discountPct = record.subtotal > 0 ? Math.round((record.discountAmount / record.subtotal) * 100) : 0;
  return {
    invoiceNumber: record.ourInvoiceNumber,
    filename: record.ourInvoiceNumber ? invoicePdfFilename(record.ourInvoiceNumber) : undefined,
    status: 'paid',
    timestamp: record.timestamp,
    periodStart: record.timestamp,
    periodEnd,
    subtotal: record.subtotal,
    discountAmount: record.discountAmount,
    promoCodeUsed: record.promoCodeUsed,
    promoPercentOff: record.discountAmount > 0 ? discountPct : undefined,
    taxAmount: record.taxAmount,
    total: record.total,
    billedTo: record.billedTo,
    payer: record.payer,
    addressee: record.addressee,
    provider: providerFromConfig(),
    instituteName: institute?.name,
    planLabel: institute?.plan === 'institution' || institute?.requestedTier === 'institution'
      ? 'ColabHub Institution'
      : 'ColabHub Standard',
    paymentMethod: institute?.cardOnFile,
  };
}

router.get('/invoices/:invoiceNumber/pdf', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const loaded = await loadScopedInvoice(req, req.params.invoiceNumber);
  if (!loaded?.record.ourInvoiceUrl) {
    return res.status(404).json({ success: false, error: { code: 'INVOICE_NOT_FOUND', message: 'Invoice not found' } });
  }
  const { record } = loaded;
  const filename = record.ourInvoiceNumber ? invoicePdfFilename(record.ourInvoiceNumber) : 'Invoice.pdf';
  try {
    const file = await StorageService.downloadObject(record.ourInvoiceUrl);
    res.setHeader('Content-Type', file.contentType || 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(file.data);
  } catch {
    return res.status(404).json({ success: false, error: { code: 'INVOICE_NOT_FOUND', message: 'Invoice file is unavailable' } });
  }
}));

router.get('/invoices/:invoiceNumber', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const loaded = await loadScopedInvoice(req, req.params.invoiceNumber);
  if (!loaded) {
    return res.status(404).json({ success: false, error: { code: 'INVOICE_NOT_FOUND', message: 'Invoice not found' } });
  }
  res.json({ success: true, data: hostedInvoicePayload(loaded.record, loaded.institute) });
}));

const CYCLE_END_CANCEL_STATUSES = new Set(['active', 'pending', 'halted']);
const ALREADY_ENDED_STATUSES = new Set(['cancelled', 'completed', 'expired']);

function hasPortalAccess(institute: { accessState?: string | null }): boolean {
  return !!institute.accessState && institute.accessState !== 'cancelled';
}

/**
 * POST /cancel — Razorpay cycle-end when a billing cycle is in progress; immediate on Razorpay
 * when the sub is only authenticated/paused/created (cycle-end is a 400, especially e-mandate).
 * If the institute already has portal access, we still honor the remaining cycle ourselves:
 * `accessState` flips only when `nextBillingDate` passes (webhook + lazy gate + job).
 */
router.post('/cancel', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveScopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const institute = await Institute.findById(instituteId);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (!institute.razorpaySubscriptionId) {
    return res.status(400).json({ success: false, error: { code: 'NO_SUBSCRIPTION', message: 'There is no active subscription to cancel' } });
  }
  if (institute.cancelAtCycleEnd || institute.accessState === 'cancelled') {
    return res.status(400).json({ success: false, error: { code: 'ALREADY_CANCELLING', message: 'A cancellation is already scheduled for this subscription' } });
  }

  const gateway = getRazorpayGateway();
  let liveStatus: string | undefined;
  let liveChargeAt: number | null = null;
  try {
    const live = await gateway.fetchSubscription(institute.razorpaySubscriptionId);
    liveStatus = live.status;
    liveChargeAt = live.chargeAt;
  } catch (err) {
    logger.warn(`Razorpay fetchSubscription failed before cancel for institute ${institute._id}: ${(err as Error).message}`);
  }

  if (liveStatus && ALREADY_ENDED_STATUSES.has(liveStatus)) {
    institute.cancelAtCycleEnd = true;
    institute.cancelReason = 'user-requested';
    if (hasPortalAccess(institute) && (institute.nextBillingDate || liveChargeAt)) {
      if (!institute.nextBillingDate && liveChargeAt) {
        institute.nextBillingDate = new Date(liveChargeAt * 1000);
      }
      await institute.save();
      invalidateInstituteCache();
      await audit({
        req,
        action: 'billing.cancel-requested',
        entity: 'Institute',
        entityId: institute._id,
        after: { subscriptionId: institute.razorpaySubscriptionId, reconciled: liveStatus, honorUntil: institute.nextBillingDate },
      });
      return res.json({
        success: true,
        data: { cancelAtCycleEnd: true, immediate: false, effectiveAt: institute.nextBillingDate },
      });
    }
    institute.billingStatus = 'cancelled';
    institute.accessState = 'cancelled';
    beginAccessLockout(institute);
    await institute.save();
    invalidateInstituteCache();
    await audit({
      req,
      action: 'billing.cancel-requested',
      entity: 'Institute',
      entityId: institute._id,
      after: { subscriptionId: institute.razorpaySubscriptionId, reconciled: liveStatus },
    });
    return res.json({ success: true, data: { cancelAtCycleEnd: false, immediate: true, effectiveAt: new Date().toISOString() } });
  }

  const razorpayCycleEnd = !liveStatus || CYCLE_END_CANCEL_STATUSES.has(liveStatus);
  try {
    await gateway.cancelSubscription(institute.razorpaySubscriptionId, razorpayCycleEnd);
  } catch (err) {
    if (razorpayCycleEnd) {
      try {
        await gateway.cancelSubscription(institute.razorpaySubscriptionId, false);
      } catch (retryErr) {
        logger.error(`Razorpay cancelSubscription failed for institute ${institute._id} (subscription ${institute.razorpaySubscriptionId}): ${(retryErr as Error).message}`);
        return res.status(502).json({
          success: false,
          error: { code: 'RAZORPAY_CANCEL_FAILED', message: 'Could not cancel your subscription with Razorpay right now — please try again shortly or contact support.' },
        });
      }
    } else {
      logger.error(`Razorpay cancelSubscription failed for institute ${institute._id} (subscription ${institute.razorpaySubscriptionId}): ${(err as Error).message}`);
      return res.status(502).json({
        success: false,
        error: { code: 'RAZORPAY_CANCEL_FAILED', message: 'Could not cancel your subscription with Razorpay right now — please try again shortly or contact support.' },
      });
    }
  }

  if (liveChargeAt && !institute.nextBillingDate) {
    institute.nextBillingDate = new Date(liveChargeAt * 1000);
  }
  if (hasPortalAccess(institute) && !institute.nextBillingDate) {
    institute.nextBillingDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }

  institute.cancelAtCycleEnd = true;
  institute.cancelReason = 'user-requested';
  const honorUntilCycleEnd = hasPortalAccess(institute) && !!institute.nextBillingDate && institute.nextBillingDate.getTime() > Date.now();
  if (!honorUntilCycleEnd) {
    institute.billingStatus = 'cancelled';
    institute.accessState = 'cancelled';
    beginAccessLockout(institute);
  }
  await institute.save();
  invalidateInstituteCache();

  await audit({
    req,
    action: 'billing.cancel-requested',
    entity: 'Institute',
    entityId: institute._id,
    after: { subscriptionId: institute.razorpaySubscriptionId, effectiveAt: institute.nextBillingDate, immediate: !honorUntilCycleEnd },
  });

  res.json({
    success: true,
    data: {
      cancelAtCycleEnd: honorUntilCycleEnd,
      immediate: !honorUntilCycleEnd,
      effectiveAt: honorUntilCycleEnd ? institute.nextBillingDate : new Date().toISOString(),
    },
  });
}));

export default router;
