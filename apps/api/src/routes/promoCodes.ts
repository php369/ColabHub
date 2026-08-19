import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { PromoCode } from '../models/PromoCode';
import { PaymentRecord } from '../models/PaymentRecord';
import { Institute } from '../models/Institute';
import { audit } from '../services/auditService';
import { endRecurringPromoForCode, cancelPendingCheckoutsForCode } from '../services/paymentGateway/promoRecurring';

/**
 * M5 (MONETIZATION_PLAN.md): global-admin-only promo-code management panel. Deliberately
 * `admin`-only — unlike most MD7-widened routes, promo codes are a platform-wide pricing lever,
 * not per-institute data, so institute-admin never gets a foothold here (same reasoning as
 * `terms.ts`'s `/project-types` staying admin-only).
 *
 * Redemption "viewing" (M5's own task list) isn't a separate ledger — MD8's `PromoCode.usedCount`
 * is the running total, and `GET /:id/redemptions` below reconstructs the actual per-institute list
 * from `PaymentRecord.promoCodeUsed` (MD11's own invoice ledger), since M4 never built a dedicated
 * redemption record on `Institute` (recorded as a deferred gap in that phase's evidence).
 */

const router = Router();

const createPromoCodeSchema = z.object({
  code: z.string().trim().min(1).max(40),
  discountType: z.enum(['percent', 'flat']),
  // Percent: a plain 1-100 number. Flat: rupees, converted to integer paise below — same
  // rupees-in/paise-stored convention as institutes.ts's `adminSetPriceRupees`.
  discountValue: z.number().positive(),
  maxUses: z.number().int().positive().optional(),
  expiresAt: z.string().trim().min(1).optional(),
  tierRestriction: z.enum(['standard', 'institution']).optional(),
  duration: z.enum(['first-cycle', 'recurring']).optional(),
  redemptionScope: z.enum(['open', 'single-institute']).optional(),
  recurringCycleLimit: z.number().int().min(1).max(1200).optional(),
}).refine((data) => data.discountType !== 'percent' || data.discountValue <= 100, {
  message: 'A percent discount cannot exceed 100',
  path: ['discountValue'],
}).refine((data) => data.duration !== 'recurring' || data.recurringCycleLimit === undefined || data.recurringCycleLimit >= 1, {
  message: 'Recurring cycle limit must be at least 1',
  path: ['recurringCycleLimit'],
}).refine((data) => data.duration === 'recurring' || data.recurringCycleLimit === undefined, {
  message: 'A cycle limit only applies to recurring promo codes',
  path: ['recurringCycleLimit'],
});

router.get('/', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  const codes = await PromoCode.find().sort({ createdAt: -1 });
  res.json({ success: true, data: { promoCodes: codes } });
}));

router.post('/', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = createPromoCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid promo code data', details: parsed.error.errors },
    });
  }
  const data = parsed.data;

  const expiresAt = data.expiresAt ? new Date(data.expiresAt) : undefined;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid expiry date' } });
  }

  const duration = data.duration ?? 'first-cycle';
  const redemptionScope = data.redemptionScope ?? 'open';
  const maxUses = redemptionScope === 'single-institute' ? 1 : data.maxUses;

  let promo;
  try {
    promo = await PromoCode.create({
      code: data.code,
      discountType: data.discountType,
      discountValue: data.discountType === 'flat' ? Math.round(data.discountValue * 100) : data.discountValue,
      maxUses,
      expiresAt,
      tierRestriction: data.tierRestriction,
      duration,
      redemptionScope,
      recurringCycleLimit: duration === 'recurring' ? data.recurringCycleLimit : undefined,
      createdBy: req.user!.id,
    });
  } catch (err: any) {
    // Uppercase-normalized `code` has a unique index (PromoCode.ts) — surface a clean 409
    // rather than a raw Mongo duplicate-key 500.
    if (err?.code === 11000) {
      return res.status(409).json({ success: false, error: { code: 'PROMO_CODE_EXISTS', message: 'A promo code with this code already exists' } });
    }
    throw err;
  }

  await audit({ req, action: 'promo-code.create', entity: 'PromoCode', entityId: promo._id, after: promo.toJSON() });

  res.status(201).json({ success: true, data: { promoCode: promo } });
}));

