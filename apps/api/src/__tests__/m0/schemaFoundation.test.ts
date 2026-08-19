/**
 * M0 (MONETIZATION_PLAN.md): schema + role foundation. Pure additive-schema
 * verification — no behavior change, no route/service wiring yet (that's
 * M1+). Covers this phase's stated verification criteria:
 *  - a throwaway document can be created against each new/changed model with
 *    only required fields;
 *  - the pre-seeded legacy Institute (globalSetup.ts's TEST_INSTITUTE_ID,
 *    seeded pre-M0 with no monetization fields) leaves every new gating field
 *    (accessState, billingStatus, plan, seatLimit, requestedTier) unset — the
 *    grandfathering mechanism M1's per-request re-derivation depends on.
 *
 * Reuses the single global seed Institute (per globalSetup.ts's doc comment)
 * rather than creating/deleting Institute docs itself — every other suite in
 * this run relies on exactly one Institute existing for getSoleInstitute()'s
 * fallback, so this file must not touch that collection.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { User } from '../../models/User';
import { PromoCode } from '../../models/PromoCode';
import { InstitutePocEmailOtpVerification } from '../../models/InstitutePocEmailOtpVerification';
import { PaymentRecord } from '../../models/PaymentRecord';

describe('M0 — schema + role foundation', () => {
  const instituteId = new mongoose.Types.ObjectId(process.env.TEST_INSTITUTE_ID);

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      PromoCode.deleteMany({}),
      InstitutePocEmailOtpVerification.deleteMany({}),
      PaymentRecord.deleteMany({}),
    ]);
  });

  it('leaves the pre-existing (legacy) Institute doc with every monetization gating field unset (grandfathering)', async () => {
    const institute = await Institute.findById(instituteId);

    expect(institute).not.toBeNull();
    expect(institute!.accessState).toBeUndefined();
    expect(institute!.billingStatus).toBeUndefined();
    expect(institute!.plan).toBeUndefined();
    expect(institute!.seatLimit).toBeUndefined();
    expect(institute!.requestedTier).toBeUndefined();
  });

  it('creates a User with role institute-admin, scoped to an institute', async () => {
    const admin = await User.create({
      googleId: 'm0-institute-admin-google-id',
      email: 'poc@srmap.edu.in',
      role: 'institute-admin',
      instituteId,
    });

    expect(admin.role).toBe('institute-admin');
    expect(admin.instituteId?.toString()).toBe(instituteId.toString());
  });

  it('creates a PromoCode with only required fields, uppercase-normalized', async () => {
    const creator = await User.create({
      googleId: 'm0-promo-creator',
      email: 'promo-admin@srmap.edu.in',
      role: 'institute-admin',
      instituteId,
    });

    const promo = await PromoCode.create({
      code: 'launch20',
      discountType: 'percent',
      discountValue: 20,
      createdBy: creator._id,
    });

    expect(promo.code).toBe('LAUNCH20');
    expect(promo.active).toBe(true);
    expect(promo.usedCount).toBe(0);
    expect(promo.duration).toBe('first-cycle');
    expect(promo.redemptionScope).toBe('open');
    expect(promo.closedToNew).toBe(false);
  });

  it('creates an InstitutePocEmailOtpVerification with only required fields', async () => {
    const otp = await InstitutePocEmailOtpVerification.create({
      instituteId,
      email: 'poc@srmap.edu.in',
      codeHash: 'hash',
      codeSalt: 'salt',
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    expect(otp.attempts).toBe(0);
  });

  it('creates a PaymentRecord with only required fields', async () => {
    const record = await PaymentRecord.create({
      instituteId,
      subtotal: 35000,
      total: 35000,
      billedTo: 'university',
      payer: { name: 'Jane POC', email: 'poc@srmap.edu.in', mobile: '9876543210' },
      addressee: {
        legalName: 'Test University',
        gstin: '29ABCDE1234F1Z5',
        line1: 'Campus Road',
        city: 'Amaravati',
        state: 'Andhra Pradesh',
        pin: '522502',
      },
    });

    expect(record.status).toBe('pending');
    expect(record.discountAmount).toBe(0);
    expect(record.taxAmount.cgst).toBe(0);
  });
});
