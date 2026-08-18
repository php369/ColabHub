/**
 * M4: server-side pricing/tax math — the client never supplies a price, only an institute id and
 * an optional promo code; every amount here is computed from scratch. All money is integer paise.
 */

/** MD5: Standard tier's fixed self-serve price. Not institution-specific (a platform-wide pricing
 * decision, not a per-institute literal) — the one canonical source M2/M4/M6 all reference. */
export const STANDARD_TIER_MONTHLY_PRICE_PAISE = 40_00_000; // ₹40,000

/** MD5: Standard's seat cap. Institution-tier enrollments must request strictly more than this. */
export const STANDARD_SEAT_CAP = 3000;

/** Sanity ceiling on a self-declared Institution seat count — blocks joke / overflow values. */
export const INSTITUTION_SEAT_MAX = 1_000_000;

/** India's standard GST rate for SaaS/services. A national tax constant, not hardcoded
 * institution-specific data. */
export const GST_RATE_PERCENT = 18;

/** GST State Code → state/UT name (source: gst.gov.in state-code table). Both `28` (pre-2014
 * undivided Andhra Pradesh) and `37` (current Andhra Pradesh) map to the same normalized name so
 * either a legacy or a current GSTIN validates correctly against "Andhra Pradesh". */
export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
  '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
  '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '25': 'Daman & Diu', '26': 'Dadra & Nagar Haveli', '27': 'Maharashtra',
  '28': 'Andhra Pradesh', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep',
  '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};

function normalizeStateName(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z]/g, '');
}

export function gstinStateCode(gstin: string): string {
  return gstin.slice(0, 2);
}

/** MD12: a GSTIN's embedded state must match the typed billing-address state — the caller
 * surfaces a mismatch as an inline form error rather than accepting it silently. */
export function gstinMatchesStateName(gstin: string, stateName: string): boolean {
  const expected = GST_STATE_CODES[gstinStateCode(gstin)];
  if (!expected) return false;
  return normalizeStateName(expected) === normalizeStateName(stateName);
}

export interface TaxSplit {
  cgst: number;
  sgst: number;
  igst: number;
  /** subtotalAfterDiscount + cgst + sgst + igst */
  total: number;
}

/**
 * MD12: CGST+SGST when the addressee's state matches the provider's, IGST otherwise. Rounds the
 * *combined* tax once, then floors the CGST/SGST split off that integer — never rounds each half
 * independently — so `subtotalAfterDiscount + cgst + sgst + igst` always lands exactly on the
 * rounded total (PaymentRecord's schema-level invariant depends on this).
 */
export function computeTax(subtotalAfterDiscountPaise: number, sameState: boolean): TaxSplit {
  const combinedTax = Math.round(subtotalAfterDiscountPaise * GST_RATE_PERCENT / 100);
  if (sameState) {
    const cgst = Math.floor(combinedTax / 2);
    const sgst = combinedTax - cgst;
    return { cgst, sgst, igst: 0, total: subtotalAfterDiscountPaise + cgst + sgst };
  }
  return { cgst: 0, sgst: 0, igst: combinedTax, total: subtotalAfterDiscountPaise + combinedTax };
}

export interface DiscountInput {
  discountType: 'percent' | 'flat';
  discountValue: number;
}

/** Flat discounts are paise already; percent discounts are computed off the pre-discount subtotal
 * and floored (never round a discount up past what the code actually grants). Clamped to the
 * subtotal so a stacked/misconfigured code can never produce a negative payable amount. */
export function computeDiscount(subtotalPaise: number, promo: DiscountInput | undefined): number {
  if (!promo) return 0;
  const raw = promo.discountType === 'flat'
    ? promo.discountValue
    : Math.floor((subtotalPaise * promo.discountValue) / 100);
  return Math.min(raw, subtotalPaise);
}

export interface CycleAmounts {
  subtotal: number;
  discountAmount: number;
  taxAmount: TaxSplit;
  total: number;
}

/** Cycle 1 (promo-eligible, MD8) and cycle 2+ (always full price) computed from the same
 * subtotal/state inputs — the only difference is whether a promo discount is applied. */
export function computeCycleAmounts(subtotalPaise: number, sameState: boolean, promo?: DiscountInput): CycleAmounts {
  const discountAmount = computeDiscount(subtotalPaise, promo);
  const taxAmount = computeTax(subtotalPaise - discountAmount, sameState);
  return { subtotal: subtotalPaise, discountAmount, taxAmount, total: taxAmount.total };
}
