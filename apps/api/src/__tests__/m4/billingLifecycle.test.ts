/**
 * Post-grace lockout, 1-month retention, request/approve resume+export, and academic-data purge.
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
import {
  beginAccessLockout,
  canResumeSubscription,
  DATA_RETENTION_MS,
  BILLING_DESK_MS,
  GRACE_PERIOD_MS,
  newResumeToken,
  purgeInstituteAcademicData,
  applyAuthorizedContinuation,
  isContinuationPendingAuth,
  BILLING_PERIOD_SECONDS,
  BILLING_PERIOD_MS,
  deriveNextBillingFromSubscriptionAnchor,
  isReasonableNextBillingDate,
  resolveNextBillingDateSync,
  resolveNextBillingDate,
  rollingMonthlyFrom,
} from '../../services/paymentGateway/billingLifecycle';
import { UNLIMITED_PROMO_HOLD_SECONDS } from '../../services/paymentGateway/razorpayGateway';
import { runGracePeriodExpiryCheck } from '../../services/paymentGateway/gracePeriodJob';
import { getEffectiveAccessState } from '../../services/instituteService';

jest.mock('../../services/notifications/notificationService', () => ({
  sendNotification: jest.fn(async () => ({ delivered: true })),
}));

describe('billing lifecycle — lockout, export, resume, purge', () => {
  const app = createApp();
  let instituteId: mongoose.Types.ObjectId;
  let adminToken: string;
  const domain = () => `m4-life-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    const testDomain = domain();
    const institute = await Institute.create({
      name: 'Lifecycle Test University',
      status: 'active',
      emailDomains: [testDomain],
      timezone: 'Asia/Kolkata',
      accessState: 'overdue',
      gracePeriodEndsAt: new Date(Date.now() - 1000),
      plan: 'standard',
      billToUniversity: true,
      legalName: 'Lifecycle Legal',
      gstin: '27AAAAA0000A1Z5',
      billingAddress: { line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
      pointOfContact: { name: 'Jane POC', email: `poc@${testDomain}`, phone: '9876543210' },
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [testDomain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());

    const admin = await User.create({
      name: 'Lifecycle Institute Admin',
      email: `life-admin-${Date.now()}@${testDomain}`,
      googleId: `g-life-${Date.now()}`,
      role: 'institute-admin',
      instituteId,
    });
    adminToken = generateAccessToken({
      userId: admin._id.toString(),
      email: admin.email,
      name: admin.name,
      role: 'institute-admin' as any,
    });
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId });
    await SystemConfig.deleteMany({ instituteId });
    await PaymentRecord.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());
  });

  it('beginAccessLockout stamps suspension, 1-month retention, and a 7-day billing desk', () => {
    const now = Date.now();
    const inst = {
      accessSuspendedAt: undefined as Date | undefined,
      dataRetentionEndsAt: undefined as Date | undefined,
      billingDeskEndsAt: undefined as Date | undefined,
    };
    beginAccessLockout(inst as any);
    expect(inst.accessSuspendedAt!.getTime()).toBeGreaterThanOrEqual(now);
    expect(inst.dataRetentionEndsAt!.getTime()).toBeGreaterThanOrEqual(now + DATA_RETENTION_MS - 1000);
    expect(inst.billingDeskEndsAt!.getTime()).toBeGreaterThanOrEqual(now + BILLING_DESK_MS - 1000);
  });

  it('the grace-expiry job writes suspended-non-payment and retention dates', async () => {
    const result = await runGracePeriodExpiryCheck();
    expect(result.suspended).toBeGreaterThanOrEqual(1);
    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('suspended-non-payment');
    expect(institute!.accessSuspendedAt).toBeDefined();
    expect(institute!.dataRetentionEndsAt).toBeDefined();
    expect(institute!.billingDeskEndsAt).toBeDefined();
    expect(canResumeSubscription(institute!)).toBe(true);
  });

  it('GET /billing/export is gone', async () => {
    await Institute.updateOne({ _id: instituteId }, {
      accessState: 'suspended-non-payment',
      accessSuspendedAt: new Date(),
      dataRetentionEndsAt: new Date(Date.now() + DATA_RETENTION_MS),
      billingDeskEndsAt: new Date(Date.now() + BILLING_DESK_MS),
      gracePeriodEndsAt: new Date(Date.now() - GRACE_PERIOD_MS),
    });
    invalidateInstituteCache();

    const res = await request(app).get('/api/v1/billing/export').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('GET /billing/status reports desk and request flags while locked, not a JSON export', async () => {
    await Institute.updateOne({ _id: instituteId }, {
      accessState: 'cancelled',
      accessSuspendedAt: new Date(),
      dataRetentionEndsAt: new Date(Date.now() + DATA_RETENTION_MS),
      billingDeskEndsAt: new Date(Date.now() + BILLING_DESK_MS),
    });
    invalidateInstituteCache();

    const res = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.accessState).toBe('cancelled');
    expect(res.body.data.canExport).toBe(false);
    expect(res.body.data.canResume).toBe(true);
    expect(res.body.data.billingDeskOpen).toBe(true);
    expect(res.body.data.canRequestResume).toBe(true);
    expect(res.body.data.canRequestExport).toBe(true);
  });

  it('POST /billing/request-resume works during the desk and 403s after it closes', async () => {
    await Institute.updateOne({ _id: instituteId }, {
      accessState: 'cancelled',
      accessSuspendedAt: new Date(),
      dataRetentionEndsAt: new Date(Date.now() + DATA_RETENTION_MS),
      billingDeskEndsAt: new Date(Date.now() + BILLING_DESK_MS),
    });
    invalidateInstituteCache();

    const ok = await request(app).post('/api/v1/billing/request-resume').set('Authorization', `Bearer ${adminToken}`).send({});
    expect(ok.status).toBe(200);
    expect(ok.body.data.requestedAt).toBeDefined();

    await Institute.updateOne({ _id: instituteId }, {
      billingDeskEndsAt: new Date(Date.now() - 1000),
    });
    invalidateInstituteCache();

    const closed = await request(app).post('/api/v1/billing/request-resume').set('Authorization', `Bearer ${adminToken}`).send({});
    expect(closed.status).toBe(403);
  });

  it('authorized continuation stays active across a start_at skew gap', () => {
    const past = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const future = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const institute = {
      accessState: 'active' as const,
      cancelAtCycleEnd: false,
      razorpaySubscriptionId: 'sub_new',
      continuationSubscriptionId: undefined,
      continuationStartsAt: future,
      nextBillingDate: past,
    };
    expect(getEffectiveAccessState(institute as any)).toBe('active');
  });

  it('pending (unauthorized) continuation still ends at cycle end', () => {
    const past = new Date(Date.now() - 1000);
    const institute = {
      accessState: 'active' as const,
      cancelAtCycleEnd: true,
      razorpaySubscriptionId: 'sub_old',
      continuationSubscriptionId: 'sub_new',
      continuationStartsAt: past,
      nextBillingDate: past,
    };
    expect(getEffectiveAccessState(institute as any)).toBe('cancelled');
  });

  it('a stale continuationSubscriptionId from an abandoned Keep-subscription attempt cannot reopen checkout once locked', () => {
    const past = new Date(Date.now() - 1000);
    // Same fixture as the test above (already locked, cycle-end passed, mandate never
    // authorized) — this asserts the *consequence* for checkout, not just the access state:
    // isContinuationPendingAuth must not let a locked institute-admin bypass the resume-token
    // gate just because an old, never-authorized continuation id is still on the record.
    const lockedWithStaleContinuation = {
      accessState: 'active' as const,
      cancelAtCycleEnd: true,
      razorpaySubscriptionId: 'sub_old',
      continuationSubscriptionId: 'sub_new',
      continuationStartsAt: past,
      nextBillingDate: past,
      gracePeriodEndsAt: undefined,
    };
    expect(isContinuationPendingAuth(lockedWithStaleContinuation as any)).toBe(false);

    // Sanity check: the same shape *before* lockout (cycle not yet ended) is still pending auth.
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const stillHonoring = { ...lockedWithStaleContinuation, nextBillingDate: future };
    expect(isContinuationPendingAuth(stillHonoring as any)).toBe(true);
  });

  it('applyAuthorizedContinuation clears cancel flags and follows the new sub', () => {
    const institute: any = {
      razorpaySubscriptionId: 'sub_old',
      continuationSubscriptionId: 'sub_new',
      continuationStartsAt: new Date(),
      cancelAtCycleEnd: true,
      cancelReason: 'user',
      cycleEndWarnedFor: new Date(),
      formerRazorpaySubscriptionIds: [],
    };
    applyAuthorizedContinuation(institute, 'sub_new', Math.floor(Date.now() / 1000) + 86400);
    expect(institute.razorpaySubscriptionId).toBe('sub_new');
    expect(institute.continuationSubscriptionId).toBeUndefined();
    expect(institute.cancelAtCycleEnd).toBeFalsy();
    expect(institute.formerRazorpaySubscriptionIds).toContain('sub_old');
  });

  it('GET /billing/resume/:token is 404 for a bogus token and 200 for a live one', async () => {
    const missing = await request(app).get('/api/v1/billing/resume/not-a-real-token');
    expect(missing.status).toBe(404);

    const { token, expiresAt } = newResumeToken();
    await Institute.updateOne({ _id: instituteId }, {
      accessState: 'cancelled',
      accessSuspendedAt: new Date(),
      dataRetentionEndsAt: new Date(Date.now() + DATA_RETENTION_MS),
      resumeToken: token,
      resumeTokenExpiresAt: expiresAt,
    });
    invalidateInstituteCache();

    const ok = await request(app).get(`/api/v1/billing/resume/${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.instituteName).toBe('Lifecycle Test University');
    expect(ok.body.data.cycleOneAmountPaise).toBeGreaterThan(0);
  });

  it('purge removes users and keeps invoices', async () => {
    await PaymentRecord.create({
      instituteId,
      subtotal: 100,
      discountAmount: 0,
      taxAmount: { cgst: 0, sgst: 0, igst: 0 },
      total: 100,
      status: 'success',
      billedTo: 'individual',
      payer: { name: 'A', email: 'a@example.com', mobile: '9999999999' },
      addressee: { line1: '1 St', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    });
    const institute = await Institute.findById(instituteId);
    await purgeInstituteAcademicData(institute!);

    expect(await User.countDocuments({ instituteId })).toBe(0);
    expect(await PaymentRecord.countDocuments({ instituteId })).toBe(1);
    const after = await Institute.findById(instituteId);
    expect(after!.dataPurgedAt).toBeDefined();
    expect(after!.emailDomains).toEqual([]);
    expect(canResumeSubscription(after!)).toBe(false);
  });

  describe('resolveNextBillingDate', () => {
    it('ignores eNACH mandate-end charge_at and derives the next cycle from start_at', () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const startAt = nowSec + BILLING_PERIOD_SECONDS;
      const mandateEndAt = nowSec + UNLIMITED_PROMO_HOLD_SECONDS;
      const resolved = resolveNextBillingDateSync(undefined, {
        chargeAt: mandateEndAt,
        startAt,
        paidCount: 1,
      });
      expect(resolved).toBeDefined();
      expect(isReasonableNextBillingDate(resolved!)).toBe(true);
      expect(resolved!.getTime()).toBe(startAt * 1000);
    });

    it('trusts charge_at when it is within one billing period', () => {
      const soon = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
      const resolved = resolveNextBillingDateSync(undefined, {
        chargeAt: Math.floor(soon.getTime() / 1000),
        startAt: Math.floor(Date.now() / 1000),
        paidCount: 2,
      });
      expect(Math.floor(resolved!.getTime() / 1000)).toBe(Math.floor(soon.getTime() / 1000));
    });

    it('derives rolling anniversary from start_at and paid_count', () => {
      const startAt = Math.floor(Date.now() / 1000) + 5 * 24 * 60 * 60;
      const derived = deriveNextBillingFromSubscriptionAnchor({ startAt, paidCount: 3 });
      expect(derived!.getTime()).toBe((startAt + 2 * BILLING_PERIOD_SECONDS) * 1000);
    });

    it('applyAuthorizedContinuation keeps continuationStartsAt when mandate charge_at is far out', () => {
      const honorUntil = new Date(Date.now() + 12 * 24 * 60 * 60 * 1000);
      const institute = {
        razorpaySubscriptionId: 'sub_old',
        continuationSubscriptionId: 'sub_new',
        continuationStartsAt: honorUntil,
        nextBillingDate: honorUntil,
      } as any;
      applyAuthorizedContinuation(institute, 'sub_new', {
        chargeAt: Math.floor(Date.now() / 1000) + UNLIMITED_PROMO_HOLD_SECONDS,
        startAt: Math.floor(Date.now() / 1000) + UNLIMITED_PROMO_HOLD_SECONDS,
        paidCount: 0,
      });
      expect(institute.nextBillingDate!.getTime()).toBe(honorUntil.getTime());
    });

    it('rollingMonthlyFrom advances a stale anchor to the next future monthly boundary', () => {
      const anchor = new Date(Date.now() - 70 * 24 * 60 * 60 * 1000);
      const next = rollingMonthlyFrom(anchor);
      expect(next.getTime()).toBeGreaterThan(Date.now());
      expect(next.getTime()).toBeLessThanOrEqual(Date.now() + BILLING_PERIOD_MS);
      // Whole number of periods past the anchor.
      expect((next.getTime() - anchor.getTime()) % BILLING_PERIOD_MS).toBe(0);
    });

    it('unlimited 100%-off promo: shows the rolling monthly cycle, not the 10-year hold or a blank', async () => {
      const parked = Math.floor(Date.now() / 1000) + UNLIMITED_PROMO_HOLD_SECONDS;
      await PaymentRecord.create({
        instituteId,
        subtotal: 0,
        discountAmount: 0,
        taxAmount: { cgst: 0, sgst: 0, igst: 0 },
        total: 0,
        status: 'success',
        timestamp: new Date(Date.now() - 70 * 24 * 60 * 60 * 1000),
        billedTo: 'individual',
        payer: { name: 'A', email: 'a@example.com', mobile: '9999999999' },
        addressee: { line1: '1 St', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
      });

      const resolved = await resolveNextBillingDate(
        { _id: instituteId, nextBillingDate: undefined, continuationStartsAt: undefined },
        { chargeAt: parked, startAt: parked, paidCount: 0 },
      );

      expect(resolved).toBeDefined();
      expect(resolved!.getTime()).toBeGreaterThan(Date.now());
      expect(resolved!.getTime()).toBeLessThanOrEqual(Date.now() + BILLING_PERIOD_MS + 1000);
    });
  });
});
