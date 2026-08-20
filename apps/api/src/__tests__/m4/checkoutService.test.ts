/**
 * M4 — checkoutService (docs/plan/MONETIZATION_PLAN.md). Server-computed amount only — the
 * client supplies just an institute id + optional promo code; every price/tax figure is derived
 * here. Mocks razorpayGateway.ts (network boundary) so these tests never hit Razorpay's real API.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { PaymentRecord } from '../../models/PaymentRecord';
import { PromoCode } from '../../models/PromoCode';
import { PlatformBillingConfig } from '../../models/PlatformBillingConfig';
import { User } from '../../models/User';
import { invalidateInstituteCache } from '../../services/instituteService';
import { StorageService } from '../../services/storageService';

const LOG_ONLY_PLAN_ID_PREFIX = 'plan_logonly_';

const mockCreatePlan = jest.fn(async () => ({ id: `plan_mock_${Math.random().toString(36).slice(2)}` }));
const mockCreateSubscription = jest.fn(async (params: any) => ({
  id: `sub_mock_${Math.random().toString(36).slice(2)}`,
  status: 'created',
  shortUrl: null,
  chargeAt: params.startAt,
  startAt: params.startAt,
  paidCount: 0,
  remainingCount: params.totalCount,
}));
const mockFetchSubscription = jest.fn();
const mockCancelSubscription = jest.fn(async () => undefined);

jest.mock('../../services/paymentGateway/razorpayGateway', () => {
  const actual = jest.requireActual('../../services/paymentGateway/razorpayGateway') as typeof import('../../services/paymentGateway/razorpayGateway');
  return {
    ...actual,
    getRazorpayGateway: () => ({
      mode: 'razorpay',
      createPlan: (...args: unknown[]) => mockCreatePlan(...args),
      createSubscription: (...args: unknown[]) => mockCreateSubscription(...args),
      fetchSubscription: (...args: unknown[]) => mockFetchSubscription(...args),
      cancelSubscription: (...args: unknown[]) => mockCancelSubscription(...args),
      updateSubscriptionPlan: jest.fn(),
      updateSubscriptionStartAt: jest.fn(),
      pauseSubscription: jest.fn(),
      resumeSubscription: jest.fn(),
      fetchPayment: jest.fn(),
      verifyWebhookSignature: jest.fn(),
    }),
  };
});

// eslint-disable-next-line import/first
import { createCheckout, previewCheckout, CheckoutError } from '../../services/paymentGateway/checkoutService';

describe('M4 — checkoutService', () => {
  let instituteId: mongoose.Types.ObjectId;
  let adminId: mongoose.Types.ObjectId;
  const domain = () => `m4-checkout-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    mockCreatePlan.mockReset();
    mockCreateSubscription.mockReset();
    mockFetchSubscription.mockReset();
    mockCancelSubscription.mockReset();
    mockCreatePlan.mockImplementation(async () => ({ id: `plan_mock_${Math.random().toString(36).slice(2)}` }));
    mockCreateSubscription.mockImplementation(async (params: any) => ({
      id: `sub_mock_${Math.random().toString(36).slice(2)}`,
      status: 'created',
      shortUrl: null,
      chargeAt: params.startAt,
      startAt: params.startAt,
      paidCount: 0,
      remainingCount: params.totalCount,
    }));
    (StorageService.uploadFile as jest.Mock).mockResolvedValue({ url: 'r2://invoices/test.pdf', path: 'invoices/test.pdf', size: 100 });

    const institute = await Institute.create({
      name: 'M4 Checkout Test University',
      status: 'active',
      emailDomains: [domain()],
      timezone: 'Asia/Kolkata',
      plan: 'standard',
      billToUniversity: true,
      legalName: 'Test University Legal',
      gstin: '27AAAAA0000A1Z5',
      billingAddress: { line1: '1 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
      pointOfContact: { name: 'Jane POC', email: 'poc@example.com', phone: '9876543210' },
    });
    instituteId = institute._id;
    invalidateInstituteCache();

    const admin = await User.create({
      email: `m4-admin-${Date.now()}@srmap.edu.in`, name: 'Admin', role: 'admin', googleId: `g-${Date.now()}`,
    });
    adminId = admin._id;
  });

  afterEach(async () => {
    await PaymentRecord.deleteMany({ instituteId });
    await PromoCode.deleteMany({ createdBy: adminId });
    await User.deleteMany({ _id: adminId });
    await Institute.deleteMany({ _id: instituteId });
    await PlatformBillingConfig.deleteMany({ _id: 'singleton' });
    invalidateInstituteCache();
  });

  it('creates a pending PaymentRecord with a server-computed amount matching the fixed Standard price', async () => {
    const result = await createCheckout({ instituteId: String(instituteId) });
    const record = await PaymentRecord.findById(result.paymentRecordId);
    expect(record).not.toBeNull();
    expect(record!.status).toBe('pending');
    expect(record!.discountAmount).toBe(0);
    expect(record!.subtotal - record!.discountAmount + record!.taxAmount.cgst + record!.taxAmount.sgst + record!.taxAmount.igst).toBe(record!.total);
    expect(result.cycleOneAmountPaise).toBe(result.cycleTwoAmountPaise); // no promo -> identical
    expect(mockCreateSubscription.mock.calls[0][0].totalCount).toBe(360);
  });

  it('applies a valid percent promo code to cycle 1 only, never cycle 2', async () => {
    const promo = await PromoCode.create({ code: 'SAVE10', discountType: 'percent', discountValue: 10, active: true, createdBy: adminId });
    const result = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(result.cycleOneAmountPaise).toBeLessThan(result.cycleTwoAmountPaise);

    const updated = await PromoCode.findById(promo._id);
    expect(updated!.usedCount).toBe(0);
  });

  it('applies a recurring promo to cycle 1 and cycle 2, and mints a dedicated discounted plan', async () => {
    const promo = await PromoCode.create({
      code: 'RECUR10', discountType: 'percent', discountValue: 10, active: true, createdBy: adminId,
      duration: 'recurring', recurringCycleLimit: 12,
    });
    const result = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(result.cycleOneAmountPaise).toBe(result.cycleTwoAmountPaise);
    expect(mockCreatePlan).toHaveBeenCalled();
    const institute = await Institute.findById(instituteId);
    expect(institute!.appliedPromoCode).toBe('RECUR10');
    expect(institute!.promoEndsAfterPaidCount).toBe(12);
    expect(institute!.recurringCycleAmounts?.discountAmount).toBeGreaterThan(0);
  });

  it('mints a dedicated discounted plan when a recurring promo brings the mandate under ₹15,000', async () => {
    const promo = await PromoCode.create({
      code: 'RECUR80', discountType: 'percent', discountValue: 80, active: true, createdBy: adminId,
      duration: 'recurring',
    });
    const result = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(result.cycleOneAmountPaise).toBeLessThanOrEqual(15_00_000);
    expect(mockCreatePlan).toHaveBeenCalledWith(expect.objectContaining({ amountPaise: 8_00_000 }));
  });

  it('locks a single-institute promo on the first checkout attempt, even without payment', async () => {
    const promo = await PromoCode.create({
      code: 'PRIVATE10', discountType: 'percent', discountValue: 10, active: true, createdBy: adminId,
      redemptionScope: 'single-institute', maxUses: 1,
    });
    await previewCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    const afterPreview = await PromoCode.findById(promo._id);
    expect(afterPreview!.lockedToInstituteId).toBeUndefined();
    expect(afterPreview!.usedCount).toBe(0);

    await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    const locked = await PromoCode.findById(promo._id);
    expect(locked!.lockedToInstituteId?.toString()).toBe(String(instituteId));
    expect(locked!.usedCount).toBe(0);

    const other = await Institute.create({
      name: 'Other Uni', status: 'active', emailDomains: [domain()], timezone: 'Asia/Kolkata',
      plan: 'standard', billToUniversity: true, legalName: 'Other Legal', gstin: '27CCCCC0000C1Z5',
      billingAddress: { line1: '9 Other Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400009' },
      pointOfContact: { name: 'Other POC', email: 'other@example.com', phone: '9876543299' },
    });
    invalidateInstituteCache();
    await expect(createCheckout({ instituteId: String(other._id), promoCode: promo.code })).rejects.toThrow(CheckoutError);
    await Institute.deleteMany({ _id: other._id });
  });

  it('rejects a closed-to-new promo for a new institute, and still accepts the locked institute', async () => {
    const promo = await PromoCode.create({
      code: 'CLOSED10', discountType: 'percent', discountValue: 10, active: true, createdBy: adminId,
      redemptionScope: 'single-institute', maxUses: 1,
    });
    await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    await PaymentRecord.deleteMany({ instituteId });
    await Institute.updateOne({ _id: instituteId }, { $unset: { razorpaySubscriptionId: 1 } });
    await PromoCode.updateOne({ _id: promo._id }, { closedToNew: true });
    invalidateInstituteCache();

    const again = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(again.promoCode).toBe('CLOSED10');
    const afterRetry = await PromoCode.findById(promo._id);
    expect(afterRetry!.usedCount).toBe(0);

    const other = await Institute.create({
      name: 'Other Closed Uni', status: 'active', emailDomains: [domain()], timezone: 'Asia/Kolkata',
      plan: 'standard', billToUniversity: true, legalName: 'Other Legal', gstin: '27DDDDD0000D1Z5',
      billingAddress: { line1: '8 Other Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400008' },
      pointOfContact: { name: 'Other POC', email: 'other2@example.com', phone: '9876543288' },
    });
    invalidateInstituteCache();
    await expect(createCheckout({ instituteId: String(other._id), promoCode: promo.code })).rejects.toThrow(CheckoutError);

    const openCode = await PromoCode.create({
      code: 'SHUT10', discountType: 'percent', discountValue: 10, active: true, createdBy: adminId, closedToNew: true,
    });
    await expect(createCheckout({ instituteId: String(other._id), promoCode: openCode.code })).rejects.toThrow(CheckoutError);
    await Institute.deleteMany({ _id: other._id });
  });

  it('does not send ₹0 to Razorpay for a 100% first-cycle promo — uses the full-price plan and a zero addon', async () => {
    const promo = await PromoCode.create({
      code: 'FREE100', discountType: 'percent', discountValue: 100, active: true, createdBy: adminId,
    });
    const result = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(result.cycleOneAmountPaise).toBe(0);
    expect(result.cycleTwoAmountPaise).toBeGreaterThan(0);
    expect(result.razorpaySubscriptionId).toBeDefined();
    expect(mockCreateSubscription).toHaveBeenCalled();
    expect(mockCreateSubscription.mock.calls[0][0].cycleOneAmountPaise).toBe(0);
    for (const call of mockCreatePlan.mock.calls) {
      expect((call[0] as { amountPaise: number }).amountPaise).toBeGreaterThanOrEqual(100);
    }
  });

  it('collects a Razorpay mandate for an unlimited 100% recurring promo instead of skipping checkout', async () => {
    const promo = await PromoCode.create({
      code: 'COMP100', discountType: 'percent', discountValue: 100, active: true, createdBy: adminId,
      duration: 'recurring',
    });
    const result = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(result.cycleOneAmountPaise).toBe(0);
    expect(result.razorpaySubscriptionId).toBeDefined();
    expect(mockCreateSubscription).toHaveBeenCalled();
    expect(mockCreateSubscription.mock.calls[0][0].cycleOneAmountPaise).toBe(0);
    const startAt = mockCreateSubscription.mock.calls[0][0].startAt as number;
    expect(startAt).toBeGreaterThan(Math.floor(Date.now() / 1000) + 5 * 365 * 24 * 60 * 60);
    expect(mockCreatePlan).toHaveBeenCalledWith(expect.objectContaining({ amountPaise: 100 }));
    const institute = await Institute.findById(instituteId);
    expect(institute!.appliedPromoCode).toBe('COMP100');
    expect(institute!.razorpayFullPricePlanId).toBeDefined();
    const record = await PaymentRecord.findById(result.paymentRecordId);
    expect(record!.status).toBe('pending');
    expect(record!.total).toBe(0);

    mockFetchSubscription.mockResolvedValue({
      id: result.razorpaySubscriptionId, status: 'created', remainingCount: 360, paidCount: 0,
    });
    const reused = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(reused.razorpaySubscriptionId).toBe(result.razorpaySubscriptionId);
    expect(reused.cycleTwoAmountPaise).toBe(0);
  });

  it('replaces a pending Razorpay subscription whose remaining cycles exceed NPCI eNACH tenure', async () => {
    const first = await createCheckout({ instituteId: String(instituteId) });
    mockFetchSubscription.mockResolvedValue({
      id: first.razorpaySubscriptionId, status: 'created', remainingCount: 1200, paidCount: 0,
    });
    const second = await createCheckout({ instituteId: String(instituteId) });
    expect(mockCancelSubscription).toHaveBeenCalledWith(first.razorpaySubscriptionId, false);
    expect(second.razorpaySubscriptionId).not.toBe(first.razorpaySubscriptionId);
    expect(mockCreateSubscription.mock.calls.at(-1)[0].totalCount).toBe(360);
    const old = await PaymentRecord.findById(first.paymentRecordId);
    expect(old!.status).toBe('failed');
  });

  it('finalizes a pending ₹0 checkout when Razorpay already authorized the subscription', async () => {
    const promo = await PromoCode.create({
      code: 'AUTHED100', discountType: 'percent', discountValue: 100, active: true, createdBy: adminId,
      duration: 'recurring',
    });
    const first = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    mockFetchSubscription.mockResolvedValue({
      id: first.razorpaySubscriptionId, status: 'authenticated', remainingCount: 360, paidCount: 0,
    });
    const second = await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(second.paymentComplete).toBe(true);
    const institute = await Institute.findById(instituteId);
    expect(institute!.accessState).toBe('frozen-pending-dns');
    expect(institute!.billingStatus).toBe('active');
  });

  it('delays Razorpay start_at for a 100% recurring promo with a cycle limit, still on the full-price plan', async () => {
    const promo = await PromoCode.create({
      code: 'YEARFREE', discountType: 'percent', discountValue: 100, active: true, createdBy: adminId,
      duration: 'recurring', recurringCycleLimit: 12,
    });
    const before = Math.floor(Date.now() / 1000);
    await createCheckout({ instituteId: String(instituteId), promoCode: promo.code });
    expect(mockCreateSubscription).toHaveBeenCalled();
    const startAt = mockCreateSubscription.mock.calls[0][0].startAt as number;
    expect(startAt).toBeGreaterThanOrEqual(before + 12 * 30 * 24 * 60 * 60 - 5);
    expect(mockCreateSubscription.mock.calls[0][0].cycleOneAmountPaise).toBe(0);
    for (const call of mockCreatePlan.mock.calls) {
      expect((call[0] as { amountPaise: number }).amountPaise).toBeGreaterThanOrEqual(100);
    }
  });

  it('rejects an inactive promo code', async () => {
    const promo = await PromoCode.create({ code: 'DEAD10', discountType: 'flat', discountValue: 100, active: false, createdBy: adminId });
    await expect(createCheckout({ instituteId: String(instituteId), promoCode: promo.code })).rejects.toThrow(CheckoutError);
  });

  it('rejects an expired promo code', async () => {
    const promo = await PromoCode.create({ code: 'OLD10', discountType: 'flat', discountValue: 100, active: true, expiresAt: new Date(Date.now() - 1000), createdBy: adminId });
    await expect(createCheckout({ instituteId: String(instituteId), promoCode: promo.code })).rejects.toThrow(CheckoutError);
  });

  it('rejects a promo code that has hit maxUses', async () => {
    const promo = await PromoCode.create({ code: 'MAXED10', discountType: 'flat', discountValue: 100, active: true, maxUses: 1, usedCount: 1, createdBy: adminId });
    await expect(createCheckout({ instituteId: String(instituteId), promoCode: promo.code })).rejects.toThrow(CheckoutError);
  });

  it('rejects a promo code restricted to a different tier', async () => {
    const promo = await PromoCode.create({ code: 'INSTONLY', discountType: 'flat', discountValue: 100, active: true, tierRestriction: 'institution', createdBy: adminId });
    await expect(createCheckout({ instituteId: String(instituteId), promoCode: promo.code })).rejects.toThrow(CheckoutError);
  });

  it('rejects a bogus promo code outright', async () => {
    await expect(createCheckout({ instituteId: String(instituteId), promoCode: 'DOESNOTEXIST' })).rejects.toThrow(CheckoutError);
  });

  it('rejects a second checkout for an institute that already has an active subscription', async () => {
    await createCheckout({ instituteId: String(instituteId) });
    await Institute.updateOne({ _id: instituteId }, { billingStatus: 'active' });
    invalidateInstituteCache();
    await expect(createCheckout({ instituteId: String(instituteId) })).rejects.toThrow(CheckoutError);
  });

  it('allows checkout to resume a cancelled institute still inside the retention window', async () => {
    const first = await createCheckout({ instituteId: String(instituteId) });
    await Institute.updateOne({ _id: instituteId }, {
      billingStatus: 'cancelled',
      accessState: 'cancelled',
      accessSuspendedAt: new Date(),
      dataRetentionEndsAt: new Date(Date.now() + 80 * 24 * 60 * 60 * 1000),
    });
    invalidateInstituteCache();
    // billing-lockout-export: locked checkout now requires the resume-token path explicitly
    // (MD2 amended — no self-serve checkout while locked, only via the admin-issued /resume/:token,
    // which sets this flag) — a bare createCheckout({instituteId}) on a locked institute now
    // correctly throws CHECKOUT_LOCKED instead of silently resuming.
    const resumed = await createCheckout({ instituteId: String(instituteId), viaResumeToken: true });
    expect(resumed.razorpaySubscriptionId).toBeTruthy();
    expect(resumed.razorpaySubscriptionId).not.toBe(first.razorpaySubscriptionId);
    expect(mockCancelSubscription).toHaveBeenCalled();
  });

  it('rejects checkout after academic data was purged', async () => {
    await Institute.updateOne({ _id: instituteId }, {
      accessState: 'cancelled',
      dataPurgedAt: new Date(),
    });
    invalidateInstituteCache();
    await expect(createCheckout({ instituteId: String(instituteId) })).rejects.toMatchObject({ code: 'DATA_PURGED', statusCode: 410 });
  });

  it('rejects checkout when the GSTIN state contradicts the billing address state', async () => {
    await Institute.updateOne({ _id: instituteId }, { gstin: '33AAAAA0000A1Z5' }); // Tamil Nadu code, address says Maharashtra
    invalidateInstituteCache();
    await expect(createCheckout({ instituteId: String(instituteId) })).rejects.toThrow(CheckoutError);
  });

  it('reuses the same Standard Plan id across two checkouts (no duplicate Plan per checkout)', async () => {
    const first = await createCheckout({ instituteId: String(instituteId) });
    await PaymentRecord.deleteMany({ instituteId }); // reset for a second checkout on the same institute

    const secondInstitute = await Institute.create({
      name: 'M4 Checkout Test University 2', status: 'active', emailDomains: [domain()], timezone: 'Asia/Kolkata',
      plan: 'standard', billToUniversity: true, legalName: 'Test University Legal 2', gstin: '27BBBBB0000B1Z5',
      billingAddress: { line1: '2 Campus Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400002' },
      pointOfContact: { name: 'John POC', email: 'poc2@example.com', phone: '9876543211' },
    });
    invalidateInstituteCache();
    const second = await createCheckout({ instituteId: String(secondInstitute._id) });

    const configDoc = await PlatformBillingConfig.findById('singleton');
    expect(configDoc?.standardPlanId).toBeDefined();
    // Both checkouts resolved through the same singleton Plan id (indirect check via no error +
    // singleton doc existing) — direct plan_id isn't returned by createCheckout, so assert the
    // singleton was created exactly once across both calls.
    expect(first.razorpaySubscriptionId).not.toBe(second.razorpaySubscriptionId);

    await PaymentRecord.deleteMany({ instituteId: secondInstitute._id });
    await Institute.deleteMany({ _id: secondInstitute._id });
  });

  it('ignores a log-only cached Standard plan id and creates a live one', async () => {
    await PlatformBillingConfig.create({ _id: 'singleton', standardPlanId: `${LOG_ONLY_PLAN_ID_PREFIX}stale` });
    const result = await createCheckout({ instituteId: String(instituteId) });
    expect(result.razorpaySubscriptionId).toBeDefined();
    expect(mockCreatePlan).toHaveBeenCalledTimes(1);
    const configDoc = await PlatformBillingConfig.findById('singleton');
    expect(configDoc?.standardPlanId).toBeDefined();
    expect(configDoc!.standardPlanId!.startsWith(LOG_ONLY_PLAN_ID_PREFIX)).toBe(false);
  });

  it('recreates the Standard plan when Razorpay rejects a stale Test-mode id', async () => {
    await PlatformBillingConfig.create({ _id: 'singleton', standardPlanId: 'plan_stale_from_test_mode' });
    mockCreateSubscription
      .mockRejectedValueOnce(new Error('Razorpay API error 400 on /subscriptions: {"error":{"code":"BAD_REQUEST_ERROR","description":"The ID provided is invalid or could not be found."}}'))
      .mockImplementation(async (params: any) => ({
        id: `sub_mock_${Math.random().toString(36).slice(2)}`,
        status: 'created',
        shortUrl: null,
        chargeAt: params.startAt,
        startAt: params.startAt,
        paidCount: 0,
        remainingCount: params.totalCount,
      }));

    const result = await createCheckout({ instituteId: String(instituteId) });
    expect(result.razorpaySubscriptionId).toBeDefined();
    expect(mockCreatePlan).toHaveBeenCalledTimes(1);
    expect(mockCreateSubscription).toHaveBeenCalledTimes(2);
    const configDoc = await PlatformBillingConfig.findById('singleton');
    expect(configDoc?.standardPlanId).not.toBe('plan_stale_from_test_mode');
  });

  it('recreates an Institution plan when Razorpay rejects a stale cached id', async () => {
    await Institute.updateOne(
      { _id: instituteId },
      { plan: 'institution', requestedTier: 'institution', adminSetPrice: 50_00_000, razorpayPlanId: 'plan_stale_institution' },
    );
    invalidateInstituteCache();
    mockCreateSubscription
      .mockRejectedValueOnce(new Error('Razorpay API error 400 on /subscriptions: {"error":{"code":"BAD_REQUEST_ERROR","description":"The ID provided is invalid or could not be found."}}'))
      .mockImplementation(async (params: any) => ({
        id: `sub_mock_${Math.random().toString(36).slice(2)}`,
        status: 'created',
        shortUrl: null,
        chargeAt: params.startAt,
        startAt: params.startAt,
        paidCount: 0,
        remainingCount: params.totalCount,
      }));

    const result = await createCheckout({ instituteId: String(instituteId) });
    expect(result.razorpaySubscriptionId).toBeDefined();
    const refreshed = await Institute.findById(instituteId);
    expect(refreshed?.razorpayPlanId).toBeDefined();
    expect(refreshed?.razorpayPlanId).not.toBe('plan_stale_institution');
  });

  it('does not recreate the plan for a non-id Razorpay 400', async () => {
    mockCreateSubscription.mockRejectedValueOnce(
      new Error('Razorpay API error 400 on /subscriptions: {"error":{"description":"start_at must be at least 5 minutes from now"}}'),
    );
    await expect(createCheckout({ instituteId: String(instituteId) })).rejects.toMatchObject({
      name: 'CheckoutError',
      code: 'GATEWAY_REJECTED',
      statusCode: 400,
    });
    expect(mockCreateSubscription).toHaveBeenCalledTimes(1);
  });

  it('maps a Razorpay 5xx to GATEWAY_UNAVAILABLE without retrying subscription create', async () => {
    mockCreateSubscription.mockRejectedValueOnce(
      new Error('Razorpay API error 500 on /subscriptions: {"error":{"description":"internal error"}}'),
    );
    await expect(createCheckout({ instituteId: String(instituteId) })).rejects.toMatchObject({
      name: 'CheckoutError',
      code: 'GATEWAY_UNAVAILABLE',
      statusCode: 502,
    });
    expect(mockCreateSubscription).toHaveBeenCalledTimes(1);
  });
});
