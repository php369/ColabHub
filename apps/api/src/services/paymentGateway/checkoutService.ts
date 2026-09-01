import mongoose from 'mongoose';
import { Institute, IInstitute } from '../../models/Institute';
import { PromoCode, IPromoCode } from '../../models/PromoCode';
import { PaymentRecord } from '../../models/PaymentRecord';
import { PlatformBillingConfig } from '../../models/PlatformBillingConfig';
import { getRazorpayGateway, isRazorpayBillable, RAZORPAY_MIN_AMOUNT_PAISE, UNLIMITED_PROMO_HOLD_SECONDS } from './razorpayGateway';
import { finalizeAuthorizedCheckout, isAuthorizedSubscriptionStatus } from './webhookService';
import { computeCycleAmounts, gstinMatchesStateName, CycleAmounts, DiscountInput, STANDARD_TIER_MONTHLY_PRICE_PAISE } from './pricingService';
import {
  freezeRecurringCycleAmounts,
  planAmountPaise,
} from './promoRecurring';
import { config } from '../../config/environment';
import { audit } from '../auditService';
import { getEffectiveAccessState, invalidateInstituteCache } from '../instituteService';
import { logger } from '../../utils/logger';
import { canResumeSubscription, isDataPurged, isHonorPeriod, continuationStartUnix, isContinuationPendingAuth, applyAuthorizedContinuation } from './billingLifecycle';

/**
 * M4: server-side checkout orchestration. The client only ever supplies an institute id and an
 * optional promo code — every amount is computed here, never trusted from the request body.
 */

export class CheckoutError extends Error {
  constructor(public code: string, message: string, public statusCode = 400) {
    super(message);
    this.name = 'CheckoutError';
  }
}

// MD4: rolling anniversary billing from the subscription's own start date, not calendar-month
// anchored. 30 days is the deliberate choice within MD4's "30/31-day" allowance.
// Exported for planChangeService (MD17) — a tier change's replacement sub uses the same anchor.
export const BILLING_PERIOD_SECONDS = 30 * 24 * 60 * 60;
/**
 * NPCI eNACH / UPI Autopay mandate tenure is capped per category (typically 30 years).
 * Razorpay allows total_count 1200 (100 years) on the Subscription API, but NPCI then
 * rejects the mandate with reason 924 ("Range between Start-date and End-date exceeds
 * tenure months defined in the category of mandate"). 360 monthly cycles = 30 years.
 */
export const MAX_TOTAL_COUNT = 360;
/** Must match razorpayGateway.ts log-only createPlan ids. */
const LOG_ONLY_PLAN_ID_PREFIX = 'plan_logonly_';

function isUsableCachedPlanId(planId: string | undefined, gatewayMode: 'razorpay' | 'log-only'): boolean {
  if (!planId) return false;
  if (planId.startsWith(LOG_ONLY_PLAN_ID_PREFIX)) return gatewayMode === 'log-only';
  return true;
}

function isUnknownRazorpayIdError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /id provided is invalid or could not be found/i.test(message);
}

