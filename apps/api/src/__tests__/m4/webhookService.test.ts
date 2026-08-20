/**
 * M4 — Razorpay webhook state machine (docs/plan/MONETIZATION_PLAN.md).
 * Payload shapes below are copied verbatim (field names/nesting) from Razorpay's own webhook
 * payload documentation — see MONETIZATION_PLAN.md M4 "Resolved design" — not invented, per the
 * advisor's explicit "don't infer field names, get one real payload" guidance.
 *
 * Covers: capture-driven frozen-pending-dns unlock (not authorization-driven), cycle-1 vs
 * cycle-2+ PaymentRecord construction, overdue -> suspended-non-payment grace period (lazy
 * derivation), recovery back to active, subscription.completed's explicit arm, webhook
 * signature rejection, and event-id dedupe.
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { PaymentRecord } from '../../models/PaymentRecord';
import { PromoCode } from '../../models/PromoCode';
import { RazorpayWebhookEvent } from '../../models/RazorpayWebhookEvent';
import { User } from '../../models/User';
import { invalidateInstituteCache, getEffectiveAccessState } from '../../services/instituteService';
import { processRazorpayWebhook, resolvePaymentMethodSnapshot, snapshotPaymentMethod, WebhookVerificationError } from '../../services/paymentGateway/webhookService';
import { StorageService } from '../../services/storageService';

const mockCancelSubscription = jest.fn(async () => undefined);
const mockPauseSubscription = jest.fn(async () => undefined);
const mockUpdateSubscriptionStartAt = jest.fn(async () => undefined);
const mockRefundPayment = jest.fn(async () => undefined);
const mockFetchInvoice = jest.fn(async (invoiceId: string) => ({ id: invoiceId, subscriptionId: null as string | null }));
const mockFetchPayment = jest.fn();
const mockFetchSubscription = jest.fn();
const mockFetchToken = jest.fn();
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

const WEBHOOK_SECRET = 'dummy_webhook_secret'; // matches __tests__/setup.ts

function sign(body: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
}

function eventIdFor(name: string): string {
  return `evt_test_${name}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

function subscriptionChargedPayload(opts: {
  subscriptionId: string;
  paymentId: string;
  paidCount: number;
  amount: number;
  chargeAt: number;
  card?: { last4: string; network: string; type: string };
  paymentOverrides?: Record<string, unknown>;
}) {
  return {
    entity: 'event',
    account_id: 'acc_test',
    event: 'subscription.charged',
    contains: ['subscription', 'payment'],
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
          ...(opts.card ? { card_id: 'card_test', card: { id: 'card_test', name: 'Jane POC', last4: opts.card.last4, network: opts.card.network, type: opts.card.type, expiry_month: 2, expiry_year: 2030 } } : {}),
          ...(opts.paymentOverrides ?? {}),
        },
      },
    },
    created_at: 1567690383,
  };
}

function subscriptionCancelledPayload(subscriptionId: string) {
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

function subscriptionAuthenticatedPayload(subscriptionId: string) {
  return {
    entity: 'event', account_id: 'acc_test', event: 'subscription.authenticated', contains: ['subscription'],
    payload: {
      subscription: {
        entity: {
          id: subscriptionId, entity: 'subscription', plan_id: 'plan_test', customer_id: 'cust_test',
          status: 'authenticated', type: 2, current_start: null, current_end: null, ended_at: null,
          quantity: 1, notes: {}, charge_at: 1570213800, start_at: 1570213800, end_at: 2102178600,
          auth_attempts: 0, total_count: 1200, paid_count: 0, customer_notify: true,
          created_at: 1567689895, expire_by: null, short_url: null, has_scheduled_changes: false,
          change_scheduled_at: null, source: 'api', remaining_count: 1200,
        },
      },
    },
    created_at: 1567689900,
  };
}

function subscriptionPendingPayload(subscriptionId: string) {
  return {
    entity: 'event', account_id: 'acc_test', event: 'subscription.pending', contains: ['subscription'],
    payload: {
      subscription: {
        entity: {
          id: subscriptionId, entity: 'subscription', plan_id: 'plan_test', customer_id: 'cust_test',
          status: 'pending', type: 2, current_start: 1572892200, current_end: 1575484200, ended_at: null,
          quantity: 1, notes: {}, charge_at: 1575484200, start_at: 1570213800, end_at: 2102178600,
          auth_attempts: 1, total_count: 1200, paid_count: 1, customer_notify: true, created_at: 1567689895,
          expire_by: null, short_url: null, has_scheduled_changes: false, change_scheduled_at: null,
          source: 'api', remaining_count: 1199,
        },
      },
    },
    created_at: 1567691000,
  };
}

function subscriptionHaltedPayload(subscriptionId: string) {
  return {
    entity: 'event', account_id: 'acc_test', event: 'subscription.halted', contains: ['subscription'],
    payload: {
      subscription: {
        entity: {
          id: subscriptionId, entity: 'subscription', plan_id: 'plan_test', customer_id: 'cust_test',
          status: 'halted', type: 2, current_start: 1572892200, current_end: 1575484200, ended_at: null,
          quantity: 1, notes: {}, charge_at: 1575484200, start_at: 1570213800, end_at: 2102178600,
          auth_attempts: 4, total_count: 1200, paid_count: 1, customer_notify: true, created_at: 1567689895,
          expire_by: null, short_url: null, has_scheduled_changes: false, change_scheduled_at: null,
          source: 'api', remaining_count: 1199,
        },
      },
    },
    created_at: 1567691269,
  };
}

function subscriptionCompletedPayload(subscriptionId: string) {
  return {
    entity: 'event', account_id: 'acc_test', event: 'subscription.completed', contains: ['subscription', 'payment'],
    payload: {
      subscription: {
        entity: {
          id: subscriptionId, entity: 'subscription', plan_id: 'plan_test', customer_id: 'cust_test',
          status: 'completed', type: 2, current_start: 1599244200, current_end: 1601836200,
          ended_at: 1599244200, quantity: 1, notes: {}, charge_at: null, start_at: 1570213800,
          end_at: 1599244200, auth_attempts: 0, total_count: 1200, paid_count: 1200, customer_notify: true,
          created_at: 1567689895, expire_by: null, short_url: null, has_scheduled_changes: false,
          change_scheduled_at: null, source: 'api', remaining_count: 0,
        },
      },
      payment: {
        entity: {
          id: 'pay_last', entity: 'payment', amount: 4720000, currency: 'INR', status: 'captured',
          order_id: 'order_last', invoice_id: 'inv_last', international: false, method: 'card',
          amount_refunded: 0, amount_transferred: 0, refund_status: null, captured: '1',
          description: 'Recurring Payment via Subscription', email: 'poc@example.com', contact: '+919876543210',
          customer_id: 'cust_test', notes: [], fee: 100, tax: 0, error_code: null, error_description: null,
          created_at: 1567692144,
        },
      },
    },
    created_at: 1567692150,
  };
}

describe('M4 — webhookService (Razorpay state machine)', () => {
  let instituteId: mongoose.Types.ObjectId;
  const domain = () => `m4-webhook-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    // jest.config's resetMocks:true wipes mock implementations before every test, so this must
    // be re-applied here (a beforeAll-only setup would only survive the first test in the file).
    (StorageService.uploadFile as jest.Mock).mockResolvedValue({ url: 'r2://invoices/test.pdf', path: 'invoices/test.pdf', size: 100 });
    mockCancelSubscription.mockResolvedValue(undefined);
    mockPauseSubscription.mockResolvedValue(undefined);
    mockUpdateSubscriptionStartAt.mockResolvedValue(undefined);
    mockRefundPayment.mockResolvedValue(undefined);
    mockFetchInvoice.mockReset();
    mockFetchInvoice.mockImplementation(async (invoiceId: string) => ({ id: invoiceId, subscriptionId: null }));
    mockFetchPayment.mockReset();
    mockFetchSubscription.mockReset();
    const institute = await Institute.create({
      name: 'M4 Webhook Test University',
      status: 'active',
      emailDomains: [domain()],
      timezone: 'Asia/Kolkata',
      plan: 'standard',
      billToUniversity: true,
      legalName: 'Test University Legal',
      gstin: '27AAAAA0000A1Z5',
      billingAddress: { line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
      pointOfContact: { name: 'Jane POC', email: 'poc@example.com', phone: '9876543210' },
      recurringCycleAmounts: { subtotal: 40_00_000, cgst: 3_60_000, sgst: 3_60_000, igst: 0, total: 47_20_000 },
    });
    instituteId = institute._id;
    invalidateInstituteCache();
  });

  afterEach(async () => {
    await PaymentRecord.deleteMany({ instituteId });
    await RazorpayWebhookEvent.deleteMany({});
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    jest.clearAllMocks();
  });

  it('rejects a webhook with an invalid signature', async () => {
    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: 'sub_x', paymentId: 'pay_x', paidCount: 1, amount: 100, chargeAt: 1 }));
    await expect(
      processRazorpayWebhook(Buffer.from(body), 'not-a-real-signature', eventIdFor('bad-sig'))
    ).rejects.toThrow(WebhookVerificationError);
  });

  it('rejects a webhook with no X-Razorpay-Event-Id header', async () => {
    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: 'sub_x', paymentId: 'pay_x', paidCount: 1, amount: 100, chargeAt: 1 }));
    await expect(
      processRazorpayWebhook(Buffer.from(body), sign(body), undefined)
    ).rejects.toThrow(WebhookVerificationError);
  });

  it('cycle-1 charge (paid_count=1) unlocks frozen-pending-dns, matches a pending PaymentRecord, and generates an invoice', async () => {
    const subId = `sub_${instituteId}`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId });
    invalidateInstituteCache();

    const pending = await PaymentRecord.create({
      instituteId, subtotal: 40_00_000, discountAmount: 4_00_000, taxAmount: { cgst: 3_24_000, sgst: 3_24_000, igst: 0 },
      total: 42_48_000, status: 'pending', razorpaySubscriptionId: subId, timestamp: new Date(),
      billedTo: 'university',
      payer: { name: 'Jane POC', email: 'poc@example.com', mobile: '9876543210' },
      addressee: { legalName: 'Test University Legal', gstin: '27AAAAA0000A1Z5', line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: subId, paymentId: 'pay_cycle1', paidCount: 1, amount: 42_48_000, chargeAt: 1789299797 }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('cycle1'));

    const institute = await Institute.findById(instituteId);
    expect(getEffectiveAccessState(institute!)).toBe('frozen-pending-dns');
    expect(institute!.billingStatus).toBe('active');

    const record = await PaymentRecord.findById(pending._id);
    expect(record!.status).toBe('success');
    expect(record!.razorpayPaymentId).toBe('pay_cycle1');
    expect(record!.ourInvoiceNumber).toMatch(/^[A-Z0-9]{8}-\d{4}$/);
    expect(record!.invoicePublicToken).toBeTruthy();
    expect(record!.ourInvoiceUrl).toBe('r2://invoices/test.pdf');
  });

  it('recurring charge (paid_count>1) builds a fresh PaymentRecord from recurringCycleAmounts, not a discount', async () => {
    const subId = `sub_${instituteId}_recur`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active' });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: subId, paymentId: 'pay_cycle2', paidCount: 2, amount: 47_20_000, chargeAt: 2 }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('cycle2'));

    const records = await PaymentRecord.find({ instituteId, razorpaySubscriptionId: subId });
    expect(records).toHaveLength(1);
    expect(records[0].discountAmount).toBe(0);
    expect(records[0].total).toBe(47_20_000);
    expect(records[0].status).toBe('success');
  });

  it('recurring charge (paid_count>1) with an applied promo snapshots the discount onto the invoice', async () => {
    const subId = `sub_${instituteId}_promo_recur`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active',
      appliedPromoCode: 'RECUR10',
      recurringCycleAmounts: { subtotal: 40_00_000, discountAmount: 4_00_000, cgst: 3_24_000, sgst: 3_24_000, igst: 0, total: 42_48_000 },
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: subId, paymentId: 'pay_cycle2_promo', paidCount: 2, amount: 42_48_000, chargeAt: 2 }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('cycle2promo'));

    const records = await PaymentRecord.find({ instituteId, razorpaySubscriptionId: subId });
    expect(records).toHaveLength(1);
    expect(records[0].discountAmount).toBe(4_00_000);
    expect(records[0].promoCodeUsed).toBe('RECUR10');
    expect(records[0].total).toBe(42_48_000);
  });

  it('a failed charge (subscription.pending) starts the 2-day grace period without blocking access (overdue)', async () => {
    const subId = `sub_${instituteId}_fail`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active' });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionPendingPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('pending'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('overdue');
    expect(getEffectiveAccessState(institute!)).toBe('overdue'); // not yet expired
    expect(institute!.gracePeriodEndsAt).toBeDefined();
    expect(institute!.gracePeriodEndsAt!.getTime()).toBeGreaterThan(Date.now());
  });

  it('lazily re-derives suspended-non-payment once gracePeriodEndsAt has passed, without a job running', async () => {
    const institute = await Institute.findByIdAndUpdate(
      instituteId,
      { accessState: 'overdue', gracePeriodEndsAt: new Date(Date.now() - 1000) },
      { new: true }
    );
    expect(getEffectiveAccessState(institute!)).toBe('suspended-non-payment');
  });

  it('subscription.halted does not itself force suspension (the lazy grace-period derivation is the authority)', async () => {
    const subId = `sub_${instituteId}_halt`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId, accessState: 'overdue', gracePeriodEndsAt: new Date(Date.now() + 60_000),
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionHaltedPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('halted'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.billingStatus).toBe('failed');
    expect(institute!.accessState).toBe('overdue'); // still within grace — not force-suspended
    expect(institute!.cancelAtCycleEnd).toBeFalsy();
    expect(mockCancelSubscription).not.toHaveBeenCalled();
  });

  it('subscription.halted on an active institute keeps access and schedules cycle-end cancel', async () => {
    const subId = `sub_${instituteId}_halt_active`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active',
      nextBillingDate: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionHaltedPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('halt-active'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('active');
    expect(institute!.billingStatus).toBe('active');
    expect(institute!.cancelAtCycleEnd).toBe(true);
    expect(institute!.cancelReason).toBe('payment-method-removed');
    expect(mockCancelSubscription).toHaveBeenCalledWith(subId, true);
  });

  it('a recovered payment (was overdue) restores accessState to active', async () => {
    const subId = `sub_${instituteId}_recover`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId, accessState: 'overdue', gracePeriodEndsAt: new Date(Date.now() + 60_000), billingStatus: 'failed',
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: subId, paymentId: 'pay_recover', paidCount: 3, amount: 47_20_000, chargeAt: 3 }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('recover'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('active');
    expect(institute!.billingStatus).toBe('active');
    expect(institute!.gracePeriodEndsAt).toBeUndefined();
  });

  it('subscription.completed is handled explicitly, not silently ignored', async () => {
    const subId = `sub_${instituteId}_complete`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active' });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionCompletedPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('completed'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('suspended-non-payment');
    expect(institute!.billingStatus).toBe('suspended');
    expect(institute!.accessSuspendedAt).toBeDefined();
    expect(institute!.dataRetentionEndsAt).toBeDefined();
  });

  it('a handler failure releases the dedupe claim so a retry re-processes instead of being silently swallowed', async () => {
    const subId = `sub_${instituteId}_retry`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active' });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: subId, paymentId: 'pay_retry', paidCount: 7, amount: 47_20_000, chargeAt: 7 }));
    const id = eventIdFor('retry');

    // First delivery: invoice storage fails transiently — the whole handler must throw, not
    // silently swallow the payment.
    (StorageService.uploadFile as jest.Mock).mockRejectedValueOnce(new Error('R2 blip'));
    await expect(processRazorpayWebhook(Buffer.from(body), sign(body), id)).rejects.toThrow('R2 blip');

    let records = await PaymentRecord.find({ instituteId, razorpaySubscriptionId: subId });
    expect(records).toHaveLength(0); // nothing persisted from the failed attempt

    // Redelivery with the SAME event id must re-process, not be treated as "already handled".
    (StorageService.uploadFile as jest.Mock).mockResolvedValue({ url: 'r2://invoices/retry.pdf', path: 'invoices/retry.pdf', size: 100 });
    await processRazorpayWebhook(Buffer.from(body), sign(body), id);

    records = await PaymentRecord.find({ instituteId, razorpaySubscriptionId: subId });
    expect(records).toHaveLength(1);
    expect(records[0].status).toBe('success');
  });

  it('an institute-save failure after the PaymentRecord is already saved does not double-record on retry', async () => {
    const subId = `sub_${instituteId}_partial`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active' });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: subId, paymentId: 'pay_partial', paidCount: 3, amount: 47_20_000, chargeAt: 3 }));
    const id = eventIdFor('partial');

    // First delivery: PaymentRecord + invoice succeed, but the institute write fails after —
    // the dedupe claim gets released (handler threw) even though a PaymentRecord now exists.
    const saveSpy = jest.spyOn(Institute.prototype, 'save').mockImplementationOnce(() => {
      throw new Error('institute save blip');
    });
    try {
      await expect(processRazorpayWebhook(Buffer.from(body), sign(body), id)).rejects.toThrow('institute save blip');
    } finally {
      saveSpy.mockRestore();
    }

    let records = await PaymentRecord.find({ instituteId, razorpaySubscriptionId: subId });
    expect(records).toHaveLength(1);
    expect(records[0].status).toBe('success');
    const firstInvoiceNumber = records[0].ourInvoiceNumber;

    // Redelivery with the SAME event id must reuse that record (matched by razorpayPaymentId,
    // not the now-stale status:'pending' lookup) and only retry the institute-side update —
    // never mint a second PaymentRecord or a second invoice number.
    await processRazorpayWebhook(Buffer.from(body), sign(body), id);

    records = await PaymentRecord.find({ instituteId, razorpaySubscriptionId: subId });
    expect(records).toHaveLength(1);
    expect(records[0].status).toBe('success');
    expect(records[0].ourInvoiceNumber).toBe(firstInvoiceNumber);

    const institute = await Institute.findById(instituteId);
    expect(institute!.billingStatus).toBe('active');
  });

  it('an unrecognized event type is acknowledged without throwing', async () => {
    const body = JSON.stringify({ entity: 'event', event: 'payment.dispute.created', payload: {} });
    await expect(processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('unknown'))).resolves.not.toThrow();
  });

  it('M3.1: a charge carrying a card object snapshots it onto institute.cardOnFile', async () => {
    const subId = `sub_${instituteId}_card`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active' });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionChargedPayload({
      subscriptionId: subId, paymentId: 'pay_card', paidCount: 4, amount: 47_20_000, chargeAt: 4,
      card: { last4: '5558', network: 'MasterCard', type: 'credit' },
    }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('card'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.cardOnFile).toEqual({
      method: 'card',
      last4: '5558',
      network: 'MasterCard',
      type: 'credit',
      expiryMonth: 2,
      expiryYear: 2030,
    });
  });

  it('M3.1: an eNACH charge snapshots bank, authType, and masked account last4 onto institute.cardOnFile', async () => {
    const subId = `sub_${instituteId}_emandate`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active' });
    invalidateInstituteCache();
    mockFetchToken.mockResolvedValueOnce({
      id: 'token_hdfc',
      method: 'emandate',
      bank: 'HDFC',
      auth_type: 'netbanking',
      bank_details: {
        beneficiary_name: 'Jane POC',
        account_number: '1121431121541121',
        ifsc: 'HDFC0000001',
        account_type: 'savings',
      },
    });

    const body = JSON.stringify(subscriptionChargedPayload({
      subscriptionId: subId,
      paymentId: 'pay_emandate',
      paidCount: 2,
      amount: 47_20_000,
      chargeAt: 4,
      paymentOverrides: {
        method: 'emandate',
        bank: 'HDFC',
        token_id: 'token_hdfc',
        card_id: null,
        card: null,
      },
    }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('emandate'));

    const institute = await Institute.findById(instituteId);
    expect(mockFetchToken).toHaveBeenCalledWith('token_hdfc');
    expect(institute!.cardOnFile).toEqual({
      method: 'emandate',
      bank: 'HDFC',
      authType: 'netbanking',
      last4: '1121',
    });
  });

  it('snapshotPaymentMethod maps eNACH debit-card auth from payment.card', () => {
    expect(snapshotPaymentMethod({
      method: 'emandate',
      bank: 'HDFC',
      card: { last4: '0153', network: 'Visa', type: 'debit' },
    })).toEqual({
      method: 'emandate',
      bank: 'HDFC',
      authType: 'debitcard',
      last4: '0153',
      network: 'Visa',
      type: 'debit',
    });
  });

  it('resolvePaymentMethodSnapshot enriches sparse eNACH payloads from Razorpay token fetch', async () => {
    mockFetchToken.mockResolvedValueOnce({
      method: 'emandate',
      bank: 'HDFC',
      auth_type: 'aadhaar',
      bank_details: {
        account_number: '9911223344556677',
        ifsc: 'HDFC0000317',
      },
    });

    const snapshot = await resolvePaymentMethodSnapshot({
      method: 'emandate',
      token_id: 'token_aadhaar',
    });

    expect(snapshot).toEqual({
      method: 'emandate',
      bank: 'HDFC',
      authType: 'aadhaar',
      last4: '6677',
    });
  });

  it('M3.1: subscription.cancelled with no remaining cycle flips accessState to cancelled', async () => {
    const subId = `sub_${instituteId}_cancel`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active', cancelAtCycleEnd: true,
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionCancelledPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('cancelled'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('cancelled');
    expect(institute!.billingStatus).toBe('cancelled');
    expect(institute!.accessSuspendedAt).toBeDefined();
    expect(institute!.dataRetentionEndsAt).toBeDefined();
  });

  it('subscription.cancelled during a remaining cycle keeps access until nextBillingDate', async () => {
    const subId = `sub_${instituteId}_cancel_honor`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active', cancelAtCycleEnd: true,
      nextBillingDate: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionCancelledPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('cancelled-honor'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('active');
    expect(institute!.billingStatus).toBe('active');
    expect(institute!.cancelAtCycleEnd).toBe(true);
    expect(getEffectiveAccessState(institute!)).toBe('active');
  });

  it('subscription.cancelled after unpaid DNS withdraws access (frozen-pending-dns → cancelled)', async () => {
    const subId = `sub_${instituteId}_dns_end`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId, accessState: 'frozen-pending-dns', billingStatus: 'active',
      cancelAtCycleEnd: true, cancelReason: 'dns-unverified',
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionCancelledPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('dns-cancelled'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('cancelled');
    expect(institute!.billingStatus).toBe('cancelled');
  });

  it('a resume charge on a cancelled institute restores access and does not re-freeze DNS', async () => {
    const subId = `sub_${instituteId}_resume`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId,
      accessState: 'cancelled',
      billingStatus: 'cancelled',
      accessSuspendedAt: new Date(Date.now() - 86400000),
      dataRetentionEndsAt: new Date(Date.now() + 80 * 24 * 60 * 60 * 1000),
      requireDnsVerification: false,
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionChargedPayload({
      subscriptionId: subId, paymentId: 'pay_resume', paidCount: 1, amount: 47_20_000, chargeAt: 1789299797,
    }));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('resume-charge'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('active');
    expect(institute!.billingStatus).toBe('active');
    expect(institute!.accessSuspendedAt).toBeUndefined();
    expect(institute!.dataRetentionEndsAt).toBeUndefined();
    expect(getEffectiveAccessState(institute!)).toBe('active');
  });

  it('zero-charge pending checkout unlocks on subscription.authenticated, not on a ₹0 charge', async () => {
    const subId = `sub_${instituteId}_zero`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId });
    invalidateInstituteCache();

    await PaymentRecord.create({
      instituteId, subtotal: 40_00_000, discountAmount: 40_00_000, taxAmount: { cgst: 0, sgst: 0, igst: 0 },
      total: 0, status: 'pending', razorpaySubscriptionId: subId, timestamp: new Date(),
      billedTo: 'university',
      payer: { name: 'Jane POC', email: 'poc@example.com', mobile: '9876543210' },
      addressee: { legalName: 'Test University Legal', gstin: '27AAAAA0000A1Z5', line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });

    const body = JSON.stringify(subscriptionAuthenticatedPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('zero-auth'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('frozen-pending-dns');
    expect(institute!.billingStatus).toBe('active');
    const record = await PaymentRecord.findOne({ razorpaySubscriptionId: subId });
    expect(record!.status).toBe('success');
    expect(record!.total).toBe(0);
  });

  it('payment.captured unlocks a ₹0 checkout and refunds a ₹1 hold capture', async () => {
    const subId = `sub_${instituteId}_captured_zero`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId,
      appliedPromoCode: 'HUNDRED',
      promoEndsAfterPaidCount: undefined,
    });
    invalidateInstituteCache();

    await PaymentRecord.create({
      instituteId, subtotal: 40_00_000, discountAmount: 40_00_000, taxAmount: { cgst: 0, sgst: 0, igst: 0 },
      total: 0, status: 'pending', razorpaySubscriptionId: subId, timestamp: new Date(),
      billedTo: 'university',
      payer: { name: 'Jane POC', email: 'poc@example.com', mobile: '9876543210' },
      addressee: { legalName: 'Test University Legal', gstin: '27AAAAA0000A1Z5', line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });

    mockFetchInvoice.mockResolvedValue({ id: 'inv_hold', subscriptionId: subId });

    const payload = {
      entity: 'event', account_id: 'acc_test', event: 'payment.captured', contains: ['payment'],
      payload: {
        payment: {
          entity: {
            id: 'pay_hold_1', entity: 'payment', amount: 100, currency: 'INR', status: 'captured',
            order_id: 'order_hold', invoice_id: 'inv_hold', international: false, method: 'netbanking',
            amount_refunded: 0, bank: 'HDFC', fee: 236, tax: 36, captured: '1',
            email: 'poc@example.com', contact: '+919876543210', notes: [], created_at: 1567690382,
          },
        },
      },
    };
    const body = JSON.stringify(payload);
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('pay-captured-zero'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('frozen-pending-dns');
    expect(institute!.billingStatus).toBe('active');
    const record = await PaymentRecord.findOne({ razorpaySubscriptionId: subId });
    expect(record!.status).toBe('success');
    expect(record!.razorpayPaymentId).toBe('pay_hold_1');
    expect(institute!.cardOnFile?.method).toBe('netbanking');
    expect(institute!.cardOnFile?.bank).toBe('HDFC');
    expect(mockRefundPayment).toHaveBeenCalledWith('pay_hold_1', 100);
    expect(mockUpdateSubscriptionStartAt).not.toHaveBeenCalled();
  });

  it('subscription.authenticated is a no-op for a billable pending checkout (capture-driven)', async () => {
    const subId = `sub_${instituteId}_auth_paid`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId });
    invalidateInstituteCache();

    await PaymentRecord.create({
      instituteId, subtotal: 40_00_000, discountAmount: 0, taxAmount: { cgst: 0, sgst: 0, igst: 7_20_000 },
      total: 47_20_000, status: 'pending', razorpaySubscriptionId: subId, timestamp: new Date(),
      billedTo: 'university',
      payer: { name: 'Jane POC', email: 'poc@example.com', mobile: '9876543210' },
      addressee: { legalName: 'Test University Legal', gstin: '27AAAAA0000A1Z5', line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });

    const body = JSON.stringify(subscriptionAuthenticatedPayload(subId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('auth-paid'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBeUndefined();
    const record = await PaymentRecord.findOne({ razorpaySubscriptionId: subId });
    expect(record!.status).toBe('pending');
  });

  it('dedupes a redelivered event by X-Razorpay-Event-Id — second delivery is a no-op', async () => {
    const subId = `sub_${instituteId}_dedupe`;
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: subId, accessState: 'active', billingStatus: 'active' });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: subId, paymentId: 'pay_dedupe', paidCount: 5, amount: 47_20_000, chargeAt: 5 }));
    const id = eventIdFor('dedupe');
    await processRazorpayWebhook(Buffer.from(body), sign(body), id);
    await processRazorpayWebhook(Buffer.from(body), sign(body), id); // redelivery, same event id

    const records = await PaymentRecord.find({ instituteId, razorpaySubscriptionId: subId });
    expect(records).toHaveLength(1); // not created twice
  });

  it('increments promo usedCount on first successful capture only, not on redelivery or later cycles', async () => {
    const admin = await User.create({
      email: `m4-webhook-promo-${Date.now()}@srmap.edu.in`, name: 'Admin', role: 'admin', googleId: `g-wh-${Date.now()}`,
    });
    const promo = await PromoCode.create({
      code: `WHSAVE-${Date.now()}`, discountType: 'percent', discountValue: 10, active: true, createdBy: admin._id,
    });

    const subId = `sub_${instituteId}_promo_count`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: subId,
      appliedPromoCode: promo.code,
      recurringCycleAmounts: {
        subtotal: 40_00_000, discountAmount: 4_00_000, cgst: 3_24_000, sgst: 3_24_000, igst: 0, total: 42_48_000,
      },
    });
    invalidateInstituteCache();

    await PaymentRecord.create({
      instituteId, subtotal: 40_00_000, discountAmount: 4_00_000, promoCodeUsed: promo.code,
      taxAmount: { cgst: 3_24_000, sgst: 3_24_000, igst: 0 },
      total: 42_48_000, status: 'pending', razorpaySubscriptionId: subId, timestamp: new Date(),
      billedTo: 'university',
      payer: { name: 'Jane POC', email: 'poc@example.com', mobile: '9876543210' },
      addressee: { legalName: 'Test University Legal', gstin: '27AAAAA0000A1Z5', line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });

    const cycle1 = JSON.stringify(subscriptionChargedPayload({
      subscriptionId: subId, paymentId: 'pay_promo_c1', paidCount: 1, amount: 42_48_000, chargeAt: 1789299797,
    }));
    await processRazorpayWebhook(Buffer.from(cycle1), sign(cycle1), eventIdFor('promo-c1'));
    expect((await PromoCode.findById(promo._id))!.usedCount).toBe(1);

    await processRazorpayWebhook(Buffer.from(cycle1), sign(cycle1), eventIdFor('promo-c1-retry'));
    expect((await PromoCode.findById(promo._id))!.usedCount).toBe(1);

    const cycle2 = JSON.stringify(subscriptionChargedPayload({
      subscriptionId: subId, paymentId: 'pay_promo_c2', paidCount: 2, amount: 42_48_000, chargeAt: 1791978197,
    }));
    await processRazorpayWebhook(Buffer.from(cycle2), sign(cycle2), eventIdFor('promo-c2'));
    expect((await PromoCode.findById(promo._id))!.usedCount).toBe(1);

    await PromoCode.deleteMany({ _id: promo._id });
    await User.deleteMany({ _id: admin._id });
  });

  it('subscription.authenticated on a continuation sub switches Institute and clears cancelAtCycleEnd', async () => {
    const oldId = `sub_${instituteId}_old`;
    const newId = `sub_${instituteId}_cont`;
    const chargeAt = Math.floor(Date.now() / 1000) + 86400;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: oldId,
      accessState: 'active',
      billingStatus: 'active',
      cancelAtCycleEnd: true,
      continuationSubscriptionId: newId,
      continuationStartsAt: new Date(chargeAt * 1000),
      nextBillingDate: new Date(Date.now() + 86400000),
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionAuthenticatedPayload(newId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('cont-auth'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.razorpaySubscriptionId).toBe(newId);
    expect(institute!.continuationSubscriptionId).toBeFalsy();
    expect(institute!.cancelAtCycleEnd).toBeFalsy();
    expect(institute!.formerRazorpaySubscriptionIds).toContain(oldId);
    expect(institute!.accessState).toBe('active');
  });

  it('subscription.cancelled on a former id does not lock or re-set cancel flags', async () => {
    const oldId = `sub_${instituteId}_former`;
    const liveId = `sub_${instituteId}_live`;
    await Institute.updateOne({ _id: instituteId }, {
      razorpaySubscriptionId: liveId,
      formerRazorpaySubscriptionIds: [oldId],
      accessState: 'active',
      billingStatus: 'active',
      cancelAtCycleEnd: false,
    });
    invalidateInstituteCache();

    const body = JSON.stringify(subscriptionCancelledPayload(oldId));
    await processRazorpayWebhook(Buffer.from(body), sign(body), eventIdFor('former-cancel'));

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('active');
    expect(institute!.billingStatus).toBe('active');
    expect(institute!.cancelAtCycleEnd).toBeFalsy();
  });
});
