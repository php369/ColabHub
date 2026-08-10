/**
 * MD5 (MONETIZATION_PLAN.md): the two tiers' numbers, in one place so M6
 * (Razorpay checkout wiring) reads the same constant instead of a second
 * hardcoded literal drifting from this one.
 */
export const STANDARD_MONTHLY_PRICE_INR = 35000;
export const STANDARD_SEAT_CAP = 3000;

export interface PricingRoleFeature {
  role: string;
  detail: string;
}

export interface PricingTier {
  id: 'standard' | 'institution';
  name: string;
  priceLabel: string;
  priceSuffix?: string;
  seatLabel: string;
  tagline: string;
  popular?: boolean;
  highlights: string[];
}

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'standard',
    name: 'Standard',
    priceLabel: `₹${STANDARD_MONTHLY_PRICE_INR.toLocaleString('en-IN')}`,
    priceSuffix: '/month + GST',
    seatLabel: `Up to ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats`,
    tagline: 'For a single institution running its project workflow end to end.',
    highlights: [
      'Every role included — student, faculty, coordinator, view-only',
      'Project lifecycle, meetings, assessments, and the research repository',
      'Email notifications and a full audit trail',
    ],
  },
  {
    id: 'institution',
    name: 'Institution',
    priceLabel: 'Custom pricing',
    seatLabel: 'Unlimited seats',
    tagline: 'For universities beyond 3,000 seats, with a dedicated rollout.',
    popular: true,
    highlights: [
      'Everything in Standard',
      'DNS-verified institutional domain',
      'Dedicated onboarding and priority support',
    ],
  },
];

/** Same six capability areas as the landing page's Features section, recast
 * by who uses them — keeps the pricing section's claims grounded in
 * capabilities that actually exist rather than inventing new ones. */
export const PRICING_ROLE_FEATURES: PricingRoleFeature[] = [
  { role: 'Student', detail: 'Apply to projects, submit deliverables, track assessments and meeting minutes.' },
  { role: 'Faculty', detail: 'Manage projects, mentor teams, run reviews, and grade submissions.' },
  { role: 'Coordinator', detail: 'Oversee tracks, manage panels, approve extensions, and release grades.' },
  { role: 'View-only', detail: 'Read-only performance and mark-distribution dashboards for stakeholders.' },
];
