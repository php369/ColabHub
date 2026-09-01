import { Institute, ICardOnFile, IInstitute } from '../../models/Institute';
import { PaymentRecord } from '../../models/PaymentRecord';
import { RazorpayWebhookEvent } from '../../models/RazorpayWebhookEvent';
import { User } from '../../models/User';
import { getRazorpayGateway, isRazorpayBillable, UNLIMITED_PROMO_HOLD_SECONDS } from './razorpayGateway';
import { GRACE_PERIOD_MS, BILLING_PERIOD_MS, beginAccessLockout, clearAccessLockout, restoredAccessState, applyAuthorizedContinuation, isFormerRazorpaySubscription, resolveNextBillingDateSync } from './billingLifecycle';
import { generateInvoiceForPayment, hostedInvoiceUrl } from './invoiceService';
import { sendNotification } from '../notifications/notificationService';
import { audit } from '../auditService';
import { invalidateInstituteCache, countInstituteSeats } from '../instituteService';
import { provisionInstituteOnFirstPayment } from '../instituteProvisioningService';
import { lockSingleInstitutePromoOnPayment, endRecurringPromoOnInstitute, computeRecurringSnapshot, recordSuccessfulPromoRedemption } from './promoRecurring';
import { scheduleCancelAtCycleEnd } from './dnsUnverifiedJob';
import { STANDARD_TIER_MONTHLY_PRICE_PAISE, STANDARD_SEAT_CAP } from './pricingService';
import { config } from '../../config/environment';
import { logger } from '../../utils/logger';

/**
 * M4: Razorpay webhook handler — the single place that drives `accessState`/`billingStatus`
 * transitions from real payment events. Capture-driven by design (keys off `subscription.charged`,
 * never `subscription.activated`): correct regardless of whether the underlying rail settles
 * synchronously (card/netbanking) or asynchronously (bank-mandate rails like eNACH) — see
 * MONETIZATION_PLAN.md M4 "Resolved design" for the reasoning.
 */

export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebhookVerificationError';
  }
}

async function notifyInstituteAdmins(institute: IInstitute, templateKey: string, data: Record<string, string | number>) {
  const email = institute.pointOfContact?.email;
  if (!email) return;
  const admin = await User.findOne({ instituteId: institute._id, role: 'institute-admin' }).select('_id');
  await sendNotification({
    email,
    userId: admin?._id,
    templateKey,
    data,
    channels: admin ? ['in-app', 'email'] : ['email'],
  });
}

async function findInstituteBySubscription(subscriptionId: string): Promise<IInstitute | null> {
  const institute = await Institute.findOne({
    $or: [
      { razorpaySubscriptionId: subscriptionId },
      { continuationSubscriptionId: subscriptionId },
      { formerRazorpaySubscriptionIds: subscriptionId },
      // MD18: a tier-change replacement sub is tracked only here, never on continuationSubscriptionId.
      { 'pendingReplacement.newSubscriptionId': subscriptionId },
    ],
  });
  if (!institute) {
    logger.warn(`Razorpay webhook: no institute found for subscription ${subscriptionId} — ignoring`);
  }
  return institute;
}

/** Billing-portal snapshot of the payment method used on the latest successful charge. */
function accountLast4(value: unknown): string | undefined {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length < 4) return undefined;
  return digits.slice(-4);
}

function bankCodeFromIfsc(ifsc?: string): string | undefined {
  const code = (ifsc ?? '').trim().toUpperCase();
  if (code.length < 4) return undefined;
  return code.slice(0, 4);
}

function normalizeAuthType(value: unknown): string | undefined {
  const authType = String(value ?? '').trim().toLowerCase();
  return authType || undefined;
}

function extractEmandateDetails(source: any): Pick<ICardOnFile, 'bank' | 'last4' | 'authType'> {
  if (!source) return {};
  const bankAccount = source.bank_details ?? source.bank_account ?? source.token?.bank_account;
  const bank = (source.bank ?? bankCodeFromIfsc(bankAccount?.ifsc ?? bankAccount?.ifsc_code))?.toString().trim().toUpperCase();
  const last4 = accountLast4(bankAccount?.account_number);
  const authType = normalizeAuthType(source.auth_type ?? source.authType);
  return {
    ...(authType ? { authType } : {}),
    ...(bank ? { bank } : {}),
    ...(last4 ? { last4 } : {}),
  };
}

function snapshotEmandateMethod(payment: any): ICardOnFile {
  const details = extractEmandateDetails(payment);
  const card = payment?.card;
  const authType = details.authType
    ?? (card ? 'debitcard' : undefined);
  // `network`/`type` describe a *card* — only carry them when the `last4` we keep is the
  // card's (Razorpay gave us no bank account number). Otherwise `last4` is the debited bank
  // account and a stray card network would make the billing portal mislabel it.
  const useCardLast4 = !!card?.last4 && !details.last4;
  return {
    method: 'emandate',
    ...details,
    ...(authType ? { authType } : {}),
    ...(useCardLast4 ? { last4: String(card.last4) } : {}),
    ...(useCardLast4 && card?.network ? { network: card.network } : {}),
    ...(useCardLast4 && card?.type ? { type: card.type } : {}),
  };
}

export function snapshotPaymentMethod(payment: any): ICardOnFile | undefined {
  const method = (payment?.method ?? '').toLowerCase();
  if (method === 'card' && payment.card) {
    return {
      method: 'card',
      last4: payment.card.last4,
      network: payment.card.network,
      type: payment.card.type,
      ...(payment.card.expiry_month ? { expiryMonth: Number(payment.card.expiry_month) } : {}),
      ...(payment.card.expiry_year ? { expiryYear: Number(payment.card.expiry_year) } : {}),
    };
  }
  if (method === 'upi') {
    return {
      method: 'upi',
      ...(payment.vpa ? { vpa: payment.vpa } : {}),
      ...(payment.wallet ? { wallet: payment.wallet } : {}),
    };
  }
  if (method === 'emandate' || method === 'nach' || method === 'enach') {
    return snapshotEmandateMethod(payment);
  }
  if (method === 'netbanking') {
    return {
      method: 'netbanking',
      ...(payment.bank ? { bank: String(payment.bank).trim().toUpperCase() } : {}),
    };
  }
  if (method === 'wallet') {
    return {
      method: 'wallet',
      ...(payment.wallet ? { wallet: payment.wallet } : {}),
    };
  }
  if (payment.card) {
    return {
      method: 'card',
      last4: payment.card.last4,
      network: payment.card.network,
      type: payment.card.type,
      ...(payment.card.expiry_month ? { expiryMonth: Number(payment.card.expiry_month) } : {}),
      ...(payment.card.expiry_year ? { expiryYear: Number(payment.card.expiry_year) } : {}),
    };
  }
  return undefined;
}

