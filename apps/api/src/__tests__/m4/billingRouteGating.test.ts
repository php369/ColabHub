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
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

// M3.1: POST /billing/cancel below calls the real gateway (dummy RAZORPAY_KEY_ID/SECRET are set
// in __tests__/setup.ts, which would otherwise fire a real, failing HTTP call to Razorpay) — same
// network-boundary mock checkoutService.test.ts already uses for the same reason. Named so
// individual tests can override its behavior (e.g. mockRejectedValueOnce) to exercise the
// route's own graceful-failure handling around a live Razorpay rejection.
const mockCancelSubscription = jest.fn(async () => undefined);
jest.mock('../../services/paymentGateway/razorpayGateway', () => ({
  getRazorpayGateway: () => ({
    mode: 'razorpay',
    createPlan: jest.fn(),
    createSubscription: jest.fn(),
    fetchSubscription: jest.fn(),
    cancelSubscription: mockCancelSubscription,
    fetchSubscriptionInvoices: jest.fn(async () => []),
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

  it('still blocks a suspended institute-admin from an unrelated route', async () => {
    const res = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
    expect(res.body?.error?.code).toBe('INSTITUTE_SUSPENDED_NON_PAYMENT');
  });

  it('still blocks a frozen-pending-dns institute-admin from the billing routes (only suspended-non-payment is exempted)', async () => {
    await Institute.updateOne({ _id: instituteId }, { accessState: 'frozen-pending-dns' });
    invalidateInstituteCache();
    const res = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
    expect(res.body?.error?.code).toBe('INSTITUTE_FROZEN_PENDING_DNS');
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

    const testDomain = domain();
    const institute = await Institute.create({
      name: 'M3.1 Cancel Test University', status: 'active', emailDomains: [testDomain], timezone: 'Asia/Kolkata',
      accessState: 'active', billingStatus: 'active', razorpaySubscriptionId: `sub_cancel_${Date.now()}`,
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
    mockCancelSubscription.mockRejectedValueOnce(new Error('Razorpay API error 400 on /subscriptions/sub_x/cancel: subscription cannot be cancelled'));
    const res = await request(app).post('/api/v1/billing/cancel').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('RAZORPAY_CANCEL_FAILED');

    const institute = await Institute.findById(instituteId);
    expect(institute!.cancelAtCycleEnd).toBeFalsy(); // nothing persisted from the failed attempt — a retry is safe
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
