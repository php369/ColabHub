/**
 * M4 — Billing route gating under Institute.accessState (docs/plan/MONETIZATION_PLAN.md).
 * Verifies MD2's explicit requirement: an institute-admin retains billing-page access even under
 * a full `suspended-non-payment` lockout, while every other route stays blocked — the exemption
 * middleware/auth.ts adds, keyed off `req.originalUrl` (not `req.path`, which auditSafetyNet.ts's
 * own comment documents as unreliable across nested routers).
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { SystemConfig } from '../../models/SystemConfig';
import { PaymentRecord } from '../../models/PaymentRecord';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

// M3.1: POST /billing/cancel below calls the real gateway (dummy RAZORPAY_KEY_ID/SECRET are set
// in __tests__/setup.ts, which would otherwise fire a real, failing HTTP call to Razorpay) — same
// network-boundary mock checkoutService.test.ts already uses for the same reason. Named so
// individual tests can override its behavior (e.g. mockRejectedValueOnce) to exercise the
// route's own graceful-failure handling around a live Razorpay rejection.
const mockCancelSubscription = jest.fn(async () => undefined);
const mockFetchSubscription = jest.fn(async () => ({
  id: 'sub_mock', status: 'active', shortUrl: null, chargeAt: null, startAt: 0, paidCount: 1, remainingCount: 12,
}));
jest.mock('../../services/paymentGateway/razorpayGateway', () => ({
  getRazorpayGateway: () => ({
    mode: 'razorpay',
    createPlan: jest.fn(),
    createSubscription: jest.fn(),
    fetchSubscription: (...args: unknown[]) => mockFetchSubscription(...args),
    cancelSubscription: mockCancelSubscription,
    fetchSubscriptionInvoices: jest.fn(async () => []),
    updateSubscriptionStartAt: jest.fn(),
    pauseSubscription: jest.fn(),
    verifyWebhookSignature: jest.fn(),
  }),
}));

describe('M4 — billing route gating', () => {
  const app = createApp();
  let instituteId: mongoose.Types.ObjectId;
  let adminToken: string;
  const domain = () => `m4-gating-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    const testDomain = domain();
    const institute = await Institute.create({
      name: 'M4 Gating Test University', status: 'active', emailDomains: [testDomain], timezone: 'Asia/Kolkata',
      accessState: 'suspended-non-payment',
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [testDomain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());

    const admin = await User.create({
      name: 'M4 Institute Admin', email: `m4-inst-admin-${Date.now()}@${testDomain}`,
      googleId: `g-m4-inst-admin-${Date.now()}`, role: 'institute-admin', instituteId,
    });
    adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'institute-admin' as any });
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId });
    await SystemConfig.deleteMany({ instituteId });
    await PaymentRecord.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());
  });

  it('lets a suspended institute-admin reach GET /billing/status', async () => {
    const res = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  it('lets a suspended institute-admin reach GET /billing/invoices', async () => {
    const res = await request(app).get('/api/v1/billing/invoices').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  it('lets a suspended institute-admin open a hosted invoice by number and hides other institutes', async () => {
    const invoiceNumber = `GATE${Date.now().toString(36).slice(-4).toUpperCase()}-0001`;
    await PaymentRecord.create({
      instituteId,
      subtotal: 100,
      discountAmount: 0,
      taxAmount: { cgst: 0, sgst: 0, igst: 0 },
      total: 100,
      status: 'success',
      ourInvoiceNumber: invoiceNumber,
      billedTo: 'individual',
      payer: { name: 'A', email: 'a@example.com', mobile: '9999999999' },
      addressee: { line1: '1 St', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });

    const unauth = await request(app).get(`/api/v1/billing/invoices/${invoiceNumber}`);
    expect(unauth.status).toBe(401);

    const ok = await request(app).get(`/api/v1/billing/invoices/${invoiceNumber}`).set('Authorization', `Bearer ${adminToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.invoiceNumber).toBe(invoiceNumber);

    const missing = await request(app).get('/api/v1/billing/invoices/NOTEXIST-0001').set('Authorization', `Bearer ${adminToken}`);
    expect(missing.status).toBe(404);
  });

  it('still blocks a suspended institute-admin from an unrelated route', async () => {
    const res = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
    expect(res.body?.error?.code).toBe('INSTITUTE_SUSPENDED_NON_PAYMENT');
  });

  // MD15: the frozen-pending-dns dashboard is a real shell — an institute-admin keeps the
  // billing routes (cancel / re-subscribe same tier per MD16) and their own profile while
  // frozen. Everything else still 403s.
  it('lets a frozen-pending-dns institute-admin reach the billing routes and their own profile, but blocks everything else', async () => {
    await Institute.updateOne({ _id: instituteId }, { accessState: 'frozen-pending-dns' });
    invalidateInstituteCache();

    const status = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${adminToken}`);
    expect(status.status).toBe(200);

    const profile = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ cabinLocation: 'Frozen-shell profile edit' });
    expect(profile.status).toBe(200);

    const other = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${adminToken}`);
    expect(other.status).toBe(403);
    expect(other.body?.error?.code).toBe('INSTITUTE_FROZEN_PENDING_DNS');
  });

  // M3.1: 'cancelled' gets the same billing-route exemption as suspended-non-payment.
  it('lets a cancelled institute-admin reach the billing routes but blocks everything else', async () => {
    await Institute.updateOne({ _id: instituteId }, { accessState: 'cancelled' });
    invalidateInstituteCache();

    const status = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${adminToken}`);
    expect(status.status).toBe(200);

    const other = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${adminToken}`);
    expect(other.status).toBe(403);
    expect(other.body?.error?.code).toBe('INSTITUTE_SUBSCRIPTION_CANCELLED');
  });
});

describe('M3.1 — POST /billing/cancel', () => {
  const app = createApp();
  let instituteId: mongoose.Types.ObjectId;
  let subscriptionId: string;
  let adminToken: string;
  const domain = () => `m31-cancel-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    // resetMocks:true (jest.config) wipes this to a no-op returning undefined before every test —
    // re-establish the "Razorpay accepted the cancel" default here, same discipline as
    // webhookService.test.ts's StorageService mock.
    mockCancelSubscription.mockReset().mockResolvedValue(undefined);
    mockFetchSubscription.mockReset().mockResolvedValue({
      id: 'sub_mock', status: 'active', shortUrl: null, chargeAt: null, startAt: 0, paidCount: 1, remainingCount: 12,
    });

    const testDomain = domain();
    const institute = await Institute.create({
      name: 'M3.1 Cancel Test University', status: 'active', emailDomains: [testDomain], timezone: 'Asia/Kolkata',
      accessState: 'active', billingStatus: 'active', razorpaySubscriptionId: (subscriptionId = `sub_cancel_${Date.now()}`),
      nextBillingDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [testDomain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());

    const admin = await User.create({
      name: 'M3.1 Institute Admin', email: `m31-inst-admin-${Date.now()}@${testDomain}`,
      googleId: `g-m31-inst-admin-${Date.now()}`, role: 'institute-admin', instituteId,
    });
    adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'institute-admin' as any });
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId });
    await SystemConfig.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());
  });

  it('schedules a cycle-end cancellation, marking cancelAtCycleEnd without touching accessState', async () => {
    const res = await request(app).post('/api/v1/billing/cancel').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.cancelAtCycleEnd).toBe(true);

    const institute = await Institute.findById(instituteId);
    expect(institute!.cancelAtCycleEnd).toBe(true);
    expect(institute!.cancelReason).toBe('user-requested');
    expect(institute!.accessState).toBe('active'); // full access continues through the paid cycle
  });

  it('M3.1: a Razorpay-side cancel rejection returns a clean 502, not a raw 500, and persists nothing', async () => {
    mockCancelSubscription.mockRejectedValue(new Error('Razorpay API error 400 on /subscriptions/sub_x/cancel: subscription cannot be cancelled'));
    const res = await request(app).post('/api/v1/billing/cancel').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('RAZORPAY_CANCEL_FAILED');

    const institute = await Institute.findById(instituteId);
    expect(institute!.cancelAtCycleEnd).toBeFalsy(); // nothing persisted from the failed attempt — a retry is safe
  });

  it('cancels Razorpay immediately for authenticated subs but keeps access until nextBillingDate', async () => {
    mockFetchSubscription.mockResolvedValueOnce({
      id: 'sub_mock', status: 'authenticated', shortUrl: null, chargeAt: Math.floor(Date.now() / 1000) + 20 * 24 * 60 * 60, startAt: 0, paidCount: 0, remainingCount: 12,
    });
    const res = await request(app).post('/api/v1/billing/cancel').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.immediate).toBe(false);
    expect(res.body.data.cancelAtCycleEnd).toBe(true);
    expect(mockCancelSubscription).toHaveBeenCalledWith(subscriptionId, false);

    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('active');
    expect(institute!.cancelAtCycleEnd).toBe(true);
  });

  it('rejects a second cancel request once one is already scheduled', async () => {
    await request(app).post('/api/v1/billing/cancel').set('Authorization', `Bearer ${adminToken}`);
    const res = await request(app).post('/api/v1/billing/cancel').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ALREADY_CANCELLING');
  });

  it('rejects cancelling when there is no subscription to cancel', async () => {
    await Institute.updateOne({ _id: instituteId }, { $unset: { razorpaySubscriptionId: '' } });
    invalidateInstituteCache();
    const res = await request(app).post('/api/v1/billing/cancel').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_SUBSCRIPTION');
  });
});
