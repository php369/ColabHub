/**
 * MD5 (MONETIZATION_PLAN.md): the two tiers' numbers, in one place so M6
 * (Razorpay checkout wiring) reads the same constant instead of a second
 * hardcoded literal drifting from this one.
 */
export const STANDARD_MONTHLY_PRICE_INR = 40000;
export const STANDARD_SEAT_CAP = 3000;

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
    priceSuffix: '/month + GST',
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