function emandateNeedsTokenEnrichment(snapshot: ICardOnFile, payment: any): boolean {
  if (snapshot.method !== 'emandate') return false;
  if (!payment?.token_id) return false;
  return !snapshot.last4 || !snapshot.authType || !snapshot.bank;
}

function mergeEmandateSnapshot(base: ICardOnFile, payment: any, token: any): ICardOnFile {
  const tokenDetails = extractEmandateDetails(token);
  const card = payment?.card;
  const authType = base.authType ?? tokenDetails.authType ?? (card ? 'debitcard' : undefined);
  const accountLast4Value = base.last4 ?? tokenDetails.last4;
  // Same rule as snapshotEmandateMethod: keep `network`/`type` only when `last4` is the card's.
  const useCardLast4 = !accountLast4Value && !!card?.last4;
  return {
    ...base,
    ...(authType ? { authType } : {}),
    bank: base.bank ?? tokenDetails.bank,
    last4: accountLast4Value ?? (useCardLast4 ? String(card.last4) : undefined),
    network: useCardLast4 ? (base.network ?? card?.network) : undefined,
    type: useCardLast4 ? (base.type ?? card?.type) : undefined,
  };
}

/** Async snapshot — fetches Razorpay token metadata for eNACH when the payment payload is sparse. */
export async function resolvePaymentMethodSnapshot(payment: any): Promise<ICardOnFile | undefined> {
  const base = snapshotPaymentMethod(payment);
  if (!base) return undefined;
  if (!emandateNeedsTokenEnrichment(base, payment)) return base;
  try {
    const token = await getRazorpayGateway().fetchToken(String(payment.token_id));
    return mergeEmandateSnapshot(base, payment, token);
  } catch (error) {
    logger.warn('Could not fetch Razorpay token to enrich eNACH payment-method snapshot', {
      tokenId: payment.token_id,
      error: error instanceof Error ? error.message : String(error),
    });
    return base;
  }
}

function normalizeTokenVpa(vpa: unknown): string | undefined {
  if (!vpa) return undefined;
  if (typeof vpa === 'string') return vpa.trim() || undefined;
  const v = vpa as { address?: string; username?: string; handle?: string };
  if (v.address) return String(v.address).trim() || undefined;
  if (v.username && v.handle) return `${v.username}@${v.handle}`;
  return undefined;
}

/**
 * Map a Razorpay Autopay mandate token (from `fetchToken` or a customer-tokens listing) to a
 * billing-portal payment-method snapshot. The only source for zero-charge checkouts
 * (₹0 / 100%-off recurring), where no `subscription.charged` payment ever exists to read.
 */
export function snapshotFromToken(token: any): ICardOnFile | undefined {
  if (!token) return undefined;
  const method = String(token.method ?? '').toLowerCase();
  if (method === 'emandate' || method === 'nach' || method === 'enach') {
    return { method: 'emandate', ...extractEmandateDetails(token) };
  }
  const card = token.card;
  if (method === 'card' || card) {
    return {
      method: 'card',
      ...(card?.last4 ? { last4: String(card.last4) } : {}),
      ...(card?.network ? { network: card.network } : {}),
      ...(card?.type ? { type: card.type } : {}),
      ...(card?.expiry_month ? { expiryMonth: Number(card.expiry_month) } : {}),
      ...(card?.expiry_year ? { expiryYear: Number(card.expiry_year) } : {}),
    };
  }
  if (method === 'upi') {
    const vpa = normalizeTokenVpa(token.vpa);
    return { method: 'upi', ...(vpa ? { vpa } : {}) };
  }
  return undefined;
}

function pickMandateToken(tokens: any[]): any | undefined {
  if (!Array.isArray(tokens) || tokens.length === 0) return undefined;
  const recurring = tokens.filter((t) => t?.recurring === true || t?.recurring === 1);
  const pool = recurring.length ? recurring : tokens;
  // created_at is unix seconds on a Razorpay token entity — newest mandate wins.
  return [...pool].sort((a, b) => (b?.created_at ?? 0) - (a?.created_at ?? 0))[0];
}

/**
 * Snapshot the payment method straight from the subscription's Autopay mandate, for checkouts
 * that never produce a `subscription.charged` payment (₹0 / 100%-off recurring) — so
 * `resolvePaymentMethodSnapshot` (which needs a payment) has nothing to work from. Best-effort:
 * any failure, or log-only mode, yields undefined.
 */