export function mapGatewayError(error: unknown): CheckoutError {
  if (error instanceof CheckoutError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const statusMatch = message.match(/Razorpay API error (\d+)/);
  const status = statusMatch ? Number(statusMatch[1]) : 502;
  logger.error('Razorpay gateway error during checkout', { message: message.slice(0, 500), status });
  if (status >= 500) {
    return new CheckoutError(
      'GATEWAY_UNAVAILABLE',
      'Payment service is temporarily unavailable. Please try again in a moment.',
      502,
    );
  }
  return new CheckoutError(
    'GATEWAY_REJECTED',
    'Payment could not be started. Please try again, or contact support if this continues.',
    400,
  );
}

export async function resolveStandardPlanId(forceRecreate = false): Promise<string> {
  const gateway = getRazorpayGateway();
  const existing = await PlatformBillingConfig.findById('singleton');
  const cached = existing?.standardPlanId;
  if (!forceRecreate && isUsableCachedPlanId(cached, gateway.mode)) return cached!;

  const plan = await gateway.createPlan({
    amountPaise: STANDARD_TIER_MONTHLY_PRICE_PAISE,
    name: 'Standard tier — monthly',
  });

  // $set (not $setOnInsert) so a stale Test/log-only id is overwritten after a live recreate.
  // Concurrent first checkouts may leave an unused orphan Plan on Razorpay — harmless.
  const doc = await PlatformBillingConfig.findOneAndUpdate(
    { _id: 'singleton' },
    { $set: { standardPlanId: plan.id } },
    { upsert: true, new: true },
  );
  return doc.standardPlanId ?? plan.id;
}

async function resolveInstitutionPlanId(institute: IInstitute, forceRecreate = false): Promise<string> {
  const gateway = getRazorpayGateway();
  if (!forceRecreate && isUsableCachedPlanId(institute.razorpayPlanId, gateway.mode)) {
    return institute.razorpayPlanId!;
  }
  if (!institute.adminSetPrice) {
    throw new CheckoutError('PRICE_NOT_SET', 'Institution-tier price has not been set by the platform owner yet.');
  }
  const plan = await gateway.createPlan({
    amountPaise: institute.adminSetPrice,
    name: `${institute.name} — Institution tier`,
  });
  institute.razorpayPlanId = plan.id;
  await institute.save();
  invalidateInstituteCache();
  return plan.id;
}

export interface CreateCheckoutInput {
  instituteId: string;
  promoCode?: string;
  /** Public /resume/:token only — authenticated billing checkout must not self-serve while locked. */
  viaResumeToken?: boolean;
}

export interface CreateCheckoutResult {
  paymentRecordId: string;
  razorpaySubscriptionId?: string;
  razorpayKeyId: string | undefined;
  cycleOneAmountPaise: number;
  cycleTwoAmountPaise: number;
  // M2/M4 checkout redesign: the client renders its own subtotal/discount/tax/total breakdown
  // (Stripe-style summary) instead of only showing the final `cycleOneAmountPaise` — every figure
  // still comes from server-side pricingService math, never recomputed client-side.
  subtotalPaise: number;
  discountAmountPaise: number;
  taxPaise: number;
  promoCode?: string;
  /** True when Razorpay already authorized this checkout — do not reopen Checkout.js. */
  paymentComplete?: boolean;
  /** Honor-period replacement Autopay: no plan charge today. */
  continuation?: boolean;
}

interface ResolvedPromo extends DiscountInput {
  code: string;
  duration: 'first-cycle' | 'recurring';
  recurringCycleLimit?: number;
}

const PROMO_INVALID = () => new CheckoutError('PROMO_INVALID', 'This promo code is not valid.');

function isSingleInstituteHeldByOther(promo: IPromoCode, instituteId: string): boolean {
  if (promo.redemptionScope !== 'single-institute') return false;
  return !!(promo.lockedToInstituteId && String(promo.lockedToInstituteId) !== instituteId);
}

/** Validates a promo code against active/closedToNew/expiry/maxUses/tier/lock.
 * One generic message only (no hints about expiry/tier/usage/lock). */
async function resolvePromoDiscount(
  code: string | undefined,
  tier: 'standard' | 'institution',
  instituteId: string,
): Promise<ResolvedPromo | undefined> {
  if (!code) return undefined;
  const promo = await PromoCode.findOne({ code: code.trim().toUpperCase() });
  const now = new Date();
  const lockedToCaller = !!(promo?.lockedToInstituteId && String(promo.lockedToInstituteId) === instituteId);
  const valid =
    promo &&
    promo.active &&
    (!promo.closedToNew || lockedToCaller) &&
    !(promo.expiresAt && promo.expiresAt.getTime() < now.getTime()) &&
    !(promo.maxUses !== undefined && promo.usedCount >= promo.maxUses && !lockedToCaller) &&
    !(promo.tierRestriction && promo.tierRestriction !== tier) &&
    !isSingleInstituteHeldByOther(promo, instituteId);
  if (!valid) throw PROMO_INVALID();
  return {
    code: promo.code,
    discountType: promo.discountType,
    discountValue: promo.discountValue,
    duration: promo.duration === 'recurring' ? 'recurring' : 'first-cycle',
    recurringCycleLimit: promo.recurringCycleLimit,
  };
}

/** First checkout attempt permanently claims a one-institute code, even if payment never captures. */
async function lockSingleInstitutePromoAtCheckout(promoCode: string, instituteId: string): Promise<void> {
  const already = await PromoCode.updateOne(
    { code: promoCode, redemptionScope: 'single-institute', lockedToInstituteId: instituteId },
    { $set: { lockedToInstituteId: instituteId } },
  );
  if (already.matchedCount > 0) return;

  const claimed = await PromoCode.updateOne(
    {
      code: promoCode,
      redemptionScope: 'single-institute',
      $or: [{ lockedToInstituteId: { $exists: false } }, { lockedToInstituteId: null }],
    },
    { $set: { lockedToInstituteId: instituteId } },
  );
  if (claimed.matchedCount === 0) throw PROMO_INVALID();
}

interface ResolvedCheckoutPricing {
  tier: 'standard' | 'institution';
  monthlyAmountPaise: number;
  promo: ResolvedPromo | undefined;
  cycleOne: CycleAmounts;
  cycleTwo: CycleAmounts;
  /** Always undiscounted — used when a 100% recurring promo cannot mint a ₹0 Razorpay plan. */
  cycleFull: CycleAmounts;
}

/**
 * Every check `createCheckout` needs before it's safe to mint a real Razorpay subscription — and
 * every input `previewCheckout` needs to show the same subtotal/discount/tax breakdown without
 * minting anything. Deliberately does *not* resolve/create a Razorpay Plan (`resolveStandardPlanId`
 * /`resolveInstitutionPlanId`) — that's a real (if inert) external side effect, and pricing math
 * needs only the amount, never the plan id.
 */
async function resolveCheckoutPricing(institute: IInstitute, promoCodeInput: string | undefined): Promise<ResolvedCheckoutPricing> {
  const tier = institute.plan ?? institute.requestedTier;
  if (tier !== 'standard' && tier !== 'institution') {
    throw new CheckoutError('TIER_NOT_SET', 'This institute has not selected a plan yet.');
  }
  if (tier === 'institution' && !institute.adminSetPrice) {
    throw new CheckoutError('PRICE_NOT_SET', 'Institution-tier price has not been set by the platform owner yet.');
  }

  if (!institute.pointOfContact?.name || !institute.pointOfContact?.email || !institute.pointOfContact?.phone) {
    throw new CheckoutError('CONTACT_INCOMPLETE', 'Point-of-contact personal details are incomplete.');
  }
  if (institute.billToUniversity === undefined) {
    throw new CheckoutError('BILLING_CHOICE_MISSING', 'The reimbursement-billing choice has not been made yet.');
  }
  if (institute.billToUniversity) {
    if (!institute.legalName || !institute.gstin || !institute.billingAddress) {
      throw new CheckoutError('UNIVERSITY_DETAILS_INCOMPLETE', 'University billing details are incomplete.');
    }
    if (!gstinMatchesStateName(institute.gstin, institute.billingAddress.state)) {
      throw new CheckoutError('GSTIN_STATE_MISMATCH', "The GSTIN's embedded state code does not match the billing address state — since state is derived from the PIN code, double-check the GSTIN.");
    }
  } else if (!institute.payerAddress) {
    throw new CheckoutError('PAYER_ADDRESS_MISSING', 'Your billing address is incomplete.');
  }

  const providerState = config.PROVIDER_ADDRESS_STATE;
  if (!providerState) {
    throw new CheckoutError('PROVIDER_NOT_CONFIGURED', 'Payment provider identity is not configured.');
  }
  const addresseeState = institute.billToUniversity ? institute.billingAddress!.state : institute.payerAddress!.state;
  const sameState = addresseeState.trim().toLowerCase() === providerState.trim().toLowerCase();

  const monthlyAmountPaise = tier === 'standard' ? STANDARD_TIER_MONTHLY_PRICE_PAISE : institute.adminSetPrice!;
  const promo = await resolvePromoDiscount(promoCodeInput, tier, String(institute._id));
  const cycleOne = computeCycleAmounts(monthlyAmountPaise, sameState, promo);
  const recurringPromo = promo?.duration === 'recurring' ? promo : undefined;
  const cycleTwo = computeCycleAmounts(monthlyAmountPaise, sameState, recurringPromo);
  const cycleFull = computeCycleAmounts(monthlyAmountPaise, sameState, undefined);

  return { tier, monthlyAmountPaise, promo, cycleOne, cycleTwo, cycleFull };
}

export interface PreviewCheckoutResult {
  subtotalPaise: number;
  discountAmountPaise: number;
  taxPaise: number;
  totalPaise: number;
  promoCode?: string;
  promoRecurring?: boolean;
  promoRecurringCycleLimit?: number;
  cycleTwoAmountPaise?: number;
}

/**
 * Read-only price quote — same subtotal/discount/GST math `createCheckout` uses, but no Razorpay
 * subscription, no PaymentRecord, no promo redemption. GST depends only on the billing address
 * already on file and the provider's own state (pricingService.computeTax) — nothing about it
 * requires talking to Razorpay at all, which is what lets the checkout page show a real breakdown
 * before the visitor has committed to anything.
 */
export async function previewCheckout(input: CreateCheckoutInput): Promise<PreviewCheckoutResult> {
  const institute = await Institute.findById(input.instituteId);
  if (!institute) throw new CheckoutError('INSTITUTE_NOT_FOUND', 'Institute not found.');

  const { cycleOne, cycleTwo, promo } = await resolveCheckoutPricing(institute, input.promoCode);
  return {
    subtotalPaise: cycleOne.subtotal,
    discountAmountPaise: cycleOne.discountAmount,
    taxPaise: cycleOne.taxAmount.cgst + cycleOne.taxAmount.sgst + cycleOne.taxAmount.igst,
    totalPaise: cycleOne.total,
    promoCode: promo?.code,
    promoRecurring: promo?.duration === 'recurring' || undefined,
    promoRecurringCycleLimit: promo?.recurringCycleLimit,
    cycleTwoAmountPaise: cycleTwo.total,
  };
}

export async function createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
  const institute = await Institute.findById(input.instituteId);
  if (!institute) throw new CheckoutError('INSTITUTE_NOT_FOUND', 'Institute not found.');

  if (isDataPurged(institute)) {
    throw new CheckoutError(
      'DATA_PURGED',
      'This institute\'s academic data was removed after the retention window. Contact support to start a new enrollment.',
      410,
    );
  }

  const effectiveAccess = getEffectiveAccessState(institute);
  const locked = effectiveAccess === 'cancelled' || effectiveAccess === 'suspended-non-payment';
  if (locked && !input.viaResumeToken) {
    throw new CheckoutError(
      'CHECKOUT_LOCKED',
      'Payment cannot be set up from billing while access is locked. Use the resume link issued by ColabHub.',
      403,
    );
  }
  const resuming = locked && !!input.viaResumeToken && canResumeSubscription(institute);
  if (locked && input.viaResumeToken && !resuming) {
    throw new CheckoutError(
      'RETENTION_CLOSED',
      'The window to resume this institute has closed. Contact support to start a new enrollment.',
      410,
    );
  }

  // A double-click must not orphan a live Razorpay subscription.
  if (institute.razorpaySubscriptionId && institute.billingStatus === 'active' && !resuming) {
    throw new CheckoutError('ALREADY_SUBSCRIBED', 'This institute already has an active subscription.');
  }

  if (resuming && institute.razorpaySubscriptionId) {
    try {
      await getRazorpayGateway().cancelSubscription(institute.razorpaySubscriptionId, false);
    } catch (error) {
      logger.warn('Could not cancel the previous Razorpay subscription before resume checkout', {
        subscriptionId: institute.razorpaySubscriptionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    institute.razorpaySubscriptionId = undefined;
    await institute.save();
    invalidateInstituteCache();
  }

  // M2: checkout is now reachable by the self-serve prospect directly (public, token-scoped —
  // no admin gatekeeping the way the throwaway admin page had it). A reload-and-retry before the
  // first payment ever captures must reuse the still-pending attempt rather than minting a
  // second real Razorpay subscription, a second pending PaymentRecord, and burning a second
  // promo redemption — never reachable from the admin-only entry point, but is now.
  if (institute.razorpaySubscriptionId) {
    const pendingRecord = await PaymentRecord.findOne({ instituteId: institute._id, razorpaySubscriptionId: institute.razorpaySubscriptionId, status: 'pending' });
    if (pendingRecord) {
      let reusable = true;
      if (pendingRecord.promoCodeUsed) {
        const live = await PromoCode.findOne({ code: pendingRecord.promoCodeUsed });
        if (!live?.active) reusable = false;
      }
      if (reusable) {
        let liveSub: { status: string; remainingCount: number } | null = null;
        try {
          liveSub = await getRazorpayGateway().fetchSubscription(institute.razorpaySubscriptionId);
        } catch {
          liveSub = null;
        }
          const staleTenure = !!liveSub && liveSub.remainingCount > MAX_TOTAL_COUNT;
        const unusableStatus = !!liveSub && ['cancelled', 'completed', 'expired', 'halted'].includes(liveSub.status);
        const alreadyAuthorized = !!liveSub && isAuthorizedSubscriptionStatus(liveSub.status);
        if (alreadyAuthorized) {
          await finalizeAuthorizedCheckout(institute.razorpaySubscriptionId);
          const paid = await PaymentRecord.findOne({ razorpaySubscriptionId: institute.razorpaySubscriptionId, status: 'success' })
            ?? pendingRecord;
          return {
            paymentRecordId: String(paid!._id),
            razorpayKeyId: config.RAZORPAY_KEY_ID,
            cycleOneAmountPaise: paid!.total,
            cycleTwoAmountPaise: institute.recurringCycleAmounts?.total ?? paid!.total,
            subtotalPaise: paid!.subtotal,
            discountAmountPaise: paid!.discountAmount,
            taxPaise: paid!.taxAmount.cgst + paid!.taxAmount.sgst + paid!.taxAmount.igst,
            promoCode: paid!.promoCodeUsed,
            paymentComplete: true,
          };
        }
        if (staleTenure || unusableStatus) {
          try {
            await getRazorpayGateway().cancelSubscription(institute.razorpaySubscriptionId, false);
          } catch (error) {
            logger.warn('Could not cancel stale unpaid Razorpay subscription before recreating checkout', {
              subscriptionId: institute.razorpaySubscriptionId,
              error: error instanceof Error ? error.message : String(error),
            });
          }
          pendingRecord.status = 'failed';
          await pendingRecord.save();
          institute.razorpaySubscriptionId = undefined;
          await institute.save();
          invalidateInstituteCache();
        } else {
          // Unlimited 100% stores full-price cycleFull on recurringCycleAmounts (invoice after revoke).
          const unlimitedHundredOffHold = pendingRecord.total === 0
            && !!institute.appliedPromoCode
            && institute.promoEndsAfterPaidCount == null;
          const cycleTwoForMandate = unlimitedHundredOffHold ? 0 : (institute.recurringCycleAmounts?.total ?? pendingRecord.total);
          return {
            paymentRecordId: String(pendingRecord._id),
            razorpaySubscriptionId: institute.razorpaySubscriptionId,
            razorpayKeyId: config.RAZORPAY_KEY_ID,
            cycleOneAmountPaise: pendingRecord.total,
            cycleTwoAmountPaise: cycleTwoForMandate,
            subtotalPaise: pendingRecord.subtotal,
            discountAmountPaise: pendingRecord.discountAmount,
            taxPaise: pendingRecord.taxAmount.cgst + pendingRecord.taxAmount.sgst + pendingRecord.taxAmount.igst,
            promoCode: pendingRecord.promoCodeUsed,
          };
        }
      }
    }
  }

  const { tier, promo, cycleOne, cycleTwo, cycleFull } = await resolveCheckoutPricing(institute, input.promoCode);

  // Claim a one-institute code before talking to Razorpay so a concurrent checkout cannot
  // mint a second subscription, then lose the lock. Preview never locks — only Pay does.
  if (promo) {
    const live = await PromoCode.findOne({ code: promo.code });
    if (live?.redemptionScope === 'single-institute') {
      await lockSingleInstitutePromoAtCheckout(promo.code, String(institute._id));
    }
  }

  const cycleOneBillable = isRazorpayBillable(cycleOne.total);
  const recurringPlanBillable = isRazorpayBillable(planAmountPaise(cycleTwo));
  // Unlimited 100% recurring still goes through Razorpay so a card/netbanking mandate is on file.
  // Razorpay rejects a ₹0 plan, so we mint a ₹1 hold plan (their minimum) and delay start_at
  // far into the future until the promo is revoked — pausing an authenticated sub would cancel it.
  const unlimitedHundredOff = !cycleOneBillable && !recurringPlanBillable && !promo?.recurringCycleLimit;

  const gateway = getRazorpayGateway();
  const now = Math.floor(Date.now() / 1000);
  // 100% recurring with a cycle limit: skip the free months on Razorpay by delaying start_at,
  // and bill the full-price plan when the free period ends. Unlimited 100% delays the ₹1 hold
  // Plan so Razorpay never charges ₹1 next month. 100% first-cycle keeps the usual +30d start_at.
  const startAt = unlimitedHundredOff
    ? now + UNLIMITED_PROMO_HOLD_SECONDS
    : !cycleOneBillable && !recurringPlanBillable && promo?.recurringCycleLimit
      ? now + promo.recurringCycleLimit * BILLING_PERIOD_SECONDS
      : now + BILLING_PERIOD_SECONDS;
  const subscriptionParams = {
    startAt,
    totalCount: MAX_TOTAL_COUNT,
    cycleOneAmountPaise: cycleOne.total,
    cycleOneDescription: promo
      ? (promo.duration === 'recurring' ? `Recurring promo ${promo.code}` : `First cycle (promo ${promo.code})`)
      : 'First cycle',
    notes: { instituteId: String(institute._id) },
  };

  const useRecurringDiscountedPlan = promo?.duration === 'recurring' && recurringPlanBillable && cycleTwo.discountAmount > 0;
  const delayedFullPriceAfterFreePeriod = !cycleOneBillable && !recurringPlanBillable && !!promo?.recurringCycleLimit;

  async function resolveCheckoutPlanId(forceRecreateFullPrice: boolean): Promise<string> {
    const fullPricePlanId = tier === 'standard'
      ? await resolveStandardPlanId(forceRecreateFullPrice)
      : await resolveInstitutionPlanId(institute, forceRecreateFullPrice);
    if (unlimitedHundredOff) {
      const holdPlan = await gateway.createPlan({
        amountPaise: RAZORPAY_MIN_AMOUNT_PAISE,
        name: `${institute.name} — promo hold ${promo!.code}`,
      });
      institute.razorpayFullPricePlanId = fullPricePlanId;
      institute.razorpayPlanId = holdPlan.id;
      return holdPlan.id;
    }
    if (!useRecurringDiscountedPlan) return fullPricePlanId;
    const discountedPlan = await gateway.createPlan({
      amountPaise: planAmountPaise(cycleTwo),
      name: `${institute.name} — recurring promo ${promo!.code}`,
    });
    if (!institute.razorpayFullPricePlanId) {
      institute.razorpayFullPricePlanId = fullPricePlanId;
    }
    institute.razorpayPlanId = discountedPlan.id;
    return discountedPlan.id;
  }

  let planId: string;
  try {
    planId = await resolveCheckoutPlanId(false);
  } catch (error) {
    throw mapGatewayError(error);
  }

  let subscription;
  try {
    subscription = await gateway.createSubscription({ planId, ...subscriptionParams });
  } catch (error) {
    if (!isUnknownRazorpayIdError(error)) throw mapGatewayError(error);
    logger.warn('Cached Razorpay plan id was rejected; recreating against the current keys', {
      planId,
      instituteId: String(institute._id),
      tier,
    });
    try {
      planId = await resolveCheckoutPlanId(true);
      subscription = await gateway.createSubscription({ planId, ...subscriptionParams });
    } catch (retryError) {
      throw mapGatewayError(retryError);
    }
  }

  const record = await PaymentRecord.create({
    instituteId: institute._id,
    subtotal: cycleOne.subtotal,
    discountAmount: cycleOne.discountAmount,
    promoCodeUsed: promo?.code,
    taxAmount: cycleOne.taxAmount,
    total: cycleOne.total,
    status: 'pending',
    razorpaySubscriptionId: subscription.id,
    timestamp: new Date(),
    ...invoiceParties(institute),
  });

  institute.razorpaySubscriptionId = subscription.id;
  institute.recurringCycleAmounts = freezeRecurringCycleAmounts(
    delayedFullPriceAfterFreePeriod || unlimitedHundredOff ? cycleFull : cycleTwo,
  );
  if ((useRecurringDiscountedPlan || unlimitedHundredOff) && promo) {
    institute.appliedPromoCode = promo.code;
    institute.promoEndsAfterPaidCount = unlimitedHundredOff ? undefined : promo.recurringCycleLimit;
  } else {
    institute.appliedPromoCode = undefined;
    institute.promoEndsAfterPaidCount = undefined;
  }
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'billing.checkout-created',
    entity: 'PaymentRecord',
    entityId: record._id,
    after: { instituteId: String(institute._id), total: cycleOne.total, razorpaySubscriptionId: subscription.id },
  });

  return {
    paymentRecordId: String(record._id),
    razorpaySubscriptionId: subscription.id,
    razorpayKeyId: config.RAZORPAY_KEY_ID,
    cycleOneAmountPaise: cycleOne.total,
    cycleTwoAmountPaise: cycleTwo.total,
    subtotalPaise: cycleOne.subtotal,
    discountAmountPaise: cycleOne.discountAmount,
    taxPaise: cycleOne.taxAmount.cgst + cycleOne.taxAmount.sgst + cycleOne.taxAmount.igst,
    promoCode: promo?.code,
  };
}

/**
 * Honor-period "Keep subscription": new Razorpay sub with start_at = current cycle end,
 * no addon (no plan charge today). Does not replace razorpaySubscriptionId until Autopay is authorized.
 */
export async function createContinuationCheckout(instituteId: string): Promise<CreateCheckoutResult> {
  const institute = await Institute.findById(instituteId);
  if (!institute) throw new CheckoutError('INSTITUTE_NOT_FOUND', 'Institute not found.');
  if (!isHonorPeriod(institute) && !isContinuationPendingAuth(institute)) {
    throw new CheckoutError(
      'NOT_HONOR_PERIOD',
      'A payment method can only be added this way while access continues through the current paid cycle.',
      403,
    );
  }
  const honorUntil = institute.nextBillingDate ?? institute.continuationStartsAt;
  if (!honorUntil) {
    throw new CheckoutError('NO_CYCLE_END', 'Cannot schedule the next cycle — no billing date is on file.', 400);
  }

  if (institute.continuationSubscriptionId) {
    try {
      const live = await getRazorpayGateway().fetchSubscription(institute.continuationSubscriptionId);
      if (live && !['cancelled', 'completed', 'expired', 'halted'].includes(live.status)) {
        const cycleTwo = institute.recurringCycleAmounts?.total ?? 0;
        return {
          paymentRecordId: '',
          razorpaySubscriptionId: institute.continuationSubscriptionId,
          razorpayKeyId: config.RAZORPAY_KEY_ID,
          cycleOneAmountPaise: 0,
          cycleTwoAmountPaise: cycleTwo,
          subtotalPaise: 0,
          discountAmountPaise: 0,
          taxPaise: 0,
          continuation: true,
        };
      }
    } catch (error) {
      logger.warn('Could not reuse continuation subscription; creating a new one', {
        subscriptionId: institute.continuationSubscriptionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const gateway = getRazorpayGateway();
  const tier = institute.plan === 'institution' ? 'institution' : 'standard';
  let planId: string;
  try {
    planId = tier === 'standard'
      ? await resolveStandardPlanId(false)
      : await resolveInstitutionPlanId(institute, false);
  } catch (error) {
    throw mapGatewayError(error);
  }

  const startAt = continuationStartUnix(honorUntil);
  const subscriptionParams = {
    startAt,
    totalCount: MAX_TOTAL_COUNT,
    cycleOneAmountPaise: 0,
    cycleOneDescription: 'Continuation (no charge today)',
    notes: { instituteId: String(institute._id), continuation: '1' },
  };

  let subscription;
  try {
    subscription = await gateway.createSubscription({ planId, ...subscriptionParams });
  } catch (error) {
    throw mapGatewayError(error);
  }

  institute.continuationSubscriptionId = subscription.id;
  institute.continuationStartsAt = new Date(startAt * 1000);
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'billing.continuation-checkout-created',
    entity: 'Institute',
    entityId: institute._id,
    after: { continuationSubscriptionId: subscription.id, continuationStartsAt: institute.continuationStartsAt },
  });

  return {
    paymentRecordId: '',
    razorpaySubscriptionId: subscription.id,
    razorpayKeyId: config.RAZORPAY_KEY_ID,
    cycleOneAmountPaise: 0,
    cycleTwoAmountPaise: institute.recurringCycleAmounts?.total ?? 0,
    subtotalPaise: 0,
    discountAmountPaise: 0,
    taxPaise: 0,
    continuation: true,
  };
}

/**
 * Client poll after Razorpay Checkout's success handler. Does not trust the browser:
 * we read the live subscription from Razorpay and only then unlock.
 */
export async function confirmCheckout(instituteId: string): Promise<{ paymentComplete: boolean; accessState?: string; continuation?: boolean }> {
  const institute = await Institute.findById(instituteId);
  if (!institute) throw new CheckoutError('INSTITUTE_NOT_FOUND', 'Institute not found.');

  if (institute.continuationSubscriptionId) {
    try {
      const live = await getRazorpayGateway().fetchSubscription(institute.continuationSubscriptionId);
      if (isAuthorizedSubscriptionStatus(live.status)) {
        applyAuthorizedContinuation(institute, institute.continuationSubscriptionId, {
          chargeAt: live.chargeAt,
          startAt: live.startAt,
          paidCount: live.paidCount,
        });
        await institute.save();
        invalidateInstituteCache();
        return { paymentComplete: true, accessState: institute.accessState, continuation: true };
      }
    } catch (error) {
      logger.warn('confirmCheckout: could not fetch continuation subscription', {
        subscriptionId: institute.continuationSubscriptionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return { paymentComplete: false, continuation: true };
  }

  if (institute.accessState && institute.razorpaySubscriptionId) {
    await finalizeAuthorizedCheckout(institute.razorpaySubscriptionId);
    return { paymentComplete: true, accessState: institute.accessState };
  }
  if (!institute.razorpaySubscriptionId) {
    return { paymentComplete: !!institute.accessState, accessState: institute.accessState };
  }

  let live: { status: string; paidCount: number };
  try {
    live = await getRazorpayGateway().fetchSubscription(institute.razorpaySubscriptionId);
  } catch (error) {
    logger.warn('confirmCheckout: could not fetch Razorpay subscription', {
      subscriptionId: institute.razorpaySubscriptionId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { paymentComplete: false };
  }

  if (!isAuthorizedSubscriptionStatus(live.status) && live.paidCount < 1) {
    return { paymentComplete: false };
  }

  await finalizeAuthorizedCheckout(institute.razorpaySubscriptionId);
  const fresh = await Institute.findById(instituteId);
  return { paymentComplete: !!fresh?.accessState, accessState: fresh?.accessState ?? undefined };
}

export function invoiceParties(institute: IInstitute) {
  return {
    billedTo: (institute.billToUniversity ? 'university' : 'individual') as 'university' | 'individual',
    payer: {
      name: institute.pointOfContact.name,
      email: institute.pointOfContact.email,
      mobile: institute.pointOfContact.phone,
    },
    addressee: institute.billToUniversity
      ? {
          legalName: institute.legalName,
          gstin: institute.gstin,
          line1: institute.billingAddress!.line1,
          line2: institute.billingAddress!.line2,
          city: institute.billingAddress!.city,
          district: institute.billingAddress!.district,
          state: institute.billingAddress!.state,
          pin: institute.billingAddress!.pin,
          country: institute.billingAddress!.country,
        }
      : {
          line1: institute.payerAddress!.line1,
          line2: institute.payerAddress!.line2,
          city: institute.payerAddress!.city,
          district: institute.payerAddress!.district,
          state: institute.payerAddress!.state,
          pin: institute.payerAddress!.pin,
          country: institute.payerAddress!.country,
        },
  };
}

