import { Institute, IInstitute } from '../../models/Institute';
import { PaymentRecord } from '../../models/PaymentRecord';
import { User } from '../../models/User';
import { getRazorpayGateway } from './razorpayGateway';
import {
  CheckoutError,
  mapGatewayError,
  resolveStandardPlanId,
  invoiceParties,
  BILLING_PERIOD_SECONDS,
} from './checkoutService';
import { MAX_TOTAL_COUNT } from './checkoutService';
import {
  computeCycleAmounts,
  gstinMatchesStateName,
  STANDARD_TIER_MONTHLY_PRICE_PAISE,
  STANDARD_SEAT_CAP,
  INSTITUTION_SEAT_MAX,
} from './pricingService';
import { computeRecurringSnapshot } from './promoRecurring';
import { config } from '../../config/environment';
import { audit } from '../auditService';
import { invalidateInstituteCache, countInstituteSeats, getEffectiveAccessState } from '../instituteService';
import { isHonorPeriod, isContinuationPendingAuth } from './billingLifecycle';
import { sendNotification } from '../notifications/notificationService';
import { logger } from '../../utils/logger';

/**
 * MD17–MD20: Standard <-> Institution tier changes. Deliberately its own service, never a flag
 * threaded through `createCheckout` — an in-flight plan change keeps the institute's live
 * subscription (so `createCheckout`'s `ALREADY_SUBSCRIBED` guard would wrongly reject it), and
 * its replacement-sub pointer is `institute.pendingReplacement.newSubscriptionId`, never
 * `continuationSubscriptionId` (MD18 — keeps it invisible to every honor-period predicate).
 *
 * Effect timing (MD17): upgrade is immediate (fresh cycle-1 charge, current-cycle remainder
 * forfeited) or "schedule at renewal"; downgrade is always at cycle end, never prorated.
 */

export class PlanChangeError extends Error {
  constructor(public code: string, message: string, public statusCode = 400) {
    super(message);
    this.name = 'PlanChangeError';
  }
}

export interface PlanChangeRequirements {
  currentPlan: 'standard' | 'institution' | null;
  currentSeats: number;
  seatCap: number;
  canUpgrade: boolean;
  canDowngrade: boolean;
  /**
   * The single field the Institution-upgrade delta form collects (MD20): a total seat
   * count, exactly as the onboarding wizard asks it. Standard onboarding never collected
   * one (its cap is server-stamped at `STANDARD_SEAT_CAP`), so an upgrade always needs it.
   */
  needs: Array<'seatLimit'>;
  /** A change already scheduled/in-flight, if any. */
  pending?: PlanChangeSummary;
}

export interface PlanChangeSummary {
  direction: 'upgrade' | 'downgrade';
  targetPlan: 'standard' | 'institution';
  effectiveMode: 'immediate' | 'cycle-end';
  targetPricePaise?: number;
  targetSeatLimit?: number;
  requestedAt?: Date;
  approvedAt?: Date;
  authorizedAt?: Date;
  awaitingPrice: boolean;
  awaitingAuthorization: boolean;
}

export function summarizePendingReplacement(institute: IInstitute): PlanChangeSummary | undefined {
  const pr = institute.pendingReplacement;
  if (pr?.kind !== 'plan-change') return undefined;
  return {
    direction: pr.direction,
    targetPlan: pr.targetPlan,
    effectiveMode: pr.effectiveMode,
    targetPricePaise: pr.targetPricePaise,
    targetSeatLimit: pr.targetSeatLimit,
    requestedAt: pr.requestedAt,
    approvedAt: pr.approvedAt,
    authorizedAt: pr.authorizedAt,
    awaitingPrice: pr.direction === 'upgrade' && !pr.approvedAt,
    awaitingAuthorization: !pr.authorizedAt && (pr.direction === 'downgrade' || !!pr.approvedAt),
  };
}

async function loadInstitute(instituteId: string): Promise<IInstitute> {
  const institute = await Institute.findById(instituteId);
  if (!institute) throw new PlanChangeError('INSTITUTE_NOT_FOUND', 'Institute not found.', 404);
  return institute;
}