export async function resolvePaymentMethodFromSubscription(subscriptionId: string): Promise<ICardOnFile | undefined> {
  const gateway = getRazorpayGateway();
  if (gateway.mode !== 'razorpay') return undefined;
  try {
    const sub = await gateway.fetchSubscription(subscriptionId);
    if (sub.tokenId) {
      const snapshot = snapshotFromToken(await gateway.fetchToken(sub.tokenId));
      if (snapshot) return snapshot;
    }
    if (sub.customerId) {
      const token = pickMandateToken(await gateway.fetchCustomerTokens(sub.customerId));
      const snapshot = token ? snapshotFromToken(token) : undefined;
      if (snapshot) return snapshot;
    }
  } catch (error) {
    logger.warn('Could not resolve payment-method snapshot from subscription mandate', {
      subscriptionId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return undefined;
}

export function hasPaymentMethodSnapshot(snapshot: IInstitute['cardOnFile'] | undefined): boolean {
  if (!snapshot) return false;
  return !!(snapshot.method || snapshot.last4 || snapshot.bank || snapshot.vpa || snapshot.network);
}

export function isUnlimitedPromoHold(institute: Pick<IInstitute, 'appliedPromoCode' | 'promoEndsAfterPaidCount'>): boolean {
  return !!institute.appliedPromoCode && institute.promoEndsAfterPaidCount == null;
}

function applyNextBillingDateFromRazorpay(
  institute: IInstitute,
  sub: { charge_at?: number | null; start_at?: number; paid_count?: number },
): void {
  const resolved = resolveNextBillingDateSync(institute.nextBillingDate, {
    chargeAt: sub.charge_at,
    startAt: sub.start_at,
    paidCount: sub.paid_count,
  });
  if (resolved) institute.nextBillingDate = resolved;
}

function planChangeMonthlyPaise(pr: NonNullable<IInstitute['pendingReplacement']>): number | undefined {
  if (pr.targetPlan === 'standard') return STANDARD_TIER_MONTHLY_PRICE_PAISE;
  return pr.targetPricePaise;
}

/**
 * MD17–MD19: the atomic tier-change swap, applied when the replacement subscription's first
 * charge lands. Mirrors `applyAuthorizedContinuation`'s discipline — former-id bookkeeping
 * BEFORE the pointer swap, so the replaced sub's trailing `subscription.cancelled` is a no-op.
 * `plan`, `seatLimit`, `adminSetPrice`, `razorpayPlanId` and `recurringCycleAmounts` all move
 * in the same save. Never re-freezes: the caller only reaches here when `firstActivatedAt` is set.
 */
async function applyPlanChangeSwap(institute: IInstitute, sub: any): Promise<void> {
  const pr = institute.pendingReplacement!;
  const newSubId: string = sub.id;
  const oldSubId = institute.razorpaySubscriptionId;

  if (oldSubId && oldSubId !== newSubId) {
    const former = institute.formerRazorpaySubscriptionIds ?? [];
    if (!former.includes(oldSubId)) {
      institute.formerRazorpaySubscriptionIds = [...former, oldSubId];
    }
  }

  institute.razorpaySubscriptionId = newSubId;
  institute.plan = pr.targetPlan;
  if (pr.targetSeatLimit != null) institute.seatLimit = pr.targetSeatLimit;
  if (pr.direction === 'upgrade' && pr.targetPricePaise != null) institute.adminSetPrice = pr.targetPricePaise;
  if (pr.targetRazorpayPlanId) institute.razorpayPlanId = pr.targetRazorpayPlanId;
  institute.requestedTier = undefined;
  institute.billingStatus = 'active';
  // A tier change never carries a promo across — the replacement sub was created without one.
  institute.appliedPromoCode = undefined;
  institute.promoEndsAfterPaidCount = undefined;
  if (sub.charge_at || sub.start_at) applyNextBillingDateFromRazorpay(institute, sub);

  // A tier change never carries a promo across — recompute the cycle-2+ split from the new
  // plan's own monthly amount (same helper handleSubscriptionCharged uses for a promo expiry).
  const monthly = planChangeMonthlyPaise(pr);
  if (monthly) {
    const addresseeState = institute.billToUniversity ? institute.billingAddress?.state : institute.payerAddress?.state;
    const providerState = config.PROVIDER_ADDRESS_STATE;
    const sameState = !!providerState && !!addresseeState
      && addresseeState.trim().toLowerCase() === providerState.trim().toLowerCase();
    institute.recurringCycleAmounts = computeRecurringSnapshot(monthly, sameState, undefined);
  }

  institute.pendingReplacement = undefined;

  if (oldSubId && oldSubId !== newSubId) {
    try {
      await getRazorpayGateway().cancelSubscription(oldSubId, false);
    } catch (error) {
      logger.warn('Plan change: could not cancel the replaced subscription (it may already have ended)', {
        instituteId: String(institute._id),
        oldSubId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/** MD18: the replacement mandate for a pending tier change was authorized (₹0 today). */
async function tryAuthorizePlanChange(subscriptionId: string): Promise<boolean> {
  const institute = await findInstituteBySubscription(subscriptionId);
  if (!institute) return false;
  const pr = institute.pendingReplacement;
  if (pr?.kind !== 'plan-change' || pr.newSubscriptionId !== subscriptionId) return false;
  if (pr.authorizedAt) return true;
  institute.pendingReplacement = { ...pr, authorizedAt: new Date() };
  await institute.save();
  invalidateInstituteCache();
  await audit({
    action: 'billing.plan-change-authorized',
    entity: 'Institute',
    entityId: institute._id,
    after: { subscriptionId, direction: pr.direction, targetPlan: pr.targetPlan },
  });
  return true;
}

async function handleSubscriptionCharged(payload: any): Promise<void> {
  const sub = payload.payload.subscription.entity;
  const payment = payload.payload.payment.entity;
  const institute = await findInstituteBySubscription(sub.id);
  if (!institute) return;
  if (isFormerRazorpaySubscription(institute, sub.id)) return;
  if (institute.continuationSubscriptionId === sub.id) {
    applyAuthorizedContinuation(institute, sub.id, {
      chargeAt: sub.charge_at,
      startAt: sub.start_at,
      paidCount: sub.paid_count,
    });
  }

  const isCycleOne = sub.paid_count === 1;

  // MD17–MD19: this charge is the replacement subscription's first charge for a pending tier
  // change. Do the swap *before* the PaymentRecord block below so the reconstructed invoice
  // (cycle-end downgrade has no pre-created record) uses the new plan's recurringCycleAmounts,
  // not the plan being replaced. Only ever reached for an already-verified institute
  // (`firstActivatedAt` set) — a tier change is impossible before first activation (MD16).
  const prForSwap = institute.pendingReplacement;
  const isPlanChangeSwap = prForSwap?.kind === 'plan-change'
    && prForSwap.newSubscriptionId === sub.id
    && !!institute.firstActivatedAt;
  let planChangeDowngradeOverCap = false;
  if (isPlanChangeSwap) {
    planChangeDowngradeOverCap = prForSwap!.direction === 'downgrade'
      && (await countInstituteSeats(institute._id)) > STANDARD_SEAT_CAP;
    await applyPlanChangeSwap(institute, sub);
  }

  // Idempotency: a retry (dedupe claim released because a *later* step in a previous
  // delivery failed, e.g. institute.save()) must not re-match on status:'pending' — that
  // record is already 'success' from the earlier attempt. Match on the actual Razorpay
  // payment id first so a retry reuses it instead of reconstructing a second record.
  let record = await PaymentRecord.findOne({ razorpaySubscriptionId: sub.id, razorpayPaymentId: payment.id });
  const alreadyRecorded = !!record;

  if (!record && isCycleOne) {
    record = await PaymentRecord.findOne({ razorpaySubscriptionId: sub.id, status: 'pending' });
  }

  if (isCycleOne && !record) {
    logger.error(`Razorpay webhook: cycle-1 charge for subscription ${sub.id} but no pending PaymentRecord found — creating a reconstructed record`);
  }

  if (!record) {
    // Cycle 2+ (or a missing cycle-1 record recovered defensively): rebuild from the
    // full-price breakdown frozen at checkout time (institute.recurringCycleAmounts) — never
    // re-derive GST/promo logic from a bare Razorpay payment amount.
    const cycle = institute.recurringCycleAmounts;
    if (!cycle) {
      logger.error(`Razorpay webhook: subscription ${sub.id} charged but institute ${institute._id} has no recurringCycleAmounts — cannot build an invoice-accurate PaymentRecord`);
      return;
    }
    if (cycle.total !== payment.amount) {
      logger.error(`Razorpay webhook: subscription ${sub.id} charged ${payment.amount} paise but our stored recurring total is ${cycle.total} paise — mismatch recorded, using our own figure`);
    }
    record = new PaymentRecord({
      instituteId: institute._id,
      subtotal: cycle.subtotal,
      discountAmount: cycle.discountAmount ?? 0,
      promoCodeUsed: (cycle.discountAmount ?? 0) > 0 ? institute.appliedPromoCode : undefined,
      taxAmount: { cgst: cycle.cgst, sgst: cycle.sgst, igst: cycle.igst },
      total: cycle.total,
      status: 'pending',
      razorpaySubscriptionId: sub.id,
      timestamp: new Date(),
      billedTo: institute.billToUniversity ? 'university' : 'individual',
      payer: {
        name: institute.pointOfContact!.name,
        email: institute.pointOfContact!.email,
        mobile: institute.pointOfContact!.phone,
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
    });
  }

  let invoice: { invoiceNumber: string; url: string; publicToken?: string };
  if (!alreadyRecorded) {
    record.status = 'success';
    record.razorpayPaymentId = payment.id;
    record.razorpayOrderId = payment.order_id;

    invoice = await generateInvoiceForPayment(record);
    record.ourInvoiceNumber = invoice.invoiceNumber;
    record.ourInvoiceUrl = invoice.url;
    record.invoicePublicToken = invoice.publicToken;
    await record.save();
    // usedCount is successful first-cycle redemptions only — later cycles reuse the same code
    // on the invoice but must not burn another maxUses slot.
    if (isCycleOne) {
      await recordSuccessfulPromoRedemption(record.promoCodeUsed);
    }
  } else {
    invoice = { invoiceNumber: record.ourInvoiceNumber ?? '', url: record.ourInvoiceUrl ?? '' };
  }

  const wasOverdue = institute.accessState === 'overdue';
  const isResume = institute.accessState === 'cancelled'
    || institute.accessState === 'suspended-non-payment'
    || !!institute.accessSuspendedAt;
  const isContinuationFirstCharge = !!institute.continuationStartsAt
    && institute.razorpaySubscriptionId === sub.id
    && !!institute.accessState
    && institute.accessState !== 'cancelled'
    && institute.accessState !== 'suspended-non-payment';
  const isFirstEverAccessState = !institute.accessState && !isResume;
  institute.billingStatus = 'active';
  if (sub.charge_at || sub.start_at) applyNextBillingDateFromRazorpay(institute, sub);
  institute.gracePeriodEndsAt = undefined;
  if (isContinuationFirstCharge) {
    institute.continuationStartsAt = undefined;
  }
  // Billing-portal (M3.1): the only source of "current payment method on file" — Razorpay has no
  // endpoint to fetch a subscription's current payment method independent of a payment. Refreshes on
  // every successful charge (card, netbanking, eNACH, …).
  const paymentMethod = await resolvePaymentMethodSnapshot(payment);
  if (paymentMethod) {
    institute.cardOnFile = paymentMethod;
  }
  if (isContinuationFirstCharge) {
    // Already had portal access; this is the first plan invoice of the replacement sub.
  } else if (isResume) {
    clearAccessLockout(institute);
    institute.accessState = restoredAccessState(institute);
  } else if ((isCycleOne || isFirstEverAccessState) && !institute.firstActivatedAt) {
    // MD17: re-freeze guard. A `paid_count === 1` charge on a NEW subscription for an
    // already-verified institute (`firstActivatedAt` set) — an immediate tier-change swap,
    // or any other post-activation replacement sub — must never drop the institute back into
    // frozen-pending-dns behind a DNS challenge it already cleared. `isPlanChangeSwap` above
    // handles the tier-change case explicitly; this guard is the backstop for every other path.
    // M2: dependent records (SystemConfig, institute-admin User) before the flip — same G14
    // ordering as admin/:id/approve. Idempotent no-op if a prior delivery already provisioned.
    await provisionInstituteOnFirstPayment(institute);
    // MD3: Standard/Institution lands in frozen-pending-dns right after payment — the very
    // first capture, not the subscription authorization.
    institute.accessState = 'frozen-pending-dns';
    if (record.promoCodeUsed) {
      await lockSingleInstitutePromoOnPayment(record.promoCodeUsed, institute._id);
    }
  } else if (wasOverdue) {
    institute.accessState = 'active';
    if (!institute.firstActivatedAt) institute.firstActivatedAt = new Date();
  }

  if (institute.accessState === 'active' && !institute.firstActivatedAt) {
    institute.firstActivatedAt = new Date();
  }

  if (
    institute.appliedPromoCode
    && institute.promoEndsAfterPaidCount
    && typeof sub.paid_count === 'number'
    && sub.paid_count >= institute.promoEndsAfterPaidCount
  ) {
    const monthly = institute.plan === 'standard' ? STANDARD_TIER_MONTHLY_PRICE_PAISE : institute.adminSetPrice;
    if (monthly) {
      const addresseeState = institute.billToUniversity ? institute.billingAddress?.state : institute.payerAddress?.state;
      const providerState = config.PROVIDER_ADDRESS_STATE;
      const sameState = !!providerState && !!addresseeState
        && addresseeState.trim().toLowerCase() === providerState.trim().toLowerCase();
      institute.recurringCycleAmounts = computeRecurringSnapshot(monthly, sameState, undefined);
    }
    await endRecurringPromoOnInstitute(institute, 'recurring-cycle-limit-reached');
  }

  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'billing.payment-captured',
    entity: 'PaymentRecord',
    entityId: record._id,
    after: { instituteId: String(institute._id), total: record.total, cycle: isCycleOne ? 1 : 'recurring' },
  });

  await notifyInstituteAdmins(institute, (wasOverdue || isResume) ? 'billing.reactivated' : 'billing.payment-succeeded', {
    amount: `Rs. ${(record.total / 100).toFixed(2)}`,
    invoiceNumber: invoice.invoiceNumber,
    invoiceUrl: invoice.invoiceNumber ? hostedInvoiceUrl(invoice.invoiceNumber) : '',
    nextBillingDate: institute.nextBillingDate?.toISOString() ?? '',
  });

  if (isPlanChangeSwap) {
    await audit({
      action: 'billing.plan-changed',
      entity: 'Institute',
      entityId: institute._id,
      after: {
        direction: prForSwap!.direction,
        plan: institute.plan,
        seatLimit: institute.seatLimit,
        overSeatCap: planChangeDowngradeOverCap,
      },
    });
    if (planChangeDowngradeOverCap) {
      await notifyInstituteAdmins(institute, 'billing.plan-downgraded-over-seats', {
        currentSeats: await countInstituteSeats(institute._id),
        cap: STANDARD_SEAT_CAP,
      });
    } else {
      await notifyInstituteAdmins(institute, 'billing.plan-changed', {
        targetPlan: institute.plan ?? '',
        nextBillingDate: institute.nextBillingDate?.toISOString() ?? '',
        amount: institute.recurringCycleAmounts ? `Rs. ${(institute.recurringCycleAmounts.total / 100).toFixed(2)}` : '',
      });
    }
  }
}

async function handleSubscriptionPending(payload: any): Promise<void> {
  const sub = payload.payload.subscription.entity;
  const institute = await findInstituteBySubscription(sub.id);
  if (!institute) return;

  institute.billingStatus = 'failed';
  const startingGrace = institute.accessState !== 'overdue';
  if (startingGrace) {
    institute.accessState = 'overdue';
    institute.gracePeriodEndsAt = new Date(Date.now() + GRACE_PERIOD_MS);
  }
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'billing.charge-failed',
    entity: 'Institute',
    entityId: institute._id,
    after: { subscriptionId: sub.id, gracePeriodEndsAt: institute.gracePeriodEndsAt },
  });

  if (startingGrace) {
    await notifyInstituteAdmins(institute, 'billing.payment-failed', {
      amount: institute.recurringCycleAmounts ? `Rs. ${(institute.recurringCycleAmounts.total / 100).toFixed(2)}` : 'your subscription amount',
      graceDays: 2,
      graceEndsAt: institute.gracePeriodEndsAt?.toISOString() ?? '',
      billingUrl: `${config.FRONTEND_URL}/billing`,
    });
  }
}

async function handleSubscriptionHalted(payload: any): Promise<void> {
  const sub = payload.payload.subscription.entity;
  const institute = await findInstituteBySubscription(sub.id);
  if (!institute) return;

  // Mandate gone / retries exhausted. Keep the paid cycle: schedule cancel at cycle end
  // rather than mid-cycle lockout. Failed-charge grace (subscription.pending → overdue)
  // still applies when a method is on file but a debit failed.
  const keepThroughPaidCycle = institute.accessState === 'active'
    || institute.accessState === 'frozen-pending-dns';
  if (keepThroughPaidCycle) {
    await scheduleCancelAtCycleEnd(institute, 'payment-method-removed');
    return;
  }

  institute.billingStatus = 'failed';
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'billing.retries-exhausted',
    entity: 'Institute',
    entityId: institute._id,
    after: { subscriptionId: sub.id },
  });
}

async function handleSubscriptionCompleted(payload: any): Promise<void> {
  const sub = payload.payload.subscription.entity;
  const institute = await findInstituteBySubscription(sub.id);
  if (!institute) return;
  if (isFormerRazorpaySubscription(institute, sub.id)) return;

  logger.error(`Razorpay subscription ${sub.id} (institute ${institute._id}) reached its cycle limit and will not auto-renew — this should not happen under normal operation (MAX_TOTAL_COUNT is 30 years / NPCI eNACH tenure)`);

  institute.billingStatus = 'suspended';
  institute.accessState = 'suspended-non-payment';
  beginAccessLockout(institute);
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'billing.subscription-completed',
    entity: 'Institute',
    entityId: institute._id,
    after: { subscriptionId: sub.id },
  });

  await notifyInstituteAdmins(institute, 'billing.subscription-completed', {});
}

async function handleSubscriptionCancelled(payload: any): Promise<void> {
  const sub = payload.payload.subscription.entity;
  const institute = await findInstituteBySubscription(sub.id);
  if (!institute) return;

  if (isFormerRazorpaySubscription(institute, sub.id)) {
    await audit({
      action: 'billing.former-subscription-cancelled',
      entity: 'Institute',
      entityId: institute._id,
      after: { subscriptionId: sub.id },
    });
    return;
  }

  if (institute.continuationSubscriptionId === sub.id) {
    institute.continuationSubscriptionId = undefined;
    institute.continuationStartsAt = undefined;
    await institute.save();
    invalidateInstituteCache();
    return;
  }

  // MD18: the replacement sub of a pending tier change was cancelled before it ever charged —
  // an explicit undo, or an auto-abort (not authorized / over seat cap). Drop the pending
  // change; the institute stays on its current plan, access untouched.
  if (institute.pendingReplacement?.kind === 'plan-change' && institute.pendingReplacement.newSubscriptionId === sub.id) {
    const direction = institute.pendingReplacement.direction;
    institute.pendingReplacement = undefined;
    await institute.save();
    invalidateInstituteCache();
    await audit({
      action: 'billing.plan-change-aborted',
      entity: 'Institute',
      entityId: institute._id,
      after: { subscriptionId: sub.id, direction, via: 'replacement-cancelled' },
    });
    return;
  }

  // MD18: the sub being REPLACED by a pending tier change ended at cycle end (downgrade prep
  // cancel-scheduled it). This is the expected teardown — do NOT lock out or set
  // cancelAtCycleEnd. The swap happens when the replacement sub takes its first charge.
  if (institute.pendingReplacement?.kind === 'plan-change' && institute.razorpaySubscriptionId === sub.id) {
    await audit({
      action: 'billing.plan-change-old-sub-ended',
      entity: 'Institute',
      entityId: institute._id,
      after: { subscriptionId: sub.id, direction: institute.pendingReplacement.direction },
    });
    return;
  }

  // Unpaid onboarding checkout being thrown away (promo revoke, abandoned Razorpay object).
  // Do not treat the institute as a cancelled subscriber — they never had access.
  if (!institute.accessState) {
    if (institute.razorpaySubscriptionId === sub.id) {
      institute.razorpaySubscriptionId = undefined;
      await institute.save();
      invalidateInstituteCache();
    }
    return;
  }

  const remainingCycle = institute.nextBillingDate && institute.nextBillingDate.getTime() > Date.now();
  if (remainingCycle) {
    // e-mandate / authenticated subs cannot cancel_at_cycle_end — Razorpay ends now.
    // Keep portal access until nextBillingDate; the lazy gate + scheduled-cancel job flip later.
    institute.cancelAtCycleEnd = true;
    if (!institute.cancelReason) institute.cancelReason = 'user-requested';
    await institute.save();
    invalidateInstituteCache();
    await audit({
      action: 'billing.cancel-scheduled',
      entity: 'Institute',
      entityId: institute._id,
      after: { subscriptionId: sub.id, honorUntil: institute.nextBillingDate, reason: institute.cancelReason },
    });
    return;
  }

  // Cycle already elapsed (or no date to honor): this webhook is the write that withdraws access.
  institute.billingStatus = 'cancelled';
  institute.accessState = 'cancelled';
  beginAccessLockout(institute);
  const cancelReason = institute.cancelReason;
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'billing.subscription-cancelled',
    entity: 'Institute',
    entityId: institute._id,
    after: { subscriptionId: sub.id, wasScheduled: !!institute.cancelAtCycleEnd, reason: cancelReason },
  });

  const endedTemplate =
    cancelReason === 'dns-unverified' ? 'billing.access-revoked-dns'
    : cancelReason === 'payment-method-removed' ? 'billing.access-revoked-payment-method'
    : 'billing.subscription-cancelled';
  await notifyInstituteAdmins(institute, endedTemplate, {
    instituteName: institute.name,
    pocName: institute.pointOfContact?.name ?? '',
    retentionEndsAt: institute.dataRetentionEndsAt?.toISOString() ?? '',
    billingUrl: `${config.FRONTEND_URL}/billing`,
  });
}

