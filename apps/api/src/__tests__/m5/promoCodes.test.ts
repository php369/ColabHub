/**
 * M5 (docs/plan/MONETIZATION_PLAN.md) — global-admin promo-code management panel.
 * Verifies create/list/toggle-active + redemption reconstruction, plus that the whole surface is
 * admin-only (MD7-style exclusion — promo codes are a platform-wide pricing lever, not
 * per-institute data, so institute-admin gets zero access, not a scoped subset).
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { SystemConfig } from '../../models/SystemConfig';
import { PromoCode } from '../../models/PromoCode';
import { PaymentRecord } from '../../models/PaymentRecord';
import { generateAccessToken } from '../../services/jwtService';

describe('M5 — promo code management', () => {
  const app = createApp();
  let adminToken: string;
  let instituteAdminToken: string;
  let instituteId: mongoose.Types.ObjectId;
  const suffix = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  beforeAll(async () => {
    await connectDatabase();
    const admin = await User.create({
      name: 'M5 Global Admin', email: `m5-admin-${suffix()}@srmap.edu.in`,
      googleId: `g-m5-admin-${suffix()}`, role: 'admin',
    });
    adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });

    const testDomain = `m5-${suffix()}.example`;
    const institute = await Institute.create({
      name: 'M5 Test University', status: 'active', emailDomains: [testDomain], timezone: 'Asia/Kolkata',
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [testDomain] });
    const instAdmin = await User.create({
      name: 'M5 Institute Admin', email: `m5-inst-admin-${suffix()}@${testDomain}`,
      googleId: `g-m5-inst-admin-${suffix()}`, role: 'institute-admin', instituteId,
    });
    instituteAdminToken = generateAccessToken({ userId: instAdmin._id.toString(), email: instAdmin.email, name: instAdmin.name, role: 'institute-admin' as any });
  });

  afterAll(async () => {
    await User.deleteMany({ instituteId });
    await SystemConfig.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    await mongoose.connection.close();
  });

  afterEach(async () => {
    await PromoCode.deleteMany({ code: /^M5TEST/ });
    await PaymentRecord.deleteMany({ instituteId });
    await Institute.updateOne({ _id: instituteId }, { $unset: { appliedPromoCode: 1, promoEndsAfterPaidCount: 1, razorpaySubscriptionId: 1 } });
  });

  it('creates a percent promo code, rejecting a >100% value', async () => {
    const bad = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `M5TEST-${suffix()}`, discountType: 'percent', discountValue: 150 });
    expect(bad.status).toBe(400);

    const res = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `m5test-${suffix()}`, discountType: 'percent', discountValue: 20 });
    expect(res.status).toBe(201);
    expect(res.body.data.promoCode.code).toBe(res.body.data.promoCode.code.toUpperCase());
    expect(res.body.data.promoCode.discountValue).toBe(20);
    expect(res.body.data.promoCode.active).toBe(true);
    expect(res.body.data.promoCode.duration).toBe('first-cycle');
    expect(res.body.data.promoCode.redemptionScope).toBe('open');
    expect(res.body.data.promoCode.closedToNew).toBe(false);
  });

  it('creates a recurring single-institute promo, forcing maxUses to 1', async () => {
    const bad = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `M5TEST-${suffix()}`, discountType: 'percent', discountValue: 150 });
    expect(bad.status).toBe(400);

    const res = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `M5TEST-RECUR-${suffix()}`,
        discountType: 'percent',
        discountValue: 20,
        duration: 'recurring',
        redemptionScope: 'single-institute',
        recurringCycleLimit: 12,
      });
    expect(res.status).toBe(201);
    expect(res.body.data.promoCode.duration).toBe('recurring');
    expect(res.body.data.promoCode.redemptionScope).toBe('single-institute');
    expect(res.body.data.promoCode.maxUses).toBe(1);
    expect(res.body.data.promoCode.recurringCycleLimit).toBe(12);
  });

  it('rejects a cycle limit on a first-cycle-only code', async () => {
    const res = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `M5TEST-LIMIT-${suffix()}`,
        discountType: 'percent',
        discountValue: 10,
        duration: 'first-cycle',
        recurringCycleLimit: 12,
      });
    expect(res.status).toBe(400);
  });

  it('creates a flat promo code, converting rupees to integer paise', async () => {
    const res = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `M5TEST-FLAT-${suffix()}`, discountType: 'flat', discountValue: 500 });
    expect(res.status).toBe(201);
    expect(res.body.data.promoCode.discountValue).toBe(50000);
  });

  it('rejects a duplicate code with a clean 409', async () => {
    const code = `M5TEST-DUP-${suffix()}`;
    const first = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code, discountType: 'flat', discountValue: 100 });
    expect(first.status).toBe(201);

    const dupe = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: code.toLowerCase(), discountType: 'flat', discountValue: 100 });
    expect(dupe.status).toBe(409);
    expect(dupe.body.error.code).toBe('PROMO_CODE_EXISTS');
  });

  it('lists promo codes and supports close-to-new without ending live discounts, and revoke that does', async () => {
    const created = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `M5TEST-TOGGLE-${suffix()}`, discountType: 'flat', discountValue: 100, maxUses: 5, duration: 'recurring' });
    const id = created.body.data.promoCode._id;
    const code = created.body.data.promoCode.code;

    const list = await request(app).get('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data.promoCodes.some((p: any) => p._id === id)).toBe(true);

    await Institute.updateOne({ _id: instituteId }, { appliedPromoCode: code });

    const closed = await request(app).patch(`/api/v1/promo-codes/${id}`).set('Authorization', `Bearer ${adminToken}`).send({ closedToNew: true });
    expect(closed.status).toBe(200);
    expect(closed.body.data.promoCode.active).toBe(true);
    expect(closed.body.data.promoCode.closedToNew).toBe(true);
    const stillApplied = await Institute.findById(instituteId);
    expect(stillApplied!.appliedPromoCode).toBe(code);

    const revoked = await request(app).patch(`/api/v1/promo-codes/${id}`).set('Authorization', `Bearer ${adminToken}`).send({ active: false });
    expect(revoked.status).toBe(200);
    expect(revoked.body.data.promoCode.active).toBe(false);
    expect(revoked.body.data.promoCode.closedToNew).toBe(true);
    const stripped = await Institute.findById(instituteId);
    expect(stripped!.appliedPromoCode).toBeUndefined();

    const reopened = await request(app).patch(`/api/v1/promo-codes/${id}`).set('Authorization', `Bearer ${adminToken}`)
      .send({ active: true, closedToNew: false });
    expect(reopened.status).toBe(200);
    expect(reopened.body.data.promoCode.active).toBe(true);
    expect(reopened.body.data.promoCode.closedToNew).toBe(false);
    const notRestored = await Institute.findById(instituteId);
    expect(notRestored!.appliedPromoCode).toBeUndefined();
  });

  it('revoke marks unpaid pending checkouts as failed so they cannot complete at the discounted amount', async () => {
    const created = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `M5TEST-PENDING-${suffix()}`, discountType: 'percent', discountValue: 20 });
    const promo = created.body.data.promoCode;

    await PaymentRecord.create({
      instituteId, subtotal: 4000000, discountAmount: 800000, taxAmount: { cgst: 0, sgst: 0, igst: 576000 },
      total: 3776000, promoCodeUsed: promo.code, billedTo: 'individual' as const, status: 'pending',
      razorpaySubscriptionId: 'sub_pending_promo',
      payer: { name: 'Test Payer', email: 'payer@example.com', mobile: '9999999999' },
      addressee: { line1: 'Addr', city: 'City', state: 'State', pin: '000000' },
    });
    await Institute.updateOne({ _id: instituteId }, { razorpaySubscriptionId: 'sub_pending_promo' });

    const revoked = await request(app).patch(`/api/v1/promo-codes/${promo._id}`).set('Authorization', `Bearer ${adminToken}`).send({ active: false });
    expect(revoked.status).toBe(200);

    const pending = await PaymentRecord.findOne({ promoCodeUsed: promo.code });
    expect(pending!.status).toBe('failed');
    const institute = await Institute.findById(instituteId);
    expect(institute!.razorpaySubscriptionId).toBeUndefined();
  });

  it('reconstructs redemptions from successful PaymentRecords only, ignoring pending/failed', async () => {
    const created = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `M5TEST-REDEEM-${suffix()}`, discountType: 'flat', discountValue: 100 });
    const promo = created.body.data.promoCode;

    const paymentRecordBase = {
      instituteId, subtotal: 4000000, discountAmount: 10000, taxAmount: { cgst: 0, sgst: 0, igst: 720000 },
      total: 4710000, promoCodeUsed: promo.code, billedTo: 'individual' as const,
      payer: { name: 'Test Payer', email: 'payer@example.com', mobile: '9999999999' },
      addressee: { line1: 'Addr', city: 'City', state: 'State', pin: '000000' },
    };
    await PaymentRecord.create({ ...paymentRecordBase, status: 'success' });
    await PaymentRecord.create({ ...paymentRecordBase, status: 'pending' });

    const res = await request(app).get(`/api/v1/promo-codes/${promo._id}/redemptions`).set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.redemptions).toHaveLength(1);
    expect(res.body.data.redemptions[0].instituteName).toBe('M5 Test University');
    expect(res.body.data.redemptions[0].discountAmount).toBe(10000);
  });

  it('blocks an institute-admin from every promo-code route (admin-only, not MD7-widened)', async () => {
    const list = await request(app).get('/api/v1/promo-codes').set('Authorization', `Bearer ${instituteAdminToken}`);
    expect(list.status).toBe(403);

    const create = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${instituteAdminToken}`)
      .send({ code: `M5TEST-BLOCKED-${suffix()}`, discountType: 'flat', discountValue: 100 });
    expect(create.status).toBe(403);
  });

  it('rejects a redemption/toggle lookup for a nonexistent code with 404', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const toggle = await request(app).patch(`/api/v1/promo-codes/${fakeId}`).set('Authorization', `Bearer ${adminToken}`).send({ active: false });
    expect(toggle.status).toBe(404);
    const redemptions = await request(app).get(`/api/v1/promo-codes/${fakeId}/redemptions`).set('Authorization', `Bearer ${adminToken}`);
    expect(redemptions.status).toBe(404);
    const del = await request(app).delete(`/api/v1/promo-codes/${fakeId}`).set('Authorization', `Bearer ${adminToken}`);
    expect(del.status).toBe(404);
  });

  it('deletes an unused promo code but blocks deletion after a successful redemption', async () => {
    const unused = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `M5TEST-DELETE-${suffix()}`, discountType: 'flat', discountValue: 100 });
    const unusedId = unused.body.data.promoCode._id;

    const deleted = await request(app).delete(`/api/v1/promo-codes/${unusedId}`).set('Authorization', `Bearer ${adminToken}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.deleted).toBe(true);
    expect(await PromoCode.findById(unusedId)).toBeNull();

    const created = await request(app).post('/api/v1/promo-codes').set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `M5TEST-DELETE-BLOCK-${suffix()}`, discountType: 'flat', discountValue: 100 });
    const promo = created.body.data.promoCode;

    await PaymentRecord.create({
      instituteId, subtotal: 4000000, discountAmount: 10000, taxAmount: { cgst: 0, sgst: 0, igst: 720000 },
      total: 4710000, promoCodeUsed: promo.code, billedTo: 'individual' as const, status: 'success',
      payer: { name: 'Test Payer', email: 'payer@example.com', mobile: '9999999999' },
      addressee: { line1: 'Addr', city: 'City', state: 'State', pin: '000000' },
    });

    const blocked = await request(app).delete(`/api/v1/promo-codes/${promo._id}`).set('Authorization', `Bearer ${adminToken}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('PROMO_CODE_REDEEMED');
  });
});
