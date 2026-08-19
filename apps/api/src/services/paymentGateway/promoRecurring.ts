import { Institute, IInstitute } from '../../models/Institute';
import { PromoCode } from '../../models/PromoCode';
import { PlatformBillingConfig } from '../../models/PlatformBillingConfig';
import { getRazorpayGateway } from './razorpayGateway';
import { computeCycleAmounts, CycleAmounts, DiscountInput, STANDARD_TIER_MONTHLY_PRICE_PAISE } from './pricingService';
import { config } from '../../config/environment';
import { audit } from '../auditService';
import { invalidateInstituteCache } from '../instituteService';
import { logger } from '../../utils/logger';

/** How long a single-institute code stays reserved for an unpaid checkout. */
export const SINGLE_INSTITUTE_RESERVE_MS = 30 * 24 * 60 * 60 * 1000;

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

export async function lockSingleInstitutePromoOnPayment(code: string, instituteId: IInstitute['_id']): Promise<void> {
  const normalized = code.trim().toUpperCase();
  const firstLock = await PromoCode.updateOne(
    {
      code: normalized,
      redemptionScope: 'single-institute',
      $or: [{ lockedToInstituteId: { $exists: false } }, { lockedToInstituteId: null }],
    },
    {
      $set: { lockedToInstituteId: instituteId },
      $unset: { reservedByInstituteId: 1, reservedUntil: 1 },
      $inc: { usedCount: 1 },
    },
  );
  if (firstLock.matchedCount === 0) {
    await PromoCode.updateOne(
      { code: normalized, lockedToInstituteId: instituteId },
      { $unset: { reservedByInstituteId: 1, reservedUntil: 1 } },
    );
  }
}