const AUTHORIZED_SUBSCRIPTION_STATUSES = new Set(['authenticated', 'active', 'paused']);

function noteString(notes: unknown, key: string): string | undefined {
  if (!notes || typeof notes !== 'object' || Array.isArray(notes)) return undefined;
  const value = (notes as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

async function resolveSubscriptionIdFromPayment(payment: any): Promise<string | undefined> {
  const fromNotes = noteString(payment?.notes, 'subscriptionId')
    ?? noteString(payment?.notes, 'subscription_id');
  if (fromNotes) return fromNotes;

  const gateway = getRazorpayGateway();
  const invoiceId = typeof payment?.invoice_id === 'string' ? payment.invoice_id : undefined;
  if (invoiceId) {
    try {
      const invoice = await gateway.fetchInvoice(invoiceId);
      if (invoice.subscriptionId) return invoice.subscriptionId;
    } catch (error) {
      logger.warn('Razorpay payment.captured: invoice lookup failed', {
        invoiceId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const instituteId = noteString(payment?.notes, 'instituteId');
  if (instituteId) {
    const institute = await Institute.findById(instituteId).select('razorpaySubscriptionId');
    if (institute?.razorpaySubscriptionId) return institute.razorpaySubscriptionId;
  }

  if (typeof payment?.id === 'string') {
    try {
      const live = await gateway.fetchPayment(payment.id);
      if (live.invoiceId) {
        const invoice = await gateway.fetchInvoice(live.invoiceId);
        if (invoice.subscriptionId) return invoice.subscriptionId;
      }
    } catch (error) {
      logger.warn('Razorpay payment.captured: payment lookup failed', {
        paymentId: payment.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return undefined;
}

async function refundZeroDueHoldCharge(record: { total: number }, payment: any): Promise<void> {
  if (isRazorpayBillable(record.total)) return;
  const paymentId = typeof payment?.id === 'string' ? payment.id : undefined;
  const amount = typeof payment?.amount === 'number' ? payment.amount : 0;
  if (!paymentId || amount <= 0) return;
  try {
    await getRazorpayGateway().refundPayment(paymentId, amount);
    logger.info('Refunded Razorpay hold capture on a ₹0 checkout', { paymentId, amount });
  } catch (error) {
    logger.error('Failed to refund Razorpay hold capture on a ₹0 checkout', {
      paymentId,
      amount,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function deferUnlimitedPromoHold(institute: IInstitute): Promise<void> {
  if (!isUnlimitedPromoHold(institute) || !institute.razorpaySubscriptionId) return;
  const method = (institute.cardOnFile?.method ?? '').toLowerCase();
  // Razorpay rejects PATCH start_at on e-mandate: "subscriptions cannot be updated when
  // payment mode is emandate". Skipping avoids a 400 on every billing-status poll.
  if (method === 'emandate' || method === 'nach' || method === 'enach' || method === 'netbanking') {
    return;
  }
  const gateway = getRazorpayGateway();
  const targetStart = Math.floor(Date.now() / 1000) + UNLIMITED_PROMO_HOLD_SECONDS;
  let live: { status: string; chargeAt: number | null } | undefined;
  try {
    live = await gateway.fetchSubscription(institute.razorpaySubscriptionId);
    if (live.status === 'cancelled' || live.status === 'completed' || live.status === 'expired') return;
    if (live.status === 'paused') return;
  } catch {
    live = undefined;
  }

  const chargeSoon = !live?.chargeAt || live.chargeAt < targetStart - 24 * 60 * 60;
  if (chargeSoon) {
    try {
      await gateway.updateSubscriptionStartAt(institute.razorpaySubscriptionId, targetStart);
      // Leave nextBillingDate alone — pushing Razorpay's start_at out is not a cycle change.
      // The display date is computed from payment history by resolveNextBillingDate (billing
      // status), which also repairs any stale stored value.
      invalidateInstituteCache();
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/payment mode is emandate/i.test(message)) {
        logger.info('Skipping start_at delay — Razorpay cannot update e-mandate subscriptions', {
          instituteId: String(institute._id),
          subscriptionId: institute.razorpaySubscriptionId,
        });
        return;
      }
      logger.warn('Could not delay Razorpay start_at for an unlimited 100% promo hold', {
        instituteId: String(institute._id),
        subscriptionId: institute.razorpaySubscriptionId,
        error: message,
      });
    }
  }

  // Pause is only safe on `active`. Pausing `authenticated` cancels the subscription.
  if (live?.status === 'active') {
    try {
      await gateway.pauseSubscription(institute.razorpaySubscriptionId);
    } catch (error) {
      logger.warn('Failed to pause Razorpay subscription for a 100% recurring promo — next cycle may charge', {
        instituteId: String(institute._id),
        subscriptionId: institute.razorpaySubscriptionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/**
 * 100% first-cycle / unlimited-recurring checkouts have no amount due today.
 * Razorpay may still capture a ₹1 hold (their minimum plan) or send only
 * payment.captured — never subscription.charged. Idempotent: safe to call from
 * authenticated/activated, payment.captured, checkout reuse, and the confirm poll.
 */
export async function finalizeAuthorizedCheckout(subscriptionId: string, payment?: any): Promise<boolean> {
  const institute = await findInstituteBySubscription(subscriptionId);
  if (!institute) return false;

  let record = await PaymentRecord.findOne({ razorpaySubscriptionId: subscriptionId, status: 'pending' });
  if (!record) {
    record = await PaymentRecord.findOne({ razorpaySubscriptionId: subscriptionId, status: 'success' });
  }
  if (!record || isRazorpayBillable(record.total)) return false;

  const alreadyOpen = record.status === 'success' && !!institute.accessState;
  if (!alreadyOpen) {
    if (record.status !== 'success') {
      try {
        const invoice = await generateInvoiceForPayment(record);
        record.ourInvoiceNumber = invoice.invoiceNumber;
        record.ourInvoiceUrl = invoice.url;
        record.invoicePublicToken = invoice.publicToken;
      } catch (error) {
        logger.error('Zero-charge checkout: invoice generation failed — access is still granted', {
          paymentRecordId: String(record._id),
          error: error instanceof Error ? error.message : String(error),
        });
      }
      record.status = 'success';
      if (typeof payment?.id === 'string') record.razorpayPaymentId = payment.id;
      if (typeof payment?.order_id === 'string') record.razorpayOrderId = payment.order_id;
      await record.save();
      await recordSuccessfulPromoRedemption(record.promoCodeUsed);
    }

    if (!institute.accessState) {
      await provisionInstituteOnFirstPayment(institute);
      institute.billingStatus = 'active';
      institute.accessState = 'frozen-pending-dns';
      if (record.promoCodeUsed) {
        await lockSingleInstitutePromoOnPayment(record.promoCodeUsed, institute._id);
      }
    }
  }

  if (payment) {
    const paymentMethod = await resolvePaymentMethodSnapshot(payment);
    if (paymentMethod) institute.cardOnFile = paymentMethod;
    await refundZeroDueHoldCharge(record, payment);
  } else if (record.razorpayPaymentId && !isRazorpayBillable(record.total)) {
    try {
      const livePay = await getRazorpayGateway().fetchPayment(record.razorpayPaymentId);
      if (livePay) {
        const paymentMethod = await resolvePaymentMethodSnapshot(livePay.raw ?? livePay);
        if (paymentMethod) institute.cardOnFile = paymentMethod;
        if (livePay.amount > 0 && livePay.status === 'captured') {
          await refundZeroDueHoldCharge(record, { id: livePay.id, amount: livePay.amount, method: livePay.method, ...livePay.raw });
        }
      }
    } catch (error) {
      logger.warn('Could not fetch Razorpay payment to refund a ₹0 checkout hold', {
        paymentId: record.razorpayPaymentId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  // Zero-charge / 100%-off recurring: there is no payment to snapshot from — read the method
  // straight off the Autopay mandate so the billing portal shows what the customer authorized.
  if (!hasPaymentMethodSnapshot(institute.cardOnFile)) {
    const fromMandate = await resolvePaymentMethodFromSubscription(subscriptionId);
    if (fromMandate) institute.cardOnFile = fromMandate;
  }

  await deferUnlimitedPromoHold(institute);
  // A 100%-off recurring promo never fires `subscription.charged`, so nothing later stamps a
  // next-cycle date — seed the first rolling monthly cycle now. It's shown with a ₹0 amount;
  // a blank date would read as "cancelled".
  if (isUnlimitedPromoHold(institute) && !institute.nextBillingDate) {
    institute.nextBillingDate = new Date(Date.now() + BILLING_PERIOD_MS);
  }
  await institute.save();
  invalidateInstituteCache();

  if (!alreadyOpen) {
    await audit({
      action: 'billing.payment-captured',
      entity: 'PaymentRecord',
      entityId: record._id,
      after: { instituteId: String(institute._id), total: record.total, cycle: 1, zeroCharge: true },
    });

    await notifyInstituteAdmins(institute, 'billing.payment-succeeded', {
      amount: 'Rs. 0.00',
      invoiceNumber: record.ourInvoiceNumber ?? '',
      invoiceUrl: record.ourInvoiceNumber ? hostedInvoiceUrl(record.ourInvoiceNumber) : '',
      nextBillingDate: institute.nextBillingDate?.toISOString() ?? '',
    });
  }

  return true;
}

async function tryAuthorizeContinuation(subscriptionId: string, chargeAt?: number | null, payment?: any): Promise<boolean> {
  const institute = await findInstituteBySubscription(subscriptionId);
  if (!institute || institute.continuationSubscriptionId !== subscriptionId) return false;
  applyAuthorizedContinuation(institute, subscriptionId, chargeAt);
  if (payment) {
    const paymentMethod = await resolvePaymentMethodSnapshot(payment);
    if (paymentMethod) institute.cardOnFile = paymentMethod;
  }
  await institute.save();
  invalidateInstituteCache();
  await audit({
    action: 'billing.continuation-authorized',
    entity: 'Institute',
    entityId: institute._id,
    after: { subscriptionId, nextBillingDate: institute.nextBillingDate },
  });
  await notifyInstituteAdmins(institute, 'billing.subscription-continued', {
    nextBillingDate: institute.nextBillingDate?.toISOString() ?? '',
  });
  return true;
}

async function handleZeroChargeMandate(payload: any): Promise<void> {
  const sub = payload.payload.subscription.entity;
  const payment = payload.payload.payment?.entity;
  if (await tryAuthorizeContinuation(sub.id, sub.charge_at, payment)) return;
  // MD18: a cycle-end tier change's replacement mandate authorizing (₹0 today) — record the
  // authorization; the actual swap waits for the first real charge on that sub.
  if (await tryAuthorizePlanChange(sub.id)) return;
  const ok = await finalizeAuthorizedCheckout(sub.id, payment);
  if (!ok) return;
  const institute = await Institute.findOne({ razorpaySubscriptionId: sub.id });
  if (institute && (sub.charge_at || sub.start_at)) {
    applyNextBillingDateFromRazorpay(institute, sub);
    await institute.save();
    invalidateInstituteCache();
  }
}

/**
 * Live Razorpay often fires payment.captured / order.paid for the auth charge and
 * never subscription.charged (especially ₹0 / ₹1-hold checkouts). Ignore those and
 * onboarding stays stuck on "confirming".
 */
async function handlePaymentCaptured(payload: any): Promise<void> {
  const payment = payload.payload?.payment?.entity;
  if (!payment?.id) return;

  const subscriptionId = await resolveSubscriptionIdFromPayment(payment);
  if (!subscriptionId) {
    logger.warn(`Razorpay webhook: payment.captured ${payment.id} has no subscription id — ignoring`);
    return;
  }

  const institute = await findInstituteBySubscription(subscriptionId);
  if (!institute) return;

  if (await tryAuthorizeContinuation(subscriptionId, undefined, payment)) return;

  const pending = await PaymentRecord.findOne({ razorpaySubscriptionId: subscriptionId, status: 'pending' });
  if (pending && !isRazorpayBillable(pending.total)) {
    await finalizeAuthorizedCheckout(subscriptionId, payment);
    return;
  }

  // The pending record was already consumed by subscription.authenticated/activated (which
  // carries no payment entity), but this real captured payment — the eNACH auth/hold — still
  // carries the method detail that path never had. Backfill the portal snapshot if it's missing.
  if (!pending && !hasPaymentMethodSnapshot(institute.cardOnFile)) {
    const paymentMethod = await resolvePaymentMethodSnapshot(payment)
      ?? await resolvePaymentMethodFromSubscription(subscriptionId);
    if (paymentMethod) {
      institute.cardOnFile = paymentMethod;
      await institute.save();
      invalidateInstituteCache();
    }
    return;
  }

  if (pending && isRazorpayBillable(pending.total) && pending.total === payment.amount) {
    let live: { paidCount: number; chargeAt: number | null };
    try {
      live = await getRazorpayGateway().fetchSubscription(subscriptionId);
    } catch {
      live = { paidCount: 1, chargeAt: null };
    }
    await handleSubscriptionCharged({
      payload: {
        subscription: {
          entity: {
            id: subscriptionId,
            paid_count: live.paidCount || 1,
            charge_at: live.chargeAt,
          },
        },
        payment: { entity: payment },
      },
    });
  }
}

const HANDLERS: Record<string, (payload: any) => Promise<void>> = {
  'subscription.charged': handleSubscriptionCharged,
  'subscription.authenticated': handleZeroChargeMandate,
  'subscription.activated': handleZeroChargeMandate,
  'subscription.pending': handleSubscriptionPending,
  'subscription.halted': handleSubscriptionHalted,
  'subscription.completed': handleSubscriptionCompleted,
  'subscription.cancelled': handleSubscriptionCancelled,
  'payment.captured': handlePaymentCaptured,
};

export function isAuthorizedSubscriptionStatus(status: string | undefined): boolean {
  return !!status && AUTHORIZED_SUBSCRIPTION_STATUSES.has(status);
}

/**
 * Entry point called by the raw-body route (routes/billing.ts). `rawBody` must be the exact
 * byte stream Razorpay sent — signature verification fails silently-wrong on a re-serialized
 * JSON object, which is why this route is registered ahead of app.ts's global express.json().
 */
export async function processRazorpayWebhook(rawBody: Buffer, signature: string | undefined, eventId: string | undefined): Promise<void> {
  const gateway = getRazorpayGateway();
  if (!gateway.verifyWebhookSignature(rawBody, signature)) {
    throw new WebhookVerificationError('Invalid or missing Razorpay webhook signature');
  }
  if (!eventId) {
    throw new WebhookVerificationError('Missing X-Razorpay-Event-Id header');
  }

  const payload = JSON.parse(rawBody.toString('utf8'));
  const eventType: string = payload.event;

  // Dedupe via the unique index — a duplicate delivery hits E11000 and is a no-op, not an error.
  // The row is a *claim*, not a completion record: if the handler below throws, it's deleted
  // again before rethrowing, so a retry re-processes instead of finding a stale "already
  // processed" row for work that never actually happened (payment captured, invoice generated,
  // institute unlocked). Without this, a transient failure (an R2 blip, a Mongo hiccup) mid-handler
  // would permanently lose the event — Razorpay's retry would hit the dedupe and return 200.
  try {
    await RazorpayWebhookEvent.create({ eventId, eventType });
  } catch (err: any) {
    if (err?.code === 11000) {
      logger.info(`Razorpay webhook ${eventId} (${eventType}) already processed — skipping`);
      return;
    }
    throw err;
  }

  const handler = HANDLERS[eventType];
  if (!handler) {
    logger.info(`Razorpay webhook: unhandled event type "${eventType}" — acknowledged, no action taken`);
    return;
  }

  try {
    await handler(payload);
  } catch (err) {
    await RazorpayWebhookEvent.deleteOne({ eventId });
    throw err;
  }
}
