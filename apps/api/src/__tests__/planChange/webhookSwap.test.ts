/**
 * MD17–MD19 tier-change webhook state machine — the swap primitives landed in
 * commit 726c893 (`applyPlanChangeSwap`, `tryAuthorizePlanChange`, the two
 * `handleSubscriptionCancelled` branches, the `firstActivatedAt` re-freeze guard).
 * These tests exercise them directly, with no route involved — per the advisor's
 * "land the webhook fixtures before the routes" sequencing.
 *
 * Payload shapes are the same verbatim Razorpay fixtures as m4/webhookService.test.ts.
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { PaymentRecord } from '../../models/PaymentRecord';
import { RazorpayWebhookEvent } from '../../models/RazorpayWebhookEvent';
import { Notification } from '../../models/Notification';
import { User } from '../../models/User';
import { SystemConfig } from '../../models/SystemConfig';
import { invalidateInstituteCache, getEffectiveAccessState } from '../../services/instituteService';
import { processRazorpayWebhook } from '../../services/paymentGateway/webhookService';
import { STANDARD_TIER_MONTHLY_PRICE_PAISE, STANDARD_SEAT_CAP } from '../../services/paymentGateway/pricingService';
import { StorageService } from '../../services/storageService';

const mockCancelSubscription = jest.fn(async () => undefined);
const mockFetchSubscription = jest.fn();
const mockFetchToken = jest.fn();
const mockFetchInvoice = jest.fn(async (invoiceId: string) => ({ id: invoiceId, subscriptionId: null as string | null }));
const mockFetchPayment = jest.fn();
const mockRefundPayment = jest.fn(async () => undefined);
const mockPauseSubscription = jest.fn(async () => undefined);
const mockUpdateSubscriptionStartAt = jest.fn(async () => undefined);

jest.mock('../../services/paymentGateway/razorpayGateway', () => {
  const actual = jest.requireActual('../../services/paymentGateway/razorpayGateway') as typeof import('../../services/paymentGateway/razorpayGateway');
  return {
    ...actual,
    getRazorpayGateway: () => {
      const gateway = actual.getRazorpayGateway();
      return {
        ...gateway,
        verifyWebhookSignature: gateway.verifyWebhookSignature.bind(gateway),
        cancelSubscription: (...args: unknown[]) => mockCancelSubscription(...args),
        pauseSubscription: (...args: unknown[]) => mockPauseSubscription(...args),
        updateSubscriptionStartAt: (...args: unknown[]) => mockUpdateSubscriptionStartAt(...args),
        refundPayment: (...args: unknown[]) => mockRefundPayment(...args),
        fetchInvoice: (...args: unknown[]) => mockFetchInvoice(...args as [string]),
        fetchPayment: (...args: unknown[]) => mockFetchPayment(...args),
        fetchSubscription: (...args: unknown[]) => mockFetchSubscription(...args),
        fetchToken: (...args: unknown[]) => mockFetchToken(...args),
      };
    },
  };
});

const WEBHOOK_SECRET = 'dummy_webhook_secret';
function sign(body: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
}
function eventIdFor(name: string): string {
  return `evt_pc_${name}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

function chargedPayload(opts: { subscriptionId: string; paymentId: string; paidCount: number; amount: number; chargeAt: number }) {
  return {
    entity: 'event', account_id: 'acc_test', event: 'subscription.charged', contains: ['subscription', 'payment'],
    payload: {
      subscription: {
        entity: {
          id: opts.subscriptionId, entity: 'subscription', plan_id: 'plan_test', customer_id: 'cust_test',
          status: 'active', type: 2, current_start: 1570213800, current_end: 1572892200, ended_at: null,
          quantity: 1, notes: {}, charge_at: opts.chargeAt, start_at: 1570213800, end_at: 2102178600,
          auth_attempts: 0, total_count: 1200, paid_count: opts.paidCount, customer_notify: true,
          created_at: 1567689895, expire_by: null, short_url: null, has_scheduled_changes: false,
          change_scheduled_at: null, source: 'api', remaining_count: 1200 - opts.paidCount,
        },
      },
      payment: {
        entity: {
          id: opts.paymentId, entity: 'payment', amount: opts.amount, currency: 'INR', status: 'captured',
          order_id: 'order_test', invoice_id: 'inv_rzp_test', international: false, method: 'card',
          amount_refunded: 0, amount_transferred: 0, refund_status: null, captured: '1',
          description: 'Recurring Payment via Subscription', email: 'poc@example.com', contact: '+919876543210',
          customer_id: 'cust_test', notes: [], fee: 100, tax: 0, error_code: null, error_description: null,
          created_at: 1567690382,
        },
      },
    },
    created_at: 1567690383,
  };
}

function cancelledPayload(subscriptionId: string) {
  return {
    entity: 'event', account_id: 'acc_test', event: 'subscription.cancelled', contains: ['subscription'],
    payload: {
      subscription: {
        entity: {
          id: subscriptionId, entity: 'subscription', plan_id: 'plan_test', customer_id: 'cust_test',
          status: 'cancelled', type: 2, current_start: 1572892200, current_end: 1575484200,
          ended_at: 1575484200, quantity: 1, notes: {}, charge_at: null, start_at: 1570213800,
          end_at: 2102178600, auth_attempts: 0, total_count: 1200, paid_count: 3, customer_notify: true,
          created_at: 1567689895, expire_by: null, short_url: null, has_scheduled_changes: false,
          change_scheduled_at: null, source: 'api', remaining_count: 1197,
        },
      },
    },
    created_at: 1575484201,
  };
}

const INSTITUTION_MONTHLY = 80_00_000; // ₹80,000

describe('MD17–MD19 — tier-change webhook swap', () => {
  let instituteId: mongoose.Types.ObjectId;
  const domain = () => `pc-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => { await connectDatabase(); });
  afterAll(async () => { await mongoose.connection.close(); });

  beforeEach(async () => {
    (StorageService.uploadFile as jest.Mock).mockResolvedValue({ url: 'r2://invoices/test.pdf', path: 'invoices/test.pdf', size: 100 });
    mockCancelSubscription.mockResolvedValue(undefined);
    mockFetchInvoice.mockImplementation(async (invoiceId: string) => ({ id: invoiceId, subscriptionId: null }));
    mockFetchSubscription.mockReset();
    mockFetchPayment.mockReset();
  });

  afterEach(async () => {
    await PaymentRecord.deleteMany({ instituteId });
    await RazorpayWebhookEvent.deleteMany({});
    await Notification.deleteMany({});
    await User.deleteMany({ instituteId });
    await SystemConfig.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    jest.clearAllMocks();
  });

  async function makeInstitute(overrides: Record<string, unknown> = {}) {
    const inst = await Institute.create({
      name: 'Plan Change Test University',
      status: 'active',
      emailDomains: [domain()],
      timezone: 'Asia/Kolkata',
      plan: 'standard',
      seatLimit: STANDARD_SEAT_CAP,
      accessState: 'active',
      billingStatus: 'active',
      firstActivatedAt: new Date('2026-01-01'),
      billToUniversity: true,
      legalName: 'Test University Legal',
      gstin: '27AAAAA0000A1Z5',
      billingAddress: { line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
      pointOfContact: { name: 'Jane POC', email: 'poc@example.com', phone: '9876543210' },
      recurringCycleAmounts: { subtotal: STANDARD_TIER_MONTHLY_PRICE_PAISE, discountAmount: 0, cgst: 0, sgst: 0, igst: 7_20_000, total: 47_20_000 },
      ...overrides,
    });
    instituteId = inst._id;
    invalidateInstituteCache();
    return inst;
  }

  it('immediate upgrade: the replacement Institution sub\'s first charge swaps plan/seatLimit/price without re-freezing', async () => {
    const inst = await makeInstitute({
      razorpaySubscriptionId: 'sub_old_std',
      pendingReplacement: {
        kind: 'plan-change', direction: 'upgrade', targetPlan: 'institution', effectiveMode: 'immediate',
        targetPricePaise: INSTITUTION_MONTHLY, targetSeatLimit: 5000, targetRazorpayPlanId: 'plan_inst_new',
        newSubscriptionId: 'sub_new_inst', requestedAt: new Date(), approvedAt: new Date(), authorizedAt: new Date(),
      },
    });
    // Immediate upgrade pre-creates the cycle-1 PaymentRecord at checkout (mirrors onboarding).
    await PaymentRecord.create({
      instituteId: inst._id, subtotal: INSTITUTION_MONTHLY, discountAmount: 0,
      taxAmount: { cgst: 0, sgst: 0, igst: Math.round(INSTITUTION_MONTHLY * 0.18) },
      total: INSTITUTION_MONTHLY + Math.round(INSTITUTION_MONTHLY * 0.18),
      status: 'pending', razorpaySubscriptionId: 'sub_new_inst', timestamp: new Date(),
      billedTo: 'university',
      payer: { name: 'Jane POC', email: 'poc@example.com', mobile: '9876543210' },
      addressee: { legalName: 'Test University Legal', gstin: '27AAAAA0000A1Z5', line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });

    const total = INSTITUTION_MONTHLY + Math.round(INSTITUTION_MONTHLY * 0.18);
    const body = JSON.stringify(chargedPayload({ subscriptionId: 'sub_new_inst', paymentId: 'pay_up_1', paidCount: 1, amount: total, chargeAt: 1893456000 }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('immediate-upgrade'));

    const after = await Institute.findById(inst._id);
    expect(getEffectiveAccessState(after!)).toBe('active'); // NOT re-frozen
    expect(after!.plan).toBe('institution');
    expect(after!.seatLimit).toBe(5000);
    expect(after!.adminSetPrice).toBe(INSTITUTION_MONTHLY);
    expect(after!.razorpayPlanId).toBe('plan_inst_new');
    expect(after!.razorpaySubscriptionId).toBe('sub_new_inst');
    expect(after!.formerRazorpaySubscriptionIds).toContain('sub_old_std');
    expect(after!.pendingReplacement).toBeFalsy();
    expect(after!.recurringCycleAmounts?.subtotal).toBe(INSTITUTION_MONTHLY);
    expect(mockCancelSubscription).toHaveBeenCalledWith('sub_old_std', false);

    const paid = await PaymentRecord.findOne({ razorpaySubscriptionId: 'sub_new_inst' });
    expect(paid!.status).toBe('success');
    expect(paid!.ourInvoiceNumber).toBeTruthy();

    const changed = await Notification.findOne({ templateKey: 'billing.plan-changed' });
    expect(changed).toBeTruthy();
  });

  it('cycle-end downgrade: swap runs before the reconstructed invoice, so it is priced at Standard, not Institution', async () => {
    const inst = await makeInstitute({
      plan: 'institution', adminSetPrice: INSTITUTION_MONTHLY, seatLimit: 6000, razorpayPlanId: 'plan_inst_old',
      razorpaySubscriptionId: 'sub_old_inst',
      recurringCycleAmounts: { subtotal: INSTITUTION_MONTHLY, discountAmount: 0, cgst: 0, sgst: 0, igst: Math.round(INSTITUTION_MONTHLY * 0.18), total: INSTITUTION_MONTHLY + Math.round(INSTITUTION_MONTHLY * 0.18) },
      pendingReplacement: {
        kind: 'plan-change', direction: 'downgrade', targetPlan: 'standard', effectiveMode: 'cycle-end',
        targetSeatLimit: STANDARD_SEAT_CAP, targetRazorpayPlanId: 'plan_std_shared',
        newSubscriptionId: 'sub_new_std', requestedAt: new Date(), authorizedAt: new Date(),
      },
    });

    const stdTotal = STANDARD_TIER_MONTHLY_PRICE_PAISE + Math.round(STANDARD_TIER_MONTHLY_PRICE_PAISE * 0.18);
    const body = JSON.stringify(chargedPayload({ subscriptionId: 'sub_new_std', paymentId: 'pay_down_1', paidCount: 1, amount: stdTotal, chargeAt: 1893456000 }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('cycle-end-downgrade'));

    const after = await Institute.findById(inst._id);
    expect(after!.plan).toBe('standard');
    expect(after!.seatLimit).toBe(STANDARD_SEAT_CAP);
    expect(after!.razorpaySubscriptionId).toBe('sub_new_std');
    expect(after!.formerRazorpaySubscriptionIds).toContain('sub_old_inst');
    expect(after!.pendingReplacement).toBeFalsy();
    expect(after!.recurringCycleAmounts?.subtotal).toBe(STANDARD_TIER_MONTHLY_PRICE_PAISE);
    expect(mockCancelSubscription).toHaveBeenCalledWith('sub_old_inst', false);

    const rec = await PaymentRecord.findOne({ razorpaySubscriptionId: 'sub_new_std' });
    expect(rec!.subtotal).toBe(STANDARD_TIER_MONTHLY_PRICE_PAISE); // priced at Standard — proves swap ran first
    expect(getEffectiveAccessState(after!)).toBe('active');
  });

  it('downgrade over the 3,000 seat cap at swap time still completes, but notifies of the overage', async () => {
    const inst = await makeInstitute({
      plan: 'institution', adminSetPrice: INSTITUTION_MONTHLY, seatLimit: 6000, razorpaySubscriptionId: 'sub_old_inst2',
      recurringCycleAmounts: { subtotal: INSTITUTION_MONTHLY, discountAmount: 0, cgst: 0, sgst: 0, igst: Math.round(INSTITUTION_MONTHLY * 0.18), total: INSTITUTION_MONTHLY + Math.round(INSTITUTION_MONTHLY * 0.18) },
      pendingReplacement: {
        kind: 'plan-change', direction: 'downgrade', targetPlan: 'standard', effectiveMode: 'cycle-end',
        targetSeatLimit: STANDARD_SEAT_CAP, targetRazorpayPlanId: 'plan_std_shared',
        newSubscriptionId: 'sub_new_std2', requestedAt: new Date(), authorizedAt: new Date(),
      },
    });
    // 3,001 non-admin users → over the Standard cap. Raw insert: the seat check is a bare
    // countDocuments, and the User model's async domain validator would make 3k inserts crawl.
    await User.collection.insertMany(
      Array.from({ length: 3001 }, (_, i) => ({
        name: `U${i}`, email: `u${i}-${Date.now()}-${Math.random()}@x.example`,
        googleId: `g${i}-${Date.now()}-${Math.random()}`, role: 'student', instituteId: inst._id,
      })),
    );

    const stdTotal = STANDARD_TIER_MONTHLY_PRICE_PAISE + Math.round(STANDARD_TIER_MONTHLY_PRICE_PAISE * 0.18);
    const body = JSON.stringify(chargedPayload({ subscriptionId: 'sub_new_std2', paymentId: 'pay_down_2', paidCount: 1, amount: stdTotal, chargeAt: 1893456000 }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('downgrade-over-cap'));

    const after = await Institute.findById(inst._id);
    expect(after!.plan).toBe('standard');
    expect(after!.seatLimit).toBe(STANDARD_SEAT_CAP);
    const overage = await Notification.findOne({ templateKey: 'billing.plan-downgraded-over-seats' });
    expect(overage).toBeTruthy();
  });

  it('re-freeze guard: a paid_count=1 charge on a new sub for an already-verified institute (no pending change) stays active', async () => {
    const inst = await makeInstitute({ razorpaySubscriptionId: 'sub_reused' });
    await PaymentRecord.create({
      instituteId: inst._id, subtotal: STANDARD_TIER_MONTHLY_PRICE_PAISE, discountAmount: 0,
      taxAmount: { cgst: 0, sgst: 0, igst: 7_20_000 }, total: 47_20_000,
      status: 'pending', razorpaySubscriptionId: 'sub_reused', timestamp: new Date(),
      billedTo: 'university',
      payer: { name: 'Jane POC', email: 'poc@example.com', mobile: '9876543210' },
      addressee: { legalName: 'Test University Legal', gstin: '27AAAAA0000A1Z5', line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });

    const body = JSON.stringify(chargedPayload({ subscriptionId: 'sub_reused', paymentId: 'pay_rf_1', paidCount: 1, amount: 47_20_000, chargeAt: 1893456000 }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('re-freeze-guard'));

    const after = await Institute.findById(inst._id);
    expect(getEffectiveAccessState(after!)).toBe('active'); // NOT dropped to frozen-pending-dns
    const rec = await PaymentRecord.findOne({ razorpaySubscriptionId: 'sub_reused' });
    expect(rec!.status).toBe('success');
  });

  it('subscription.cancelled for the replacement sub (undo / abort) clears pendingReplacement and does not lock out', async () => {
    const inst = await makeInstitute({
      razorpaySubscriptionId: 'sub_old_std_u',
      pendingReplacement: {
        kind: 'plan-change', direction: 'upgrade', targetPlan: 'institution', effectiveMode: 'immediate',
        targetPricePaise: INSTITUTION_MONTHLY, targetSeatLimit: 5000, newSubscriptionId: 'sub_new_inst_u',
        requestedAt: new Date(), approvedAt: new Date(),
      },
    });
    const body = JSON.stringify(cancelledPayload('sub_new_inst_u'));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('undo'));

    const after = await Institute.findById(inst._id);
    expect(after!.pendingReplacement).toBeFalsy();
    expect(getEffectiveAccessState(after!)).toBe('active');
    expect(after!.plan).toBe('standard');
    expect(after!.cancelAtCycleEnd).toBeFalsy();
    const audit = await mongoose.connection.collection('auditlogs').findOne({ action: 'billing.plan-change-aborted' });
    expect(audit).toBeTruthy();
  });

  it('subscription.cancelled for the sub being replaced (downgrade-prep teardown) does not lock out or set cancelAtCycleEnd', async () => {
    const inst = await makeInstitute({
      plan: 'institution', adminSetPrice: INSTITUTION_MONTHLY, razorpaySubscriptionId: 'sub_old_inst_t',
      nextBillingDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      pendingReplacement: {
        kind: 'plan-change', direction: 'downgrade', targetPlan: 'standard', effectiveMode: 'cycle-end',
        targetSeatLimit: STANDARD_SEAT_CAP, newSubscriptionId: 'sub_new_std_t',
        requestedAt: new Date(), authorizedAt: new Date(), oldSubCancelScheduledAt: new Date(),
      },
    });
    const body = JSON.stringify(cancelledPayload('sub_old_inst_t'));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('teardown'));

    const after = await Institute.findById(inst._id);
    expect(getEffectiveAccessState(after!)).toBe('active');
    expect(after!.cancelAtCycleEnd).toBeFalsy();
    expect(after!.pendingReplacement).toBeTruthy(); // still pending — swap happens when the new sub charges
  });

  it('too-late-undo recovery: once pendingReplacement is cleared, the old sub cancelling falls through to the honor-period path', async () => {
    // Simulates a too-late undo: the route already cleared pendingReplacement and cancelled the
    // replacement sub; the old Institution sub is cancel-scheduled and now fires cancelled.
    const inst = await makeInstitute({
      plan: 'institution', adminSetPrice: INSTITUTION_MONTHLY, razorpaySubscriptionId: 'sub_old_inst_late',
      nextBillingDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      // pendingReplacement intentionally absent — cleared by the too-late undo
    });
    const body = JSON.stringify(cancelledPayload('sub_old_inst_late'));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('too-late'));

    const after = await Institute.findById(inst._id);
    expect(after!.cancelAtCycleEnd).toBe(true); // honor period → "Keep subscription" is available
    expect(getEffectiveAccessState(after!)).toBe('active');
  });
});
