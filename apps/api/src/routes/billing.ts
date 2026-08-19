import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { PaymentRecord } from '../models/PaymentRecord';
import { Institute } from '../models/Institute';
import { createCheckout, CheckoutError } from '../services/paymentGateway/checkoutService';
import { processRazorpayWebhook, WebhookVerificationError } from '../services/paymentGateway/webhookService';
import { getRazorpayGateway } from '../services/paymentGateway/razorpayGateway';
import { gstinMatchesStateName, STANDARD_TIER_MONTHLY_PRICE_PAISE } from '../services/paymentGateway/pricingService';
import { computeRecurringSnapshot } from '../services/paymentGateway/promoRecurring';
import { PromoCode } from '../models/PromoCode';
import { config } from '../config/environment';
import { audit } from '../services/auditService';
import { invalidateInstituteCache } from '../services/instituteService';
import { logger } from '../utils/logger';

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
    const result = await createCheckout({ instituteId, promoCode: parsed.data.promoCode });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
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

function resolveScopedInstituteId(req: Request): string | undefined {
  return req.user!.role === 'admin' ? (req.query.instituteId as string | undefined) : req.user!.instituteId;
}

router.get('/status', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveScopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const institute = await Institute.findById(instituteId).select(
    'plan requestedTier seatLimit expectedStudentCount accessState billingStatus nextBillingDate gracePeriodEndsAt razorpaySubscriptionId paymentMethodStatus billToUniversity legalName gstin billingAddress payerAddress cancelAtCycleEnd cardOnFile recurringCycleAmounts pointOfContact.name pointOfContact.email pointOfContact.phone'
  );
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  // M3.1: the billing portal's Checkout.js card-change modal needs this key id client-side —
  // it's Razorpay's *public* key (the counterpart to the secret used server-side), the same one
  // every Checkout.js integration on this site already embeds in page source, so returning it
  // here is not a credential leak. Omitted (undefined) in log-only mode, same as everywhere else.
  const razorpayKeyId = config.RAZORPAY_KEY_ID;
  res.json({ success: true, data: { ...institute.toJSON(), razorpayKeyId } });
}));

// M3: same shape/caps as institutes.ts's billingAddressInputSchema / Institute.ts's
// BillingAddressSchema — the billing-edit form's own copy, since institutes.ts doesn't export it.
const billingAddressSchema = z.object({
  line1: z.string().trim().min(1).max(300),
  line2: z.string().trim().max(300).optional(),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  pin: z.string().trim().min(1).max(12),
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
        error: { code: 'GSTIN_STATE_MISMATCH', message: "The GSTIN's embedded state code does not match the billing address state" },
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
  institute.billingAddress = data.billToUniversity ? (data.billingAddress as { line1: string; city: string; state: string; pin: string; line2?: string }) : undefined;
  institute.payerAddress = data.billToUniversity ? undefined : (data.payerAddress as { line1: string; city: string; state: string; pin: string; line2?: string });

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
 * GET /invoices — joins our own invoice ledger (PaymentRecord, MD11) with Razorpay's own
 * subscription-invoice records (short_url, its own invoice id) by `razorpayPaymentId`, so the
 * billing portal can show both references per row without a second client-side round trip.
 * Razorpay side is best-effort: a live-API hiccup here must not break loading of our own
 * (authoritative) invoice history, so failures are logged and swallowed, not surfaced as a 500.
 */
router.get('/invoices', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveScopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const records = await PaymentRecord.find({ instituteId }).sort({ timestamp: -1 }).limit(100);

  const institute = await Institute.findById(instituteId).select('razorpaySubscriptionId');
  const gateway = getRazorpayGateway();
  let razorpayByPaymentId = new Map<string, { shortUrl: string | null }>();
  if (institute?.razorpaySubscriptionId && gateway.mode === 'razorpay') {
    try {
      const invoices = await gateway.fetchSubscriptionInvoices(institute.razorpaySubscriptionId);
      razorpayByPaymentId = new Map(invoices.filter((inv) => inv.paymentId).map((inv) => [inv.paymentId as string, { shortUrl: inv.shortUrl }]));
    } catch (err) {
      logger.warn(`Razorpay invoice fetch failed for subscription ${institute.razorpaySubscriptionId} — showing our own invoices only: ${(err as Error).message}`);
    }
  }

  const data = records.map((rec) => ({
    ...rec.toJSON(),
    razorpayInvoiceUrl: rec.razorpayPaymentId ? razorpayByPaymentId.get(rec.razorpayPaymentId)?.shortUrl ?? null : null,
  }));
  res.json({ success: true, data });
}));

/**
 * POST /cancel — cycle-end cancellation only (locked product decision: full access continues
 * through the already-paid cycle). Records the *request*; `institute.accessState` is only ever
 * flipped to 'cancelled' by the `subscription.cancelled` webhook once Razorpay actually ends it
 * (webhookService.ts's handleSubscriptionCancelled) — never here, so this route can't race a
 * webhook that arrives before its own response does.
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

  try {
    await getRazorpayGateway().cancelSubscription(institute.razorpaySubscriptionId, true);
  } catch (err) {
    // Razorpay's own API is the source of truth on whether this specific subscription can be
    // cancelled (e.g. rejects a subscription that never completed its first authorization) — a
    // raw 500 here would be exactly the kind of edge case this route exists to handle gracefully.
    // Nothing is persisted above this point, so a retry after the underlying issue is resolved is
    // always safe.
    logger.error(`Razorpay cancelSubscription failed for institute ${institute._id} (subscription ${institute.razorpaySubscriptionId}): ${(err as Error).message}`);
    return res.status(502).json({
      success: false,
      error: { code: 'RAZORPAY_CANCEL_FAILED', message: 'Could not cancel your subscription with Razorpay right now — please try again shortly or contact support.' },
    });
  }
  institute.cancelAtCycleEnd = true;
  institute.cancelReason = 'user-requested';
  await institute.save();
  invalidateInstituteCache();

  await audit({
    req,
    action: 'billing.cancel-requested',
    entity: 'Institute',
    entityId: institute._id,
    after: { subscriptionId: institute.razorpaySubscriptionId, effectiveAt: institute.nextBillingDate },
  });

  res.json({ success: true, data: { cancelAtCycleEnd: true, effectiveAt: institute.nextBillingDate } });
}));

export default router;
