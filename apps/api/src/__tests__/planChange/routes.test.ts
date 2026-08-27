/**
 * MD17–MD20 tier-change routes + the effect-prep job.
 *   GET/POST /billing/plan-change[/checkout|/cancel|/requirements]
 *   POST /institutes/admin/:id/approve-plan-change
 *   runPlanChangeEffectPrep()
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { SystemConfig } from '../../models/SystemConfig';
import { PaymentRecord } from '../../models/PaymentRecord';
import { Notification } from '../../models/Notification';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { STANDARD_TIER_MONTHLY_PRICE_PAISE, STANDARD_SEAT_CAP } from '../../services/paymentGateway/pricingService';
import { runPlanChangeEffectPrep, expireStalePlanChangeRequests } from '../../services/paymentGateway/planChangeService';

let subSeq = 0;
let planSeq = 0;
const mockCreateSubscription = jest.fn(async () => ({
  id: `sub_new_${++subSeq}`, status: 'created', shortUrl: null, chargeAt: null, startAt: 0, paidCount: 0, remainingCount: 360,
}));
const mockCreatePlan = jest.fn(async () => ({ id: `plan_${++planSeq}` }));
const mockCancelSubscription = jest.fn(async () => undefined);
const mockFetchSubscription = jest.fn(async () => ({
  id: 'sub_x', status: 'active', shortUrl: null, chargeAt: null, startAt: 0, paidCount: 1, remainingCount: 300,
}));

jest.mock('../../services/paymentGateway/razorpayGateway', () => {
  const actual = jest.requireActual('../../services/paymentGateway/razorpayGateway') as typeof import('../../services/paymentGateway/razorpayGateway');
  return {
    ...actual,
    getRazorpayGateway: () => ({
      mode: 'razorpay',
      createPlan: (...a: unknown[]) => mockCreatePlan(...a),
      createSubscription: (...a: unknown[]) => mockCreateSubscription(...a),
      fetchSubscription: (...a: unknown[]) => mockFetchSubscription(...a),
      cancelSubscription: (...a: unknown[]) => mockCancelSubscription(...a),
      fetchSubscriptionInvoices: jest.fn(async () => []),
      updateSubscriptionStartAt: jest.fn(),
      pauseSubscription: jest.fn(),
      verifyWebhookSignature: jest.fn(),
    }),
  };
});

const CAMPUS = { line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' };

describe('MD17–MD20 — tier-change routes', () => {
  const app = createApp();
  let instituteId: mongoose.Types.ObjectId;
  let iaToken: string;
  let adminToken: string;
  const domain = () => `pcr-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => {
    await connectDatabase();
    // config.ADMIN_EMAIL is exempt from the User model's email-domain validator (GD8).
    const admin = await User.create({
      name: 'Global Admin', email: 'global-admin@example.com', googleId: 'g-ga-planchange', role: 'admin',
    });
    adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  });
  afterAll(async () => {
    await User.deleteMany({ role: 'admin' });
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    subSeq = 0; planSeq = 0;
    mockCreateSubscription.mockImplementation(async () => ({
      id: `sub_new_${++subSeq}`, status: 'created', shortUrl: null, chargeAt: null, startAt: 0, paidCount: 0, remainingCount: 360,
    }));
    mockCreatePlan.mockImplementation(async () => ({ id: `plan_${++planSeq}` }));
    mockCancelSubscription.mockResolvedValue(undefined);

    const d = domain();
    const inst = await Institute.create({
      name: 'Plan Change Routes University', status: 'active', emailDomains: [d], timezone: 'Asia/Kolkata',
      plan: 'standard', seatLimit: STANDARD_SEAT_CAP, accessState: 'active', billingStatus: 'active',
      firstActivatedAt: new Date('2026-01-01'), razorpaySubscriptionId: 'sub_old_std',
      nextBillingDate: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
      billToUniversity: true, legalName: 'Legal U', gstin: '27AAAAA0000A1Z5', billingAddress: CAMPUS,
      pointOfContact: { name: 'Jane POC', email: `poc-${Date.now()}@${d}`, phone: '9876543210' },
      recurringCycleAmounts: { subtotal: STANDARD_TIER_MONTHLY_PRICE_PAISE, discountAmount: 0, cgst: 0, sgst: 0, igst: 7_20_000, total: 47_20_000 },
    });
    instituteId = inst._id;
    await SystemConfig.create({ instituteId, instituteName: inst.name, allowedEmailDomains: [d] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());

    const ia = await User.create({
      name: 'IA', email: `ia-${Date.now()}@${d}`, googleId: `g-ia-${Date.now()}`, role: 'institute-admin', instituteId,
    });
    iaToken = generateAccessToken({ userId: ia._id.toString(), email: ia.email, name: ia.name, role: 'institute-admin' as any });
  });

  afterEach(async () => {
    await User.deleteMany({ role: { $ne: 'admin' } });
    await SystemConfig.deleteMany({ instituteId });
    await PaymentRecord.deleteMany({ instituteId });
    await Notification.deleteMany({});
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());
    jest.clearAllMocks();
  });

  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

  it('GET /billing/plan-change/requirements reports the current plan, seats and the seat-count the upgrade needs', async () => {
    const res = await request(app).get('/api/v1/billing/plan-change/requirements').set(bearer(iaToken));
    expect(res.status).toBe(200);
    expect(res.body.data.currentPlan).toBe('standard');
    expect(res.body.data.canUpgrade).toBe(true);
    expect(res.body.data.canDowngrade).toBe(false);
    expect(res.body.data.needs).toEqual(['seatLimit']);
  });

  it('POST /billing/plan-change (upgrade) records the request, sets requestedTier, and pings the platform owner', async () => {
    const res = await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({
      targetPlan: 'institution',
      seatLimit: 6000,
      note: 'Growing fast',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.direction).toBe('upgrade');
    expect(res.body.data.awaitingPrice).toBe(true);

    const inst = await Institute.findById(instituteId);
    expect(inst!.pendingReplacement?.direction).toBe('upgrade');
    expect(inst!.pendingReplacement?.targetSeatLimit).toBe(6000);
    expect(inst!.requestedTier).toBe('institution');
    expect(mockCreateSubscription).not.toHaveBeenCalled(); // no sub until the owner prices it

    const ping = await Notification.findOne({ templateKey: 'billing.plan-change-requested' });
    expect(ping).toBeTruthy();
  });

  it('POST /billing/plan-change (upgrade) rejects a seat count that is not above the Standard cap', async () => {
    const res = await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({
      targetPlan: 'institution', seatLimit: 3000,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SEAT_LIMIT_TOO_LOW');
  });

  it('POST /billing/plan-change (downgrade) is refused when the institute is over 3,000 seats', async () => {
    await Institute.updateOne({ _id: instituteId }, { plan: 'institution', seatLimit: 6000, razorpaySubscriptionId: 'sub_old_inst' });
    invalidateInstituteCache();
    await User.collection.insertMany(
      Array.from({ length: 3001 }, (_, i) => ({ name: `U${i}`, email: `u${i}-${Math.random()}@x.example`, googleId: `g${i}-${Math.random()}`, role: 'student', instituteId })),
    );
    const res = await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({ targetPlan: 'standard' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SEAT_LIMIT_EXCEEDED');
    expect(mockCreateSubscription).not.toHaveBeenCalled();
  });

  it('POST /billing/plan-change (downgrade) under the cap creates the replacement Standard sub at cycle end', async () => {
    await Institute.updateOne({ _id: instituteId }, { plan: 'institution', seatLimit: 6000, razorpaySubscriptionId: 'sub_old_inst' });
    invalidateInstituteCache();
    const res = await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({ targetPlan: 'standard' });
    expect(res.status).toBe(201);
    expect(res.body.data.direction).toBe('downgrade');
    expect(res.body.data.effectiveMode).toBe('cycle-end');
    expect(mockCreateSubscription).toHaveBeenCalledTimes(1);

    const inst = await Institute.findById(instituteId);
    expect(inst!.pendingReplacement?.newSubscriptionId).toMatch(/^sub_new_/);
    expect(inst!.pendingReplacement?.targetSeatLimit).toBe(STANDARD_SEAT_CAP);
    // The outgoing Institution sub is NOT cancelled at scheduling time — the effect-prep job does that.
    expect(mockCancelSubscription).not.toHaveBeenCalled();
  });

  it('rejects a second plan change while one is pending, and a no-op same-plan change', async () => {
    await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({
      targetPlan: 'institution', seatLimit: 6000,
    });
    const dup = await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({
      targetPlan: 'institution', seatLimit: 6000,
    });
    expect(dup.status).toBe(400);
    expect(dup.body.error.code).toBe('PLAN_CHANGE_ALREADY_PENDING');

    await Institute.updateOne({ _id: instituteId }, { $unset: { pendingReplacement: 1, requestedTier: 1 } });
    invalidateInstituteCache();
    const same = await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({ targetPlan: 'standard' });
    expect(same.status).toBe(400);
    expect(same.body.error.code).toBe('PLAN_CHANGE_SAME_PLAN');
  });

  it('owner approve-plan-change prices it, mints an Institution Plan, and stores adminSetPrice now (not at swap)', async () => {
    await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({
      targetPlan: 'institution', seatLimit: 6000,
    });
    const res = await request(app).post(`/api/v1/institutes/admin/${instituteId}/approve-plan-change`).set(bearer(adminToken)).send({ adminSetPriceRupees: 90000, seatLimit: 7000 });
    expect(res.status).toBe(200);
    expect(res.body.data.awaitingPrice).toBe(false);
    expect(mockCreatePlan).toHaveBeenCalledTimes(1);

    const inst = await Institute.findById(instituteId);
    expect(inst!.adminSetPrice).toBe(90000 * 100);
    expect(inst!.pendingReplacement?.targetPricePaise).toBe(90000 * 100);
    expect(inst!.pendingReplacement?.targetRazorpayPlanId).toMatch(/^plan_/);
    expect(inst!.pendingReplacement?.approvedAt).toBeTruthy();
    expect(inst!.pendingReplacement?.targetSeatLimit).toBe(7000);

    const approved = await Notification.findOne({ templateKey: 'billing.plan-change-approved' });
    expect(approved).toBeTruthy();
  });

  it('after approval, POST /billing/plan-change/checkout mints the Institution sub and (immediate) a pending cycle-1 PaymentRecord', async () => {
    await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({
      targetPlan: 'institution', seatLimit: 6000,
    });
    await request(app).post(`/api/v1/institutes/admin/${instituteId}/approve-plan-change`).set(bearer(adminToken)).send({ adminSetPriceRupees: 90000 });
    mockCreateSubscription.mockClear();

    const res = await request(app).post('/api/v1/billing/plan-change/checkout').set(bearer(iaToken)).send({});
    expect(res.status).toBe(201);
    expect(res.body.data.immediate).toBe(true);
    expect(res.body.data.cycleOneAmountPaise).toBeGreaterThan(0);
    expect(mockCreateSubscription).toHaveBeenCalledTimes(1);

    const inst = await Institute.findById(instituteId);
    const subId = inst!.pendingReplacement!.newSubscriptionId!;
    const pending = await PaymentRecord.findOne({ razorpaySubscriptionId: subId, status: 'pending' });
    expect(pending).toBeTruthy();
    expect(pending!.subtotal).toBe(90000 * 100);
  });

  it('checkout is refused before the owner has priced the upgrade', async () => {
    await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({
      targetPlan: 'institution', seatLimit: 6000,
    });
    const res = await request(app).post('/api/v1/billing/plan-change/checkout').set(bearer(iaToken)).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NOT_PRICED');
  });

  it('POST /billing/plan-change/cancel undoes a pending change; a too-late undo opens the honor period instead', async () => {
    // pending downgrade, replacement sub created
    await Institute.updateOne({ _id: instituteId }, { plan: 'institution', seatLimit: 6000, razorpaySubscriptionId: 'sub_old_inst' });
    invalidateInstituteCache();
    await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({ targetPlan: 'standard' });

    const undo = await request(app).post('/api/v1/billing/plan-change/cancel').set(bearer(iaToken)).send({});
    expect(undo.status).toBe(200);
    expect(undo.body.data.tooLate).toBe(false);
    let inst = await Institute.findById(instituteId);
    expect(inst!.pendingReplacement).toBeFalsy();
    expect(inst!.cancelAtCycleEnd).toBeFalsy();
    expect(mockCancelSubscription).toHaveBeenCalled(); // the replacement sub

    // now simulate the effect-prep having already cancel-scheduled the old sub
    await request(app).post('/api/v1/billing/plan-change').set(bearer(iaToken)).send({ targetPlan: 'standard' });
    inst = await Institute.findById(instituteId);
    const pr = inst!.pendingReplacement!;
    await Institute.updateOne({ _id: instituteId }, { $set: { 'pendingReplacement.oldSubCancelScheduledAt': new Date(), 'pendingReplacement.authorizedAt': new Date() } });
    invalidateInstituteCache();

    const late = await request(app).post('/api/v1/billing/plan-change/cancel').set(bearer(iaToken)).send({});
    expect(late.status).toBe(200);
    expect(late.body.data.tooLate).toBe(true);
    expect(late.body.data.recovery).toBe('keep-subscription');
    inst = await Institute.findById(instituteId);
    expect(inst!.pendingReplacement).toBeFalsy();
    expect(inst!.cancelAtCycleEnd).toBe(true);
    void pr;
  });

  describe('runPlanChangeEffectPrep()', () => {
    async function seedPendingDowngrade(extra: Record<string, unknown> = {}) {
      await Institute.updateOne({ _id: instituteId }, {
        plan: 'institution', seatLimit: 6000, razorpaySubscriptionId: 'sub_old_inst',
        nextBillingDate: new Date(Date.now() + 6 * 60 * 60 * 1000), // within the 24h lead window
        pendingReplacement: {
          kind: 'plan-change', direction: 'downgrade', targetPlan: 'standard', effectiveMode: 'cycle-end',
          targetSeatLimit: STANDARD_SEAT_CAP, targetRazorpayPlanId: 'plan_std', newSubscriptionId: 'sub_new_std',
          requestedAt: new Date(), authorizedAt: new Date(), ...extra,
        },
      });
      invalidateInstituteCache();
    }

    it('proceeds: cancel-schedules the outgoing sub and marks oldSubCancelScheduledAt', async () => {
      await seedPendingDowngrade();
      const result = await runPlanChangeEffectPrep();
      expect(result.prepared).toBe(1);
      expect(mockCancelSubscription).toHaveBeenCalledWith('sub_old_inst', true);
      const inst = await Institute.findById(instituteId);
      expect(inst!.pendingReplacement?.oldSubCancelScheduledAt).toBeTruthy();
    });

    it('aborts when the replacement mandate was never authorized', async () => {
      await seedPendingDowngrade({ authorizedAt: undefined });
      const result = await runPlanChangeEffectPrep();
      expect(result.aborted).toBe(1);
      expect(mockCancelSubscription).toHaveBeenCalledWith('sub_new_std', false);
      const inst = await Institute.findById(instituteId);
      expect(inst!.pendingReplacement).toBeFalsy();
      expect(await Notification.findOne({ templateKey: 'billing.plan-change-aborted' })).toBeTruthy();
    });

    it('aborts a downgrade that is now over the Standard seat cap', async () => {
      await seedPendingDowngrade();
      await User.collection.insertMany(
        Array.from({ length: 3001 }, (_, i) => ({ name: `U${i}`, email: `u${i}-${Math.random()}@x.example`, googleId: `g${i}-${Math.random()}`, role: 'student', instituteId })),
      );
      const result = await runPlanChangeEffectPrep();
      expect(result.aborted).toBe(1);
      const inst = await Institute.findById(instituteId);
      expect(inst!.pendingReplacement).toBeFalsy();
      expect(inst!.plan).toBe('institution'); // stayed put
    });
  });

  describe('expireStalePlanChangeRequests()', () => {
    const TTL_MS = 7 * 24 * 60 * 60 * 1000;

    async function seedImmediateUpgradeRequest(pr: Record<string, unknown>) {
      await Institute.updateOne({ _id: instituteId }, {
        $set: {
          requestedTier: 'institution',
          pendingReplacement: {
            kind: 'plan-change', direction: 'upgrade', targetPlan: 'institution', effectiveMode: 'immediate',
            targetSeatLimit: 6000, requestedAt: new Date(), ...pr,
          },
        },
      });
      invalidateInstituteCache();
    }

    it('expires an un-authorized immediate upgrade past its TTL — cancelling any dangling sub and failing its pending charge', async () => {
      await seedImmediateUpgradeRequest({
        requestedAt: new Date(Date.now() - TTL_MS - 60_000),
        approvedAt: new Date(Date.now() - TTL_MS - 30_000),
        targetPricePaise: 90_00_000,
        targetRazorpayPlanId: 'plan_inst_stale',
        newSubscriptionId: 'sub_stale_inst',
      });
      // Raw insert — the expiry sweep only flips status via updateMany, so the full MD12
      // invoice shape isn't needed here.
      await PaymentRecord.collection.insertOne({
        instituteId, status: 'pending', razorpaySubscriptionId: 'sub_stale_inst', timestamp: new Date(),
      } as never);

      const result = await expireStalePlanChangeRequests();
      expect(result.expired).toBe(1);
      expect(mockCancelSubscription).toHaveBeenCalledWith('sub_stale_inst', false);

      const inst = await Institute.findById(instituteId);
      expect(inst!.pendingReplacement).toBeFalsy();
      expect(inst!.requestedTier).toBe('standard'); // reverted to the plan they kept
      expect(inst!.plan).toBe('standard');

      const rec = await PaymentRecord.findOne({ razorpaySubscriptionId: 'sub_stale_inst' });
      expect(rec!.status).toBe('failed');
      expect(await Notification.findOne({ templateKey: 'billing.plan-change-aborted' })).toBeTruthy();
    });

    it('expires a stale request that was never priced (no sub minted) without calling Razorpay', async () => {
      await seedImmediateUpgradeRequest({ requestedAt: new Date(Date.now() - TTL_MS - 60_000) });
      const result = await expireStalePlanChangeRequests();
      expect(result.expired).toBe(1);
      expect(mockCancelSubscription).not.toHaveBeenCalled();
      const inst = await Institute.findById(instituteId);
      expect(inst!.pendingReplacement).toBeFalsy();
    });

    it('leaves a fresh request and an already-authorized one alone', async () => {
      await seedImmediateUpgradeRequest({ requestedAt: new Date() });
      expect((await expireStalePlanChangeRequests()).expired).toBe(0);
      expect((await Institute.findById(instituteId))!.pendingReplacement).toBeTruthy();

      await seedImmediateUpgradeRequest({
        requestedAt: new Date(Date.now() - TTL_MS - 60_000),
        newSubscriptionId: 'sub_authd_inst',
        authorizedAt: new Date(),
      });
      expect((await expireStalePlanChangeRequests()).expired).toBe(0);
      expect((await Institute.findById(instituteId))!.pendingReplacement).toBeTruthy();
    });
  });
});
