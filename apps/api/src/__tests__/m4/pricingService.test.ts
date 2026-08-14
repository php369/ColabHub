/**
 * M4 — server-side pricing/tax math (docs/plan/MONETIZATION_PLAN.md).
 * Pure functions, no DB — covers the paise/tax-split identity the PaymentRecord schema also
 * enforces, and the GSTIN-state cross-check MD12 requires at form time.
 */
import {
  computeTax,
  computeDiscount,
  computeCycleAmounts,
  gstinStateCode,
  gstinMatchesStateName,
  GST_RATE_PERCENT,
} from '../../services/paymentGateway/pricingService';

describe('M4 — pricingService', () => {
  describe('computeTax', () => {
    it('splits CGST/SGST evenly (same state) and keeps the identity exact', () => {
      const subtotal = 40_00_000; // ₹40,000
      const result = computeTax(subtotal, true);
      expect(result.igst).toBe(0);
      expect(result.cgst + result.sgst).toBe(Math.round(subtotal * GST_RATE_PERCENT / 100));
      expect(subtotal + result.cgst + result.sgst + result.igst).toBe(result.total);
    });

    it('routes to IGST for a different-state addressee', () => {
      const subtotal = 40_00_000;
      const result = computeTax(subtotal, false);
      expect(result.cgst).toBe(0);
      expect(result.sgst).toBe(0);
      expect(result.igst).toBe(Math.round(subtotal * GST_RATE_PERCENT / 100));
    });

    it('holds the identity exactly for an odd-paise subtotal (rounding edge case)', () => {
      const subtotal = 33_333; // deliberately odd
      const result = computeTax(subtotal, true);
      expect(subtotal + result.cgst + result.sgst + result.igst).toBe(result.total);
      expect(Number.isInteger(result.cgst)).toBe(true);
      expect(Number.isInteger(result.sgst)).toBe(true);
    });
  });

  describe('computeDiscount', () => {
    it('computes a flat discount verbatim', () => {
      expect(computeDiscount(40_00_000, { discountType: 'flat', discountValue: 5_00_000 })).toBe(5_00_000);
    });

    it('floors a percent discount', () => {
      // 10% of 40,00,001 = 400000.1 -> floored to 400000
      expect(computeDiscount(40_00_001, { discountType: 'percent', discountValue: 10 })).toBe(4_00_000);
    });

    it('clamps a discount that would exceed the subtotal', () => {
      expect(computeDiscount(1000, { discountType: 'flat', discountValue: 999_999 })).toBe(1000);
    });

    it('returns 0 with no promo', () => {
      expect(computeDiscount(40_00_000, undefined)).toBe(0);
    });
  });

  describe('computeCycleAmounts', () => {
    it('never lets subtotal - discount + tax drift from total', () => {
      const cases = [
        computeCycleAmounts(40_00_000, true, { discountType: 'percent', discountValue: 33 }),
        computeCycleAmounts(40_00_000, false, { discountType: 'flat', discountValue: 12_345 }),
        computeCycleAmounts(1, true, undefined),
        computeCycleAmounts(7, false, { discountType: 'percent', discountValue: 100 }),
      ];
      for (const c of cases) {
        expect(c.subtotal - c.discountAmount + c.taxAmount.cgst + c.taxAmount.sgst + c.taxAmount.igst).toBe(c.total);
      }
    });

    it('cycle-2+ (no promo) is strictly the full-price total', () => {
      const withPromo = computeCycleAmounts(40_00_000, true, { discountType: 'flat', discountValue: 10_00_000 });
      const withoutPromo = computeCycleAmounts(40_00_000, true, undefined);
      expect(withoutPromo.total).toBeGreaterThan(withPromo.total);
      expect(withoutPromo.discountAmount).toBe(0);
    });
  });

  describe('GSTIN state helpers', () => {
    it('extracts the 2-digit state code', () => {
      expect(gstinStateCode('27AAAAA0000A1Z5')).toBe('27');
    });

    it('matches a GSTIN to its correct state name', () => {
      expect(gstinMatchesStateName('27AAAAA0000A1Z5', 'Maharashtra')).toBe(true);
      expect(gstinMatchesStateName('33AAAAA0000A1Z5', 'Tamil Nadu')).toBe(true);
    });

    it('rejects a GSTIN whose embedded state contradicts the typed address', () => {
      expect(gstinMatchesStateName('27AAAAA0000A1Z5', 'Tamil Nadu')).toBe(false);
    });

    it('is case/whitespace tolerant', () => {
      expect(gstinMatchesStateName('27AAAAA0000A1Z5', '  maharashtra ')).toBe(true);
    });

    it('treats legacy (28) and current (37) Andhra Pradesh codes as the same state', () => {
      expect(gstinMatchesStateName('28AAAAA0000A1Z5', 'Andhra Pradesh')).toBe(true);
      expect(gstinMatchesStateName('37AAAAA0000A1Z5', 'Andhra Pradesh')).toBe(true);
    });
  });
});