const patchPromoSchema = z.object({
  active: z.boolean().optional(),
  closedToNew: z.boolean().optional(),
}).refine((data) => data.active !== undefined || data.closedToNew !== undefined, {
  message: 'Nothing to update',
});

router.patch('/:id', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = patchPromoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: parsed.error.errors },
    });
  }
  const promo = await PromoCode.findById(req.params.id);
  if (!promo) {
    return res.status(404).json({ success: false, error: { code: 'PROMO_CODE_NOT_FOUND', message: 'Promo code not found' } });
  }
  const before = { active: promo.active, closedToNew: promo.closedToNew === true };
  if (typeof promo.closedToNew !== 'boolean') promo.closedToNew = false;

  if (parsed.data.active === false) {
    promo.active = false;
    promo.closedToNew = true;
  } else {
    if (parsed.data.active === true) promo.active = true;
    if (parsed.data.closedToNew !== undefined) promo.closedToNew = parsed.data.closedToNew;
  }
  await promo.save();

  if (before.active && !promo.active) {
    try {
      await cancelPendingCheckoutsForCode(promo.code);
    } catch {
      // Local pending rows are the source of truth; Razorpay cancel is best-effort.
    }
    try {
      await endRecurringPromoForCode(promo.code, 'promo-revoked');
    } catch {
      // Revoke must still succeed — Razorpay plan-swap is best-effort and already logged.
    }
  }

  await audit({
    req,
    action: 'promo-code.patch',
    entity: 'PromoCode',
    entityId: promo._id,
    before,
    after: { active: promo.active, closedToNew: promo.closedToNew },
  });

  res.json({ success: true, data: { promoCode: promo } });
}));

router.delete('/:id', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const promo = await PromoCode.findById(req.params.id);
  if (!promo) {
    return res.status(404).json({ success: false, error: { code: 'PROMO_CODE_NOT_FOUND', message: 'Promo code not found' } });
  }

  const redeemed = await PaymentRecord.exists({ promoCodeUsed: promo.code, status: 'success' });
  if (redeemed) {
    return res.status(409).json({
      success: false,
      error: { code: 'PROMO_CODE_REDEEMED', message: 'This promo code has been redeemed and cannot be deleted.' },
    });
  }

  const before = promo.toJSON();
  await promo.deleteOne();

  await audit({ req, action: 'promo-code.delete', entity: 'PromoCode', entityId: promo._id, before });

  res.json({ success: true, data: { deleted: true } });
}));

/**
 * Reconstructs redemptions from `PaymentRecord.promoCodeUsed` rather than trusting `usedCount`
 * alone — `usedCount` (MD8) increments at checkout *creation*, so an abandoned checkout inflates it
 * without a matching successful charge; this list only ever shows real, captured payments.
 */
router.get('/:id/redemptions', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const promo = await PromoCode.findById(req.params.id);
  if (!promo) {
    return res.status(404).json({ success: false, error: { code: 'PROMO_CODE_NOT_FOUND', message: 'Promo code not found' } });
  }

  const records = await PaymentRecord.find({ promoCodeUsed: promo.code, status: 'success' }).sort({ timestamp: -1 });
  const instituteIds = [...new Set(records.map((r) => r.instituteId.toString()))];
  const institutes = await Institute.find({ _id: { $in: instituteIds } }).select('name');
  const nameById = new Map(institutes.map((i) => [i._id.toString(), i.name]));

  const redemptions = records.map((r) => ({
    instituteId: r.instituteId,
    instituteName: nameById.get(r.instituteId.toString()) ?? 'Unknown institute',
    discountAmount: r.discountAmount,
    total: r.total,
    timestamp: r.timestamp,
  }));

  res.json({ success: true, data: { redemptions } });
}));

export default router;
