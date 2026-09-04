/**
 * MD5 (MONETIZATION_PLAN.md): the two tiers' numbers, in one place so M6
 * (Razorpay checkout wiring) reads the same constant instead of a second
 * hardcoded literal drifting from this one.
 */
export const STANDARD_MONTHLY_PRICE_INR = 600000;
export const STANDARD_SEAT_CAP = 3000;
/** Institution-tier enrollments must request strictly more than STANDARD_SEAT_CAP. */
export const INSTITUTION_SEAT_MIN = STANDARD_SEAT_CAP + 1;
/** Sanity ceiling — blocks joke / overflow values on the public form. */
export const INSTITUTION_SEAT_MAX = 1_000_000;

export interface PricingTier {
  id: 'standard' | 'institution';
  name: string;
  priceLabel: string;
  priceSuffix?: string;
  seatLabel: string;
  tagline: string;
  popular?: boolean;
  /** Enrolment-focused CTA label — the conversion goal is an enrolled
   * institution, so each tier names the commitment it actually asks for. */
  ctaLabel: string;
}

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'standard',
    name: 'Standard',
    priceLabel: `₹${STANDARD_MONTHLY_PRICE_INR.toLocaleString('en-IN')}`,
    priceSuffix: '/semester + GST',
    seatLabel: `Up to ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats`,
    tagline: 'For one department, cohort, or academic year.',
    ctaLabel: 'Start a pilot',
  },
  {
    id: 'institution',
    name: 'Institution',
    priceLabel: 'Custom',
    seatLabel: `Beyond ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats`,
    tagline: 'Every department, every programme, priced on seat count.',
    popular: true,
    ctaLabel: 'Enrol your institution',
  },
];

/**
 * Seat copy for checkout and the billing portal. Prefers an explicit cap
 * (Standard's 3,000, or a later owner-set Institution cap), then the
 * Institution wizard's expected range, then the public tier labels.
 */
export function formatPlanSeatLabel(opts: {
  plan?: 'standard' | 'institution' | null;
  seatLimit?: number;
  expectedStudentCount?: { min: number; max: number };
}): string {
  const { plan, seatLimit, expectedStudentCount } = opts;
  if (typeof seatLimit === 'number' && seatLimit > 0) {
    return `Up to ${seatLimit.toLocaleString('en-IN')} seats`;
  }
  if (plan === 'standard') {
    return `Up to ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats`;
  }
  if (expectedStudentCount && (expectedStudentCount.min > 0 || expectedStudentCount.max > 0)) {
    const min = expectedStudentCount.min;
    const max = expectedStudentCount.max;
    if (min && max && min !== max) {
      return `${min.toLocaleString('en-IN')}–${max.toLocaleString('en-IN')} seats`;
    }
    const n = max || min;
    return `${n.toLocaleString('en-IN')} seats`;
  }
  if (plan === 'institution') {
    return `Beyond ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats`;
  }
  return `Up to ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats`;
}

/**
 * Both tiers ship the identical product — seats are the only axis, so the
 * feature set is stated once here instead of being duplicated inside each
 * tier card (where two identical bullet lists read as a mistake and cost
 * the reader a needless comparison).
 */
export const PRICING_INCLUDED: string[] = [
  'Role-based access for every user type',
  'The full project lifecycle — proposals to grade release',
  'Meetings, minutes, and assessment records',
  'In-app and email notifications',
  'DNS-verified institutional domain',
  'Dedicated onboarding and priority support',
  'A full audit trail on every record change',
  'Export your data at any time',
];