export async function getPlanChangeRequirements(instituteId: string): Promise<PlanChangeRequirements> {
  const institute = await loadInstitute(instituteId);
  const currentSeats = await countInstituteSeats(institute._id);
  const active = getEffectiveAccessState(institute) === 'active'
    && !institute.pendingReplacement
    && !institute.continuationSubscriptionId
    && !institute.cancelAtCycleEnd
    && !!institute.razorpaySubscriptionId;
  const canUpgrade = active && institute.plan === 'standard';
  return {
    currentPlan: institute.plan ?? null,
    currentSeats,
    seatCap: STANDARD_SEAT_CAP,
    canUpgrade,
    canDowngrade: active && institute.plan === 'institution',
    needs: canUpgrade ? ['seatLimit'] : [],
    pending: summarizePendingReplacement(institute),
  };
}

/** Every guard that must hold before we schedule/request any tier change. */
function assertChangeable(institute: IInstitute): void {
  if (getEffectiveAccessState(institute) !== 'active') {
    throw new PlanChangeError('PLAN_CHANGE_NOT_ACTIVE', 'Plan changes are only available while your subscription is active.');
  }
  if (institute.pendingReplacement) {
    throw new PlanChangeError('PLAN_CHANGE_ALREADY_PENDING', 'A plan change is already in progress. Cancel it first to start a different one.');
  }
  if (institute.continuationSubscriptionId || institute.cancelAtCycleEnd) {
    throw new PlanChangeError('PLAN_CHANGE_DURING_CANCEL', 'Finish or undo your pending cancellation before changing plans.');
  }
  if (!institute.razorpaySubscriptionId) {
    throw new PlanChangeError('NO_SUBSCRIPTION', 'There is no active subscription to change.');
  }
}

/** MD12 completeness — a replacement sub still produces our own invoice. */
function assertInvoiceable(institute: IInstitute): void {
  if (!institute.pointOfContact?.name || !institute.pointOfContact?.email || !institute.pointOfContact?.phone) {
    throw new PlanChangeError('CONTACT_INCOMPLETE', 'Point-of-contact details are incomplete — update them in Billing first.');
  }
  if (institute.billToUniversity === undefined) {
    throw new PlanChangeError('BILLING_CHOICE_MISSING', 'Your billing details are incomplete — update them in Billing first.');
  }
  if (institute.billToUniversity) {
    if (!institute.legalName || !institute.gstin || !institute.billingAddress) {
      throw new PlanChangeError('UNIVERSITY_DETAILS_INCOMPLETE', 'University billing details are incomplete — update them in Billing first.');
    }
    if (!gstinMatchesStateName(institute.gstin, institute.billingAddress.state)) {
      throw new PlanChangeError('GSTIN_STATE_MISMATCH', "The GSTIN's embedded state code does not match the billing address state.");
    }
  } else if (!institute.payerAddress) {
    throw new PlanChangeError('PAYER_ADDRESS_MISSING', 'Your billing address is incomplete — update it in Billing first.');
  }
  if (!config.PROVIDER_ADDRESS_STATE) {
    throw new PlanChangeError('PROVIDER_NOT_CONFIGURED', 'Payment provider identity is not configured.', 500);
  }
}

function sameProviderState(institute: IInstitute): boolean {
  const providerState = config.PROVIDER_ADDRESS_STATE;
  const addresseeState = institute.billToUniversity ? institute.billingAddress?.state : institute.payerAddress?.state;
  return !!providerState && !!addresseeState
    && addresseeState.trim().toLowerCase() === providerState.trim().toLowerCase();
}

