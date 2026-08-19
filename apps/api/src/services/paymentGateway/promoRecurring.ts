import { Institute, IInstitute } from '../../models/Institute';
import { PromoCode } from '../../models/PromoCode';
import { PlatformBillingConfig } from '../../models/PlatformBillingConfig';
import { getRazorpayGateway } from './razorpayGateway';
import { computeCycleAmounts, CycleAmounts, DiscountInput, STANDARD_TIER_MONTHLY_PRICE_PAISE } from './pricingService';
import { config } from '../../config/environment';
import { audit } from '../auditService';
import { invalidateInstituteCache } from '../instituteService';
import { logger } from '../../utils/logger';
import { PaymentRecord } from '../../models/PaymentRecord';

export interface RecurringCycleSnapshot {
  subtotal: number;
  discountAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export function freezeRecurringCycleAmounts(cycle: CycleAmounts): RecurringCycleSnapshot {
  return {
    subtotal: cycle.subtotal,
    discountAmount: cycle.discountAmount,
    cgst: cycle.taxAmount.cgst,
    sgst: cycle.taxAmount.sgst,
    igst: cycle.taxAmount.igst,
    total: cycle.total,
  };
}

export function snapshotDiscount(snapshot: RecurringCycleSnapshot | undefined): number {
  return snapshot?.discountAmount ?? 0;
}

/** Razorpay Plan item amount: pre-GST payable (matches existing Standard/Institution plan convention). */
export function planAmountPaise(cycle: CycleAmounts): number {
  return cycle.subtotal - cycle.discountAmount;
}

export function computeRecurringSnapshot(
  monthlyAmountPaise: number,
  sameState: boolean,
  recurringPromo: DiscountInput | undefined,
): RecurringCycleSnapshot {
  return freezeRecurringCycleAmounts(computeCycleAmounts(monthlyAmountPaise, sameState, recurringPromo));
}

async function resolveRevertPlanId(institute: IInstitute): Promise<string | undefined> {
  if (institute.razorpayFullPricePlanId) return institute.razorpayFullPricePlanId;
  if (institute.plan === 'standard') {
    const cfg = await PlatformBillingConfig.findById('singleton');
    return cfg?.standardPlanId;
  }
  return institute.razorpayPlanId;
}

/**
 * Stops a live recurring promo on one institute: Razorpay Plan swaps back to full price at
 * cycle end (so the already-paid discounted period is not clawed back), invoices from the next
 * cycle onward use the full-price snapshot, and applied-promo fields are cleared. Failures
 * against Razorpay are logged rather than thrown — deactivate/checkout must still succeed.
 */
export async function endRecurringPromoOnInstitute(institute: IInstitute, reason: string): Promise<void> {
  if (!institute.appliedPromoCode) return;

  const before = {
    appliedPromoCode: institute.appliedPromoCode,
    razorpayPlanId: institute.razorpayPlanId,
    promoEndsAfterPaidCount: institute.promoEndsAfterPaidCount,
  };

  if (institute.razorpaySubscriptionId) {
    const revertPlanId = await resolveRevertPlanId(institute);
    if (revertPlanId && revertPlanId !== institute.razorpayPlanId) {
      try {
        await getRazorpayGateway().updateSubscriptionPlan(institute.razorpaySubscriptionId, revertPlanId, 'cycle_end');
        institute.razorpayPlanId = revertPlanId;
      } catch (error) {
        logger.error('Failed to revert Razorpay plan after recurring promo ended — next cycle may still charge the discount', {
          instituteId: String(institute._id),
          subscriptionId: institute.razorpaySubscriptionId,
          reason,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    } else if (!revertPlanId) {
      logger.error('Cannot revert recurring promo: no full-price Razorpay plan id on file', {
        instituteId: String(institute._id),
        reason,
      });
    }
    try {
      await getRazorpayGateway().resumeSubscription(institute.razorpaySubscriptionId);
    } catch (error) {
        logger.warn('Razorpay resume after promo revoke failed — subscription may not have been paused', {
        instituteId: String(institute._id),
        subscriptionId: institute.razorpaySubscriptionId,
        reason,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      const startAt = Math.floor(Date.now() / 1000) + 6 * 60;
      await getRazorpayGateway().updateSubscriptionStartAt(institute.razorpaySubscriptionId, startAt);
    } catch (error) {
      logger.warn('Could not pull Razorpay start_at forward after promo revoke', {
        instituteId: String(institute._id),
        subscriptionId: institute.razorpaySubscriptionId,
        reason,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  institute.appliedPromoCode = undefined;
  institute.promoEndsAfterPaidCount = undefined;
  await audit({
    action: 'billing.recurring-promo-ended',
    entity: 'Institute',
    entityId: institute._id,
    before,
    after: { reason, razorpayPlanId: institute.razorpayPlanId },
  });
}

export async function endRecurringPromoForCode(code: string, reason: string): Promise<number> {
  const institutes = await Institute.find({ appliedPromoCode: code.trim().toUpperCase() });
  const providerState = config.PROVIDER_ADDRESS_STATE;
  for (const institute of institutes) {
    const monthly = institute.plan === 'standard'
      ? STANDARD_TIER_MONTHLY_PRICE_PAISE
      : institute.adminSetPrice;
    if (monthly) {
      const addresseeState = institute.billToUniversity ? institute.billingAddress?.state : institute.payerAddress?.state;
      const sameState = !!providerState && !!addresseeState
        && addresseeState.trim().toLowerCase() === providerState.trim().toLowerCase();
      institute.recurringCycleAmounts = computeRecurringSnapshot(monthly, sameState, undefined);
    }
    await endRecurringPromoOnInstitute(institute, reason);
    await institute.save();
    invalidateInstituteCache();
  }
  return institutes.length;
}

/**
 * Revoke: throw away unpaid checkouts that still carry this promo so they cannot complete
 * at the discounted Razorpay amount. Immediate cancel (they never paid). Failures against
 * Razorpay are logged — a subscription that was never authorized often cannot be cancelled,
 * and our pending row is still marked failed so createCheckout will not reuse it.
 */
export async function cancelPendingCheckoutsForCode(code: string): Promise<number> {
  const normalized = code.trim().toUpperCase();
  const records = await PaymentRecord.find({ promoCodeUsed: normalized, status: 'pending' });
  const gateway = getRazorpayGateway();
  for (const record of records) {
    if (record.razorpaySubscriptionId) {
      try {
        await gateway.cancelSubscription(record.razorpaySubscriptionId, false);
      } catch (error) {
        logger.error('Failed to cancel unpaid promo checkout at Razorpay — pending row is still voided locally', {
          paymentRecordId: String(record._id),
          subscriptionId: record.razorpaySubscriptionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    record.status = 'failed';
    await record.save();

    const institute = await Institute.findById(record.instituteId);
    if (!institute) continue;
    if (institute.billingStatus === 'active') continue;
    if (institute.razorpaySubscriptionId && record.razorpaySubscriptionId
      && institute.razorpaySubscriptionId === record.razorpaySubscriptionId) {
      institute.razorpaySubscriptionId = undefined;
    }
    if (institute.appliedPromoCode === normalized) {
      institute.appliedPromoCode = undefined;
      institute.promoEndsAfterPaidCount = undefined;
    }
    await institute.save();
    invalidateInstituteCache();
  }
  return records.length;
}

export async function recordSuccessfulPromoRedemption(code: string | undefined): Promise<void> {
  if (!code) return;
  await PromoCode.updateOne({ code: code.trim().toUpperCase() }, { $inc: { usedCount: 1 } });
}

export async function lockSingleInstitutePromoOnPayment(code: string, instituteId: IInstitute['_id']): Promise<void> {
  const normalized = code.trim().toUpperCase();
  await PromoCode.updateOne(
    {
      code: normalized,
      redemptionScope: 'single-institute',
      $or: [{ lockedToInstituteId: { $exists: false } }, { lockedToInstituteId: null }],
    },
    {
      $set: { lockedToInstituteId: instituteId },
    },
  );
}
