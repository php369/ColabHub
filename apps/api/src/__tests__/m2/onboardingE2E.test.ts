/**
 * M2 — self-serve/admin-mediated onboarding, payment, and DNS-unlock flow
 * (docs/plan/MONETIZATION_PLAN.md). This is the phase's own verification
 * criteria made concrete: two full end-to-end runs (Standard self-serve pay,
 * Institution admin-mediated price-then-pay), both terminating in the
 * identical frozen-pending-dns -> active transition.
 *
 * Mocks the two real network boundaries: razorpayGateway.ts (Razorpay's API)
 * and Node's `dns` module (TXT lookups) — same pattern as m4/checkoutService.test.ts
 * and g14/dnsVerification.test.ts respectively. Everything else (Institute
 * row creation, checkout, webhook capture, provisioning, DNS unlock) runs for
 * real against the in-memory MongoDB.
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { Institute } from '../../models/Institute';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { Notification } from '../../models/Notification';
import { PaymentRecord } from '../../models/PaymentRecord';
import { RazorpayWebhookEvent } from '../../models/RazorpayWebhookEvent';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { StorageService } from '../../services/storageService';
import { processRazorpayWebhook } from '../../services/paymentGateway/webhookService';
import { verifyInstitutePocContactInTests } from '../helpers/pocOtpTestHelpers';

const mockResolveTxt = jest.fn();
jest.mock('dns', () => ({
  promises: { Resolver: jest.fn() },
}));
// eslint-disable-next-line import/first
import dns from 'dns';

jest.mock('../../services/paymentGateway/razorpayGateway', () => ({
  // Spread the real module (isRazorpayBillable, RAZORPAY_MIN_AMOUNT_PAISE,
  // UNLIMITED_PROMO_HOLD_SECONDS, ...) — checkoutService.ts imports those directly, not through
  // getRazorpayGateway(), so a wholesale-replaced mock silently loses them (m4/checkoutService.test.ts's
  // mock is the reference pattern this now matches).
  ...jest.requireActual('../../services/paymentGateway/razorpayGateway'),
  getRazorpayGateway: () => ({
    mode: 'razorpay',
    createPlan: jest.fn(async () => ({ id: `plan_mock_${Math.random().toString(36).slice(2)}` })),
    createSubscription: jest.fn(async (params: any) => ({
      id: `sub_mock_${Math.random().toString(36).slice(2)}`,
      status: 'created',
      shortUrl: null,
      chargeAt: params.startAt,
      startAt: params.startAt,
      paidCount: 0,
      remainingCount: params.totalCount,
    })),
    fetchSubscription: jest.fn(),
    cancelSubscription: jest.fn(),
    // Mocking the gateway wholesale (for createPlan/createSubscription above) means
    // processRazorpayWebhook's own signature check needs a stub too — always-true here since
    // this suite constructs the webhook body itself and isn't testing signature rejection
    // (m4/webhookService.test.ts already covers that against the real gateway).
    verifyWebhookSignature: jest.fn(() => true),
  }),
}));

const WEBHOOK_SECRET = 'dummy_webhook_secret'; // matches __tests__/setup.ts
function signBody(body: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
}
function eventIdFor(name: string): string {
  return `evt_m2_${name}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}
function subscriptionChargedPayload(opts: { subscriptionId: string; paymentId: string; amount: number }) {
  return {
    entity: 'event', account_id: 'acc_test', event: 'subscription.charged', contains: ['subscription', 'payment'],
    payload: {
      subscription: {
        entity: {
          id: opts.subscriptionId, entity: 'subscription', plan_id: 'plan_test', customer_id: 'cust_test',
          status: 'active', type: 2, current_start: 1570213800, current_end: 1572892200, ended_at: null,
          quantity: 1, notes: {}, charge_at: 1789299797, start_at: 1570213800, end_at: 2102178600,
          auth_attempts: 0, total_count: 1200, paid_count: 1, customer_notify: true,
          created_at: 1567689895, expire_by: null, short_url: null, has_scheduled_changes: false,
          change_scheduled_at: null, source: 'api', remaining_count: 1199,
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

describe('M2 — onboarding/payment/DNS-unlock end-to-end', () => {
  const app = createApp();
  const domain = (label: string) => `m2-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
  const cleanupIds: mongoose.Types.ObjectId[] = [];
  const cleanupEmails: string[] = [];

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(() => {
    (StorageService.uploadFile as jest.Mock).mockResolvedValue({ url: 'r2://invoices/test.pdf', path: 'invoices/test.pdf', size: 100 });
    mockResolveTxt.mockReset();
    (dns.promises.Resolver as jest.Mock).mockImplementation(() => ({ resolveTxt: mockResolveTxt }));
  });

  afterEach(async () => {
    if (cleanupIds.length) {
      await Promise.all([
        Institute.deleteMany({ _id: { $in: cleanupIds } }),
        SystemConfig.deleteMany({ instituteId: { $in: cleanupIds } }),
        PaymentRecord.deleteMany({ instituteId: { $in: cleanupIds } }),
        User.deleteMany({ instituteId: { $in: cleanupIds } }),
      ]);
      cleanupIds.length = 0;
    }
    if (cleanupEmails.length) {
      await Notification.deleteMany({ email: { $in: cleanupEmails } });
      cleanupEmails.length = 0;
    }
    await RazorpayWebhookEvent.deleteMany({});
    invalidateInstituteCache();
  });

  async function assertProvisionedAndUnlock(instituteId: mongoose.Types.ObjectId, token: string, pocEmail: string) {
    // Cycle-1 capture must have provisioned SystemConfig + the institute-admin User, and flipped
    // status active / accessState frozen-pending-dns — before any DNS check happens.
    const afterPayment = await Institute.findById(instituteId).lean();
    expect(afterPayment!.status).toBe('active');
    expect(afterPayment!.accessState).toBe('frozen-pending-dns');
    expect(afterPayment!.billingStatus).toBe('active');

    const systemConfig = await SystemConfig.findOne({ instituteId }).lean();
    expect(systemConfig).not.toBeNull();

    const instituteAdmin = await User.findOne({ email: pocEmail }).lean();
    expect(instituteAdmin).not.toBeNull();
    expect(instituteAdmin!.role).toBe('institute-admin');
    expect(instituteAdmin!.instituteId?.toString()).toBe(instituteId.toString());

    // MD11: payment-receipt notification fires at capture time — before DNS is ever touched.
    // channelPolicy.ts's BILLING_BOTH_DEFAULT: the receipt lands in-app AND by email (the email
    // carries the itemized invoice), both unlocked — this asserts the in-app record specifically.
    const paymentReceipt = await Notification.findOne({ userId: instituteAdmin!._id, channel: 'in-app', templateKey: 'billing.payment-succeeded' }).lean();
    expect(paymentReceipt).not.toBeNull();
    const welcomeBeforeDns = await Notification.findOne({ email: pocEmail, templateKey: 'enrollment.welcome' }).lean();
    expect(welcomeBeforeDns).toBeNull();

    // DNS not yet verified -> still frozen.
    mockResolveTxt.mockResolvedValue([['wrong-value']]);
    const notYetRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/verify-dns`);
    expect(notYetRes.body.data.complete).toBe(false);
    expect((await Institute.findById(instituteId).lean())!.accessState).toBe('frozen-pending-dns');

    // Now the TXT record matches -> unlocks to active, MD3's distinct "welcome" email fires.
    mockResolveTxt.mockResolvedValue([[afterPayment!.dnsVerificationToken!]]);
    const verifyRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/verify-dns`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.complete).toBe(true);
    expect(verifyRes.body.data.accessState).toBe('active');

    const afterDns = await Institute.findById(instituteId).lean();
    expect(afterDns!.accessState).toBe('active');

    const welcome = await Notification.findOne({ email: pocEmail, templateKey: 'enrollment.welcome' }).lean();
    expect(welcome).not.toBeNull();
    expect(paymentReceipt!.createdAt.getTime()).toBeLessThanOrEqual(welcome!.createdAt.getTime());
  }

  it('Standard tier: self-serve start -> submit (no ranges) -> pay -> frozen-pending-dns -> DNS verify -> active', async () => {
    const d = domain('standard');
    const pocEmail = `poc-${Date.now()}@${d}`;
    cleanupEmails.push(pocEmail);

    const startRes = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'standard' });
    expect(startRes.status).toBe(201);
    const token = startRes.body.data.token as string;

    const getRes = await request(app).get(`/api/v1/institutes/onboarding/${token}`);
    expect(getRes.body.data.requestedTier).toBe('standard');
    expect(getRes.body.data.requireDnsVerification).toBe(true);

    await verifyInstitutePocContactInTests(app, token, pocEmail, '9876500001');
    const submitRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send({
      name: 'M2 Standard University',
      shortName: 'M2STD',
      website: `https://${d}`,
      emailDomains: [d],
      // M2/MD3: Standard tier drops the expected-range fields entirely — omitted here on purpose.
      pointOfContact: { name: 'Standard POC', email: pocEmail, phone: '9876500001' },
      studentIdFormat: { mask: 'STD###', example: 'STD123' },
      facultyIdFormat: { mask: 'FAC###', example: 'FAC123' },
      timezone: 'Asia/Kolkata',
      mobileCountryCode: '+91',
      billToUniversity: false,
      payerAddress: { line1: '1 Test Street', city: 'Amaravati', state: 'Andhra Pradesh', pin: '522001' },
    });
    expect(submitRes.status).toBe(200);

    const institute = await Institute.findOne({ enrollmentToken: token });
    expect(institute).not.toBeNull();
    cleanupIds.push(institute!._id);
    expect(institute!.seatLimit).toBe(3000);

    const checkoutRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/checkout`).send({});
    expect(checkoutRes.status).toBe(201);
    const { razorpaySubscriptionId, cycleOneAmountPaise } = checkoutRes.body.data;

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: razorpaySubscriptionId, paymentId: `pay_std_${Date.now()}`, amount: cycleOneAmountPaise }));
    await processRazorpayWebhook(Buffer.from(body), signBody(body), eventIdFor('standard-cycle1'));

    await assertProvisionedAndUnlock(institute!._id, token, pocEmail);
  }, 30000);

  it('Institution tier: self-serve start -> submit (with seats required) -> admin prices it -> pay via same link -> frozen-pending-dns -> DNS verify -> active', async () => {
    const d = domain('institution');
    const pocEmail = `poc-${Date.now()}@${d}`;
    cleanupEmails.push(pocEmail);

    const admin = await User.create({
      name: 'M2 E2E Admin', email: `m2-admin-${Date.now()}@srmap.edu.in`,
      googleId: `g-m2-admin-${Date.now()}`, role: 'admin',
    });
    const adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });

    const startRes = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'institution' });
    const token = startRes.body.data.token as string;

    await verifyInstitutePocContactInTests(app, token, pocEmail, '9876500002');
    const submitRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send({
      name: 'M2 Institution University',
      shortName: 'M2INST',
      website: `https://${d}`,
      emailDomains: [d],
      seatLimit: 5000,
      pointOfContact: { name: 'Institution POC', email: pocEmail, phone: '9876500002' },
      studentIdFormat: { mask: 'INS###', example: 'INS123' },
      facultyIdFormat: { mask: 'FAC###', example: 'FAC123' },
      timezone: 'Asia/Kolkata',
      mobileCountryCode: '+91',
      billToUniversity: true,
      legalName: 'M2 Institution University Legal Name',
      gstin: '27AAAAA0000A1Z5',
      billingAddress: { line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });
    expect(submitRes.status).toBe(200);

    const institute = await Institute.findOne({ enrollmentToken: token });
    expect(institute).not.toBeNull();
    cleanupIds.push(institute!._id);
    expect(institute!.seatLimit).toBe(5000);

    // Not priced yet -> checkout refuses.
    const tooEarlyRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/checkout`).send({});
    expect(tooEarlyRes.status).toBe(400);
    expect(tooEarlyRes.body.error.code).toBe('PRICE_NOT_SET');

    const priceRes = await request(app)
      .post(`/api/v1/institutes/admin/${institute!._id}/set-price-and-approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ adminSetPriceRupees: 150000 });
    expect(priceRes.status).toBe(200);
    expect(priceRes.body.data.institute.adminSetPrice).toBe(150000 * 100);

    const getRes = await request(app).get(`/api/v1/institutes/onboarding/${token}`);
    expect(getRes.body.data.adminSetPriceRupees).toBe(150000);

    const checkoutRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/checkout`).send({});
    expect(checkoutRes.status).toBe(201);
    const { razorpaySubscriptionId, cycleOneAmountPaise } = checkoutRes.body.data;

    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: razorpaySubscriptionId, paymentId: `pay_inst_${Date.now()}`, amount: cycleOneAmountPaise }));
    await processRazorpayWebhook(Buffer.from(body), signBody(body), eventIdFor('institution-cycle1'));

    await assertProvisionedAndUnlock(institute!._id, token, pocEmail);

    await User.deleteOne({ _id: admin._id });
  }, 30000);

  it('a frozen institute-admin reaches the DNS routes, billing, and their own profile (MD15) — every other authenticated route 403s until DNS unlocks it', async () => {
    const d = domain('frozen-gate');
    const institute = await Institute.create({
      name: 'M2 Frozen Gate Test', status: 'active',
      emailDomains: [d], timezone: 'Asia/Kolkata',
      plan: 'standard', accessState: 'frozen-pending-dns',
      requireDnsVerification: true, dnsVerificationToken: 'tok-frozen-gate',
      pointOfContact: { name: 'Frozen POC', email: `poc-${Date.now()}@${d}`, phone: '9876500003' },
    });
    cleanupIds.push(institute._id);
    // User.email has a SystemConfig-driven domain allowlist validator (isEmailAllowed) — this
    // test's institute-admin User needs one to save at all, same as m1/instituteAdminAccess.test.ts.
    await SystemConfig.create({ instituteId: institute._id, instituteName: institute.name, allowedEmailDomains: [d] });

    const instituteAdmin = await User.create({
      name: 'Frozen Institute Admin', email: `ia-${Date.now()}@${d}`,
      googleId: `g-ia-${Date.now()}`, role: 'institute-admin', instituteId: institute._id,
    });
    const iaToken = generateAccessToken({ userId: instituteAdmin._id.toString(), email: instituteAdmin.email, name: instituteAdmin.name, role: 'institute-admin' as any });

    // MD15: while frozen, an institute-admin keeps the DNS routes, the billing routes, and
    // their own profile (/users/me). Everything else still 403s (middleware/auth.ts).
    const blockedRes = await request(app).get('/api/v1/terms/').set('Authorization', `Bearer ${iaToken}`);
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.error.code).toBe('INSTITUTE_FROZEN_PENDING_DNS');

    const billingRes = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${iaToken}`);
    expect(billingRes.status).toBe(200);

    const profileRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${iaToken}`)
      .send({ cabinLocation: 'Frozen-shell profile edit' });
    expect(profileRes.status).toBe(200);

    const rosterRes = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${iaToken}`);
    expect(rosterRes.status).toBe(403); // the exemption is exact-path /users/me, not a /users prefix

    const statusRes = await request(app).get('/api/v1/institutes/me/dns-status').set('Authorization', `Bearer ${iaToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.accessState).toBe('frozen-pending-dns');
    expect(statusRes.body.data.complete).toBe(false);

    // Still frozen — TXT record doesn't match yet.
    mockResolveTxt.mockResolvedValue([['wrong-value']]);
    const notYetRes = await request(app).post('/api/v1/institutes/me/verify-dns').set('Authorization', `Bearer ${iaToken}`);
    expect(notYetRes.status).toBe(200);
    expect(notYetRes.body.data.complete).toBe(false);
    expect(notYetRes.body.data.accessState).toBe('frozen-pending-dns');
    expect((await request(app).get('/api/v1/terms/').set('Authorization', `Bearer ${iaToken}`)).status).toBe(403);

    // Now it matches — unlocks, and the exemption itself becomes moot since every route opens up.
    mockResolveTxt.mockResolvedValue([['tok-frozen-gate']]);
    const verifyRes = await request(app).post('/api/v1/institutes/me/verify-dns').set('Authorization', `Bearer ${iaToken}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.complete).toBe(true);
    expect(verifyRes.body.data.accessState).toBe('active');

    const unlockedRes = await request(app).get('/api/v1/terms/').set('Authorization', `Bearer ${iaToken}`);
    expect(unlockedRes.status).not.toBe(403);

    await User.deleteOne({ _id: instituteAdmin._id });
  }, 30000);

  it('provisioning survives an institute.save() failure mid-first-payment — exactly one SystemConfig/User/PaymentRecord survive redelivery', async () => {
    const d = domain('provision-retry');
    const pocEmail = `poc-${Date.now()}@${d}`;
    cleanupEmails.push(pocEmail);

    const startRes = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'standard' });
    const token = startRes.body.data.token as string;
    await verifyInstitutePocContactInTests(app, token, pocEmail, '9876500004');
    await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send({
      name: 'M2 Provision Retry University', shortName: 'M2PRR', website: `https://${d}`, emailDomains: [d],
      pointOfContact: { name: 'Retry POC', email: pocEmail, phone: '9876500004' },
      studentIdFormat: { mask: 'RTY###', example: 'RTY123' },
      facultyIdFormat: { mask: 'FAC###', example: 'FAC123' },
      timezone: 'Asia/Kolkata', mobileCountryCode: '+91',
      billToUniversity: false,
      payerAddress: { line1: '1 Test Street', city: 'Amaravati', state: 'Andhra Pradesh', pin: '522001' },
    });
    const institute = await Institute.findOne({ enrollmentToken: token });
    cleanupIds.push(institute!._id);

    const checkoutRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/checkout`).send({});
    const { razorpaySubscriptionId, cycleOneAmountPaise } = checkoutRes.body.data;
    const body = JSON.stringify(subscriptionChargedPayload({ subscriptionId: razorpaySubscriptionId, paymentId: `pay_retry_${Date.now()}`, amount: cycleOneAmountPaise }));
    const eventId = eventIdFor('provision-retry');

    // First delivery: PaymentRecord + SystemConfig + the institute-admin User all get created,
    // but the status-flip save inside provisionInstituteOnFirstPayment throws — the dedupe claim
    // releases even though real state now exists.
    const saveSpy = jest.spyOn(Institute.prototype, 'save').mockImplementationOnce(() => {
      throw new Error('institute save blip');
    });
    try {
      await expect(processRazorpayWebhook(Buffer.from(body), signBody(body), eventId)).rejects.toThrow('institute save blip');
    } finally {
      saveSpy.mockRestore();
    }

    // Dependent records survive the failed flip — this is what makes the redelivery idempotent
    // rather than a duplicate-creation hazard.
    expect(await SystemConfig.countDocuments({ instituteId: institute!._id })).toBe(1);
    expect(await User.countDocuments({ email: pocEmail })).toBe(1);
    expect((await Institute.findById(institute!._id))!.status).not.toBe('active');

    // Redelivery (same event id, claim was released) completes the flip without re-creating
    // anything.
    await processRazorpayWebhook(Buffer.from(body), signBody(body), eventId);

    expect(await SystemConfig.countDocuments({ instituteId: institute!._id })).toBe(1);
    expect(await User.countDocuments({ email: pocEmail })).toBe(1);
    expect(await PaymentRecord.countDocuments({ instituteId: institute!._id })).toBe(1);
    const finalInstitute = await Institute.findById(institute!._id);
    expect(finalInstitute!.status).toBe('active');
    expect(finalInstitute!.accessState).toBe('frozen-pending-dns');
  }, 30000);
});