async function notifyPlatformAdmins(templateKey: string, data: Record<string, string | number>) {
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

async function notifyInstituteAdmin(institute: IInstitute, templateKey: string, data: Record<string, string | number>) {
  const email = institute.pointOfContact?.email;
  const admin = await User.findOne({ instituteId: institute._id, role: 'institute-admin' }).select('_id');
  if (!email && !admin) return;
  await sendNotification({
    email,
    userId: admin?._id,
    templateKey,
    data,
    channels: admin ? ['in-app', 'email'] : ['email'],
  });
}

export interface RequestPlanChangeInput {
  targetPlan: 'standard' | 'institution';
  /** Institution-upgrade only: the total seat count, as the onboarding wizard collects it. */
  seatLimit?: number;
  note?: string;
  effectiveMode?: 'immediate' | 'cycle-end';
}

export async function requestPlanChange(instituteId: string, input: RequestPlanChangeInput): Promise<PlanChangeSummary> {
  const institute = await loadInstitute(instituteId);
  assertChangeable(institute);

  if (input.targetPlan === institute.plan) {
    throw new PlanChangeError('PLAN_CHANGE_SAME_PLAN', `This institute is already on the ${input.targetPlan} plan.`);
  }

  if (input.targetPlan === 'standard') {
    // ---- Downgrade: Institution -> Standard, cycle-end, seat-gated (MD17/MD19). ----
    if (institute.plan !== 'institution') {
      throw new PlanChangeError('PLAN_CHANGE_INVALID', 'Only an Institution-plan institute can downgrade to Standard.');
    }
    const seats = await countInstituteSeats(institute._id);
    if (seats > STANDARD_SEAT_CAP) {
      throw new PlanChangeError(
        'SEAT_LIMIT_EXCEEDED',
        `This institute has ${seats.toLocaleString('en-IN')} active users — more than the ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} Standard limit. Reduce headcount before downgrading, or stay on Institution.`,
        409,
      );
    }
    assertInvoiceable(institute);
    if (!institute.nextBillingDate || institute.nextBillingDate.getTime() <= Date.now()) {
      throw new PlanChangeError('NO_CYCLE_END', 'Cannot schedule a downgrade — no upcoming billing date is on file.');
    }

    const gateway = getRazorpayGateway();
    let planId: string;
    try {
      planId = await resolveStandardPlanId(false);
    } catch (error) {
      throw mapGatewayError(error);
    }
    const startAt = Math.floor(institute.nextBillingDate.getTime() / 1000);
    let subscription;
    try {
      subscription = await gateway.createSubscription({
        planId,
        startAt,
        totalCount: MAX_TOTAL_COUNT,
        cycleOneAmountPaise: 0,
        cycleOneDescription: 'Plan downgrade to Standard (no charge today)',
        notes: { instituteId: String(institute._id), planChange: 'downgrade' },
      });
    } catch (error) {
      throw mapGatewayError(error);
    }

    institute.pendingReplacement = {
      kind: 'plan-change',
      direction: 'downgrade',
      targetPlan: 'standard',
      effectiveMode: 'cycle-end',
      targetSeatLimit: STANDARD_SEAT_CAP,
      targetRazorpayPlanId: planId,
      newSubscriptionId: subscription.id,
      requestedAt: new Date(),
    };
    await institute.save();
    invalidateInstituteCache();
    await audit({
      action: 'billing.plan-change-requested',
      entity: 'Institute',
      entityId: institute._id,
      after: { direction: 'downgrade', newSubscriptionId: subscription.id, effectiveAt: institute.nextBillingDate },
    });
    return summarizePendingReplacement(institute)!;
  }

  // ---- Upgrade: Standard -> Institution. Needs owner pricing before any sub is created. ----
  if (institute.plan !== 'standard') {
    throw new PlanChangeError('PLAN_CHANGE_INVALID', 'Only a Standard-plan institute can upgrade to Institution.');
  }
  // The only field the delta form collects: a total seat count, exactly like onboarding's
  // "Seats required" (which becomes `seatLimit`). No min/max student/faculty ranges — those
  // were a legacy onboarding field the live wizard no longer asks for.
  const seatLimit = input.seatLimit;
  if (typeof seatLimit !== 'number' || !Number.isFinite(seatLimit)) {
    throw new PlanChangeError('SEAT_LIMIT_REQUIRED', `Enter how many seats you need — more than ${STANDARD_SEAT_CAP.toLocaleString('en-IN')}.`);
  }
  if (seatLimit <= STANDARD_SEAT_CAP) {
    throw new PlanChangeError('SEAT_LIMIT_TOO_LOW', `Institution is for more than ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats.`);
  }
  if (seatLimit > INSTITUTION_SEAT_MAX) {
    throw new PlanChangeError('SEAT_LIMIT_TOO_HIGH', `Enter at most ${INSTITUTION_SEAT_MAX.toLocaleString('en-IN')} seats.`);
  }
  assertInvoiceable(institute);

  institute.requestedTier = 'institution';
  institute.pendingReplacement = {
    kind: 'plan-change',
    direction: 'upgrade',
    targetPlan: 'institution',
    effectiveMode: input.effectiveMode === 'cycle-end' ? 'cycle-end' : 'immediate',
    targetSeatLimit: seatLimit,
    note: input.note?.trim() || undefined,
    requestedAt: new Date(),
  };
  await institute.save();
  invalidateInstituteCache();
  await audit({
    action: 'billing.plan-change-requested',
    entity: 'Institute',
    entityId: institute._id,
    after: { direction: 'upgrade', seatLimit, effectiveMode: institute.pendingReplacement.effectiveMode },
  });
  await notifyPlatformAdmins('billing.plan-change-requested', {
    instituteName: institute.name,
    pocName: institute.pointOfContact?.name ?? '',
    note: institute.pendingReplacement.note ?? '',
  });
  return summarizePendingReplacement(institute)!;
}

export interface ApprovePlanChangeInput {
  adminSetPriceRupees: number;
  seatLimit?: number;
}

/** Platform-owner prices + approves an Institution upgrade request (MD20). */
export async function approvePlanChange(instituteId: string, input: ApprovePlanChangeInput): Promise<PlanChangeSummary> {
  const institute = await loadInstitute(instituteId);
  const pr = institute.pendingReplacement;
  if (pr?.kind !== 'plan-change' || pr.direction !== 'upgrade') {
    throw new PlanChangeError('NO_UPGRADE_REQUEST', 'There is no Institution-upgrade request to approve for this institute.', 404);
  }
  if (pr.approvedAt) {
    throw new PlanChangeError('ALREADY_APPROVED', 'This upgrade request has already been priced and approved.');
  }
  if (!(input.adminSetPriceRupees > 0)) {
    throw new PlanChangeError('INVALID_PRICE', 'Enter a positive monthly price.');
  }
  const targetPricePaise = Math.round(input.adminSetPriceRupees * 100);
  const targetSeatLimit = input.seatLimit ?? pr.targetSeatLimit;
  if (targetSeatLimit != null && targetSeatLimit <= STANDARD_SEAT_CAP) {
    throw new PlanChangeError('SEAT_LIMIT_TOO_LOW', `Institution seat limit must be more than ${STANDARD_SEAT_CAP.toLocaleString('en-IN')}.`);
  }

  const gateway = getRazorpayGateway();
  let plan;
  try {
    plan = await gateway.createPlan({
      amountPaise: targetPricePaise,
      name: `${institute.name} — Institution tier (upgrade)`,
    });
  } catch (error) {
    throw mapGatewayError(error);
  }

  // Advisor: set adminSetPrice at approval, not at swap — `resolveInstitutionPlanId` and the
  // promo-revert path both read it, and `plan` is still 'standard' so nothing bills off it yet.
  institute.adminSetPrice = targetPricePaise;
  institute.pendingReplacement = {
    ...pr,
    targetPricePaise,
    targetSeatLimit: targetSeatLimit ?? pr.targetSeatLimit,
    targetRazorpayPlanId: plan.id,
    approvedAt: new Date(),
  };
  await institute.save();
  invalidateInstituteCache();
  await audit({
    action: 'billing.plan-change-approved',
    entity: 'Institute',
    entityId: institute._id,
    after: { targetPricePaise, targetSeatLimit: institute.pendingReplacement.targetSeatLimit, razorpayPlanId: plan.id },
  });
  await notifyInstituteAdmin(institute, 'billing.plan-change-approved', {
    amount: `Rs. ${(targetPricePaise / 100).toLocaleString('en-IN')}`,
    effect: institute.pendingReplacement.effectiveMode,
    nextBillingDate: institute.nextBillingDate?.toISOString() ?? '',
  });
  return summarizePendingReplacement(institute)!;
}

export interface PlanChangeCheckoutResult {
  razorpaySubscriptionId: string;
  razorpayKeyId: string | undefined;
  cycleOneAmountPaise: number;
  cycleTwoAmountPaise: number;
  immediate: boolean;
}

/**
 * institute-admin authorizes the replacement Institution mandate. Immediate: an addon funds the
 * fresh cycle-1 charge today. Cycle-end: `start_at = nextBillingDate`, no charge today. The swap
 * itself is webhook-driven (`applyPlanChangeSwap` on the first charge).
 */
export async function createPlanChangeCheckout(instituteId: string): Promise<PlanChangeCheckoutResult> {
  const institute = await loadInstitute(instituteId);
  const pr = institute.pendingReplacement;
  if (pr?.kind !== 'plan-change') {
    throw new PlanChangeError('NO_PENDING_CHANGE', 'There is no pending plan change to authorize.', 404);
  }

  // Downgrade: the replacement Standard sub was already created at request time — this call
  // just hands its id back so the customer can authorize the (lower) mandate. No charge today.
  if (pr.direction === 'downgrade') {
    if (!pr.newSubscriptionId) {
      throw new PlanChangeError('NO_PENDING_CHANGE', 'The downgrade has no replacement subscription to authorize.', 404);
    }
    const stdTotal = computeCycleAmounts(STANDARD_TIER_MONTHLY_PRICE_PAISE, sameProviderState(institute), undefined).total;
    return {
      razorpaySubscriptionId: pr.newSubscriptionId,
      razorpayKeyId: config.RAZORPAY_KEY_ID,
      cycleOneAmountPaise: 0,
      cycleTwoAmountPaise: stdTotal,
      immediate: false,
    };
  }

  if (!pr.approvedAt || !pr.targetPricePaise || !pr.targetRazorpayPlanId) {
    throw new PlanChangeError('NOT_PRICED', 'This upgrade has not been priced by ColabHub yet.');
  }
  assertInvoiceable(institute);

  const immediate = pr.effectiveMode !== 'cycle-end';
  const sameState = sameProviderState(institute);
  const cycleOne = computeCycleAmounts(pr.targetPricePaise, sameState, undefined);
  const cycleTwo = computeCycleAmounts(pr.targetPricePaise, sameState, undefined);

  // Reuse a still-live replacement sub if the admin re-opens the prompt.
  if (pr.newSubscriptionId) {
    try {
      const live = await getRazorpayGateway().fetchSubscription(pr.newSubscriptionId);
      if (live && !['cancelled', 'completed', 'expired', 'halted'].includes(live.status)) {
        return {
          razorpaySubscriptionId: pr.newSubscriptionId,
          razorpayKeyId: config.RAZORPAY_KEY_ID,
          cycleOneAmountPaise: immediate ? cycleOne.total : 0,
          cycleTwoAmountPaise: cycleTwo.total,
          immediate,
        };
      }
    } catch (error) {
      logger.warn('Plan-change checkout: could not reuse replacement subscription; creating a new one', {
        subscriptionId: pr.newSubscriptionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const gateway = getRazorpayGateway();
  const now = Math.floor(Date.now() / 1000);
  const startAt = immediate
    ? now + BILLING_PERIOD_SECONDS
    : Math.floor((institute.nextBillingDate?.getTime() ?? Date.now() + BILLING_PERIOD_SECONDS * 1000) / 1000);

  let subscription;
  try {
    subscription = await gateway.createSubscription({
      planId: pr.targetRazorpayPlanId,
      startAt,
      totalCount: MAX_TOTAL_COUNT,
      cycleOneAmountPaise: immediate ? cycleOne.total : 0,
      cycleOneDescription: immediate ? 'Institution upgrade — first cycle' : 'Institution upgrade (no charge today)',
      notes: { instituteId: String(institute._id), planChange: 'upgrade' },
    });
  } catch (error) {
    throw mapGatewayError(error);
  }

  if (immediate) {
    await PaymentRecord.create({
      instituteId: institute._id,
      subtotal: cycleOne.subtotal,
      discountAmount: cycleOne.discountAmount,
      taxAmount: cycleOne.taxAmount,
      total: cycleOne.total,
      status: 'pending',
      razorpaySubscriptionId: subscription.id,
      timestamp: new Date(),
      ...invoiceParties(institute),
    });
  }

  institute.pendingReplacement = { ...pr, newSubscriptionId: subscription.id };
  await institute.save();
  invalidateInstituteCache();
  await audit({
    action: 'billing.plan-change-checkout-created',
    entity: 'Institute',
    entityId: institute._id,
    after: { newSubscriptionId: subscription.id, immediate, cycleOneAmountPaise: immediate ? cycleOne.total : 0 },
  });

  return {
    razorpaySubscriptionId: subscription.id,
    razorpayKeyId: config.RAZORPAY_KEY_ID,
    cycleOneAmountPaise: immediate ? cycleOne.total : 0,
    cycleTwoAmountPaise: cycleTwo.total,
    immediate,
  };
}

export interface CancelPlanChangeResult {
  cancelled: boolean;
  tooLate: boolean;
  /** When too-late: the Institution sub is already cycle-end-cancelled; "Keep subscription" is the recovery. */
  recovery?: 'keep-subscription';
}

/** Undo a still-pending tier change (MD18). */
export async function cancelPendingPlanChange(instituteId: string): Promise<CancelPlanChangeResult> {
  const institute = await loadInstitute(instituteId);
  const pr = institute.pendingReplacement;
  if (pr?.kind !== 'plan-change') {
    throw new PlanChangeError('NO_PENDING_CHANGE', 'There is no pending plan change to cancel.', 404);
  }

  if (pr.newSubscriptionId) {
    try {
      await getRazorpayGateway().cancelSubscription(pr.newSubscriptionId, false);
    } catch (error) {
      logger.warn('Plan-change undo: could not cancel the replacement subscription (may already be gone)', {
        subscriptionId: pr.newSubscriptionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const tooLate = !!pr.oldSubCancelScheduledAt;
  institute.pendingReplacement = undefined;
  institute.requestedTier = institute.plan; // leave no trace of the cancelled change
  // Also drop pending PaymentRecords for the abandoned replacement sub so a stray webhook
  // can't reconstruct an invoice from them.
  if (pr.newSubscriptionId) {
    await PaymentRecord.updateMany(
      { instituteId: institute._id, razorpaySubscriptionId: pr.newSubscriptionId, status: 'pending' },
      { $set: { status: 'failed' } },
    );
  }

  if (tooLate) {
    // The old Institution sub is already cancel-scheduled on Razorpay and cannot be revived.
    // Move the institute into the honor period now so "Keep subscription" is immediately offered.
    institute.cancelAtCycleEnd = true;
    if (!institute.cancelReason) institute.cancelReason = 'user-requested';
  }

  await institute.save();
  invalidateInstituteCache();
  await audit({
    action: 'billing.plan-change-aborted',
    entity: 'Institute',
    entityId: institute._id,
    after: { via: 'user-undo', direction: pr.direction, tooLate },
  });
  await notifyInstituteAdmin(institute, 'billing.plan-change-aborted', {
    targetPlan: pr.targetPlan,
    reason: tooLate ? 'the change was already being finalized' : 'you cancelled it',
  });

  return {
    cancelled: true,
    tooLate,
    ...(tooLate ? { recovery: 'keep-subscription' as const } : {}),
  };
}

/**
 * MD19: cycle-end effect-prep, run every 15 min alongside the other billing jobs. For a pending
 * cycle-end change whose renewal is near: abort if the replacement mandate was never authorized
 * or (downgrade) the institute is now over the Standard cap; otherwise cancel-schedule the old
 * subscription so it does not take a final full-price charge. The swap itself stays webhook-driven.
 */
const EFFECT_PREP_LEAD_MS = 24 * 60 * 60 * 1000;
const EFFECT_PREP_PANIC_MS = 2 * 60 * 60 * 1000;

export async function runPlanChangeEffectPrep(): Promise<{ prepared: number; aborted: number }> {
  const now = Date.now();
  const horizon = new Date(now + EFFECT_PREP_LEAD_MS);
  const candidates = await Institute.find({
    'pendingReplacement.kind': 'plan-change',
    'pendingReplacement.effectiveMode': 'cycle-end',
    'pendingReplacement.newSubscriptionId': { $exists: true, $nin: [null, ''] },
    'pendingReplacement.oldSubCancelScheduledAt': { $exists: false },
    nextBillingDate: { $exists: true, $lte: horizon },
  });

  let prepared = 0;
  let aborted = 0;
  for (const institute of candidates) {
    const pr = institute.pendingReplacement!;
    const gateway = getRazorpayGateway();
    const msToRenewal = (institute.nextBillingDate?.getTime() ?? 0) - now;
    const panic = msToRenewal <= EFFECT_PREP_PANIC_MS;

    const abortReason = !pr.authorizedAt
      ? 'the new payment mandate was not authorized in time'
      : pr.direction === 'downgrade' && (await countInstituteSeats(institute._id)) > STANDARD_SEAT_CAP
        ? `this institute now has more than ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} users`
        : panic
          ? 'the change could not be finalized safely before renewal'
          : undefined;

    if (abortReason) {
      try {
        if (pr.newSubscriptionId) await gateway.cancelSubscription(pr.newSubscriptionId, false);
      } catch (error) {
        logger.warn('Plan-change effect-prep abort: could not cancel the replacement subscription', {
          instituteId: String(institute._id),
          error: error instanceof Error ? error.message : String(error),
        });
      }
      institute.pendingReplacement = undefined;
      institute.requestedTier = institute.plan; // leave no trace of the aborted change
      await PaymentRecord.updateMany(
        { instituteId: institute._id, razorpaySubscriptionId: pr.newSubscriptionId, status: 'pending' },
        { $set: { status: 'failed' } },
      );
      await institute.save();
      aborted++;
      await audit({
        action: 'billing.plan-change-aborted',
        entity: 'Institute',
        entityId: institute._id,
        after: { via: 'effect-prep', direction: pr.direction, reason: abortReason },
      });
      await notifyInstituteAdmin(institute, 'billing.plan-change-aborted', {
        targetPlan: pr.targetPlan,
        reason: abortReason,
      });
      continue;
    }

    // Proceed: stop the outgoing sub's next charge; it keeps access through cycle end (our honor
    // of the paid period is implicit — accessState stays 'active', the swap flips billing).
    try {
      await gateway.cancelSubscription(institute.razorpaySubscriptionId!, true);
    } catch (error) {
      logger.error('Plan-change effect-prep: could not cancel-schedule the outgoing subscription', {
        instituteId: String(institute._id),
        subscriptionId: institute.razorpaySubscriptionId,
        error: error instanceof Error ? error.message : String(error),
      });
      continue; // retry next run; if it never succeeds the panic branch above aborts near renewal
    }
    institute.pendingReplacement = { ...pr, oldSubCancelScheduledAt: new Date() };
    await institute.save();
    prepared++;
    await audit({
      action: 'billing.plan-change-effect-prepped',
      entity: 'Institute',
      entityId: institute._id,
      after: { direction: pr.direction, outgoingSubscriptionId: institute.razorpaySubscriptionId },
    });
  }

  if (prepared > 0 || aborted > 0) invalidateInstituteCache();
  return { prepared, aborted };
}

/**
 * MD20: TTL for an un-authorized *immediate* Institution upgrade. A "schedule at renewal" change
 * is bounded by `runPlanChangeEffectPrep` at its cycle boundary; an immediate upgrade has no such
 * boundary, so a request the institute-admin never authorizes — whether or not ColabHub priced it,
 * and whether or not checkout got as far as minting the replacement sub — is swept this long after
 * `requestedAt`. `effectiveMode: 'immediate'` is only ever an upgrade (a downgrade is always
 * cycle-end), so this query cannot touch a downgrade.
 */
const IMMEDIATE_UPGRADE_REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function expireStalePlanChangeRequests(): Promise<{ expired: number }> {
  const cutoff = new Date(Date.now() - IMMEDIATE_UPGRADE_REQUEST_TTL_MS);
  const candidates = await Institute.find({
    'pendingReplacement.kind': 'plan-change',
    'pendingReplacement.effectiveMode': 'immediate',
    'pendingReplacement.authorizedAt': { $exists: false },
    'pendingReplacement.requestedAt': { $lte: cutoff },
  });

  let expired = 0;
  for (const institute of candidates) {
    const pr = institute.pendingReplacement!;

    // Checkout may have minted the replacement sub before the admin walked away — cancel it and
    // fail its pending cycle-1 PaymentRecord so no stray webhook can reconstruct an invoice.
    if (pr.newSubscriptionId) {
      try {
        await getRazorpayGateway().cancelSubscription(pr.newSubscriptionId, false);
      } catch (error) {
        logger.warn('Plan-change request expiry: could not cancel the dangling replacement subscription', {
          instituteId: String(institute._id),
          subscriptionId: pr.newSubscriptionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      await PaymentRecord.updateMany(
        { instituteId: institute._id, razorpaySubscriptionId: pr.newSubscriptionId, status: 'pending' },
        { $set: { status: 'failed' } },
      );
    }

    institute.pendingReplacement = undefined;
    institute.requestedTier = institute.plan; // leave no trace of the expired request
    await institute.save();
    expired++;

    await audit({
      action: 'billing.plan-change-aborted',
      entity: 'Institute',
      entityId: institute._id,
      after: { via: 'request-expiry', direction: pr.direction, ttlDays: IMMEDIATE_UPGRADE_REQUEST_TTL_MS / (24 * 60 * 60 * 1000) },
    });
    await notifyInstituteAdmin(institute, 'billing.plan-change-aborted', {
      targetPlan: pr.targetPlan,
      reason: 'the upgrade request expired before the new payment mandate was authorized',
    });
  }

  if (expired > 0) invalidateInstituteCache();
  return { expired };
}

// Re-export so route code that already imports from this module has one place to catch on.
export { isHonorPeriod, isContinuationPendingAuth };
