import mongoose, { Document, Schema } from 'mongoose';

/**
 * Institute — the tenant record (GD7, G0). Every SystemConfig doc, and every
 * denormalized instituteId elsewhere, resolves back to one of these.
 * Auth-path resolution (checkUserAuthorization, Google OAuth callback) matches
 * an incoming email's domain against `emailDomains` for approved/active rows
 * only — pending/rejected/suspended institutes never resolve a login.
 */
export type InstituteStatus = 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';

/**
 * Mask-based ID format (replaces an earlier prefix+digitCount shape that could
 * only express "optional literal prefix, then N digits" — real institution IDs
 * interleave letters and digits in any order). `mask` is a small template
 * language: `#` = any digit, `@` = any letter, `*` = any digit-or-letter,
 * any other character is a literal that must appear exactly as typed (e.g.
 * a separating hyphen) — `#`/`@`/`*` themselves can therefore never appear as
 * literals in a mask (no real-world ID uses them). The mask's length IS the
 * ID's length — no separate digitCount field. `pattern` is always
 * server-derived from `mask` via `buildIdFormatPattern()`
 * (instituteService.ts), never client-supplied.
 */
export interface IIdFormat {
  mask: string;
  pattern: string;
  example: string;
}

/** MD12: structured postal address — `state` is required because it drives CGST/SGST vs. IGST.
 * `country` is optional at the schema level (added after real documents/invoices already existed
 * without it — see the `IdFormatSchema` precedent below); the onboarding/billing forms send it and
 * readers fall back to 'India' for un-backfilled records (GST logic is India-only regardless). */
export interface IBillingAddress {
  line1: string;
  line2?: string;
  city: string;
  /** Optional — GST REG-01's own field set separates District from City/Town/Village since they
   * diverge outside metros (e.g. Unjha town, Mahesana district). Never autofilled. */
  district?: string;
  state: string;
  pin: string;
  country?: string;
}

/** M0/MD5: Standard is the fixed self-serve tier; Institution is custom-priced, admin-mediated. */
export type InstitutePlan = 'standard' | 'institution';

/**
 * M0/MD2: drives the payment/DNS/access state machine (MONETIZATION_PLAN.md's spine).
 * Deliberately left with NO schema default — a missing/unset field on an existing
 * (legacy, pre-monetization) institute must be distinguishable from an explicit
 * value so the enforcement point (M1) can grandfather it in as 'active' without a
 * migration. Never set a Mongoose `default` here.
 */
export type InstituteAccessState = 'frozen-pending-dns' | 'active' | 'overdue' | 'suspended-non-payment' | 'cancelled';

/** M0/MD4: mirrors accessState's billing-relevant subset; M4 owns all transitions. */
export type InstituteBillingStatus = 'none' | 'active' | 'failed' | 'suspended' | 'cancelled';

/** Billing-portal (M3.1) card snapshot — captured from `payment.entity.card` on every successful
 * charge (see webhookService.ts's handleSubscriptionCharged), never fetched live: Razorpay has no
 * "current card on a subscription" endpoint distinct from payment history, and a card changed via
 * the Checkout.js `subscription_card_change` flow on an *active* subscription triggers no
 * immediate charge (that auto-charge behavior is `pending`-state-only) — so this snapshot is only
 * ever as fresh as the institute's most recent successful cycle charge, by design. */
export interface ICardOnFile {
  /** Razorpay payment method — card, upi, emandate, netbanking, wallet, … */
  method?: string;
  /** eNACH auth rail — netbanking, debitcard, aadhaar, physical (from Razorpay token). */
  authType?: string;
  last4?: string;
  network?: string;
  type?: string;
  expiryMonth?: number;
  expiryYear?: number;
  vpa?: string;
  bank?: string;
  wallet?: string;
}

export interface IInstitute extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  shortName?: string;
  status: InstituteStatus;
  /** Domains used both for auth-path tenant resolution and SystemConfig's own allow-list seed. Globally unique across institutes — a domain resolves to exactly one tenant. */
  emailDomains: string[];
  website?: string;
  logoUrl?: string;
  timezone: string;
  /** Rough planning range, not a precise count — institutions rarely know an exact figure at enrollment time. */
  expectedStudentCount?: { min: number; max: number };
  expectedFacultyCount?: { min: number; max: number };
  pointOfContact?: {
    name: string;
    email: string;
    phone?: string;
    /** G13/enrollment-form SMS OTP: set once this phone number is confirmed. */
    phoneVerified?: boolean;
    /** M2/MD10: set once this email address is confirmed via InstitutePocEmailOtpVerification. */
    emailVerified?: boolean;
  };
  studentIdFormat?: IIdFormat;
  facultyIdFormat?: IIdFormat;
  /** G13: country calling code (e.g. "+91") prepended to User.mobileNumber to form the
   * E.164 address SMS OTP sends to. Submitted by the institute's own point of
   * contact (G2's onboarding form) — never a hardcoded default. */
  mobileCountryCode?: string;
  /** Unique unguessable token for the shareable public enrollment-request link (G2). */
  enrollmentToken?: string;
  /**
   * GD12/G14: optional, admin-toggled at generate-link time (not editable after — the
   * token/challenge is generated alongside it). When true, `approve` is server-side blocked
   * until every domain in `emailDomains` has a matching `_colabhub-verify.<domain>` TXT
   * record. Defaults false so existing/low-volume manual-vetting enrollment stays unchanged.
   */
  requireDnsVerification: boolean;
  /** Random token the POC must publish as a TXT record value. Generated only when requireDnsVerification is true. */
  dnsVerificationToken?: string;
  /** Set once every domain currently in emailDomains has a verified entry in dnsVerifications — a convenience/display timestamp, never the enforcement authority (see dnsVerifications). */
  dnsVerifiedAt?: Date;
  /**
   * Per-domain verification state, keyed by domain string (not a positional array parallel
   * to emailDomains, which would drift). Monotonic: a domain only ever moves
   * unverified -> verified, never back — a transient DNS failure on re-check must not
   * clear a previously-verified domain.
   */
  dnsVerifications?: { domain: string; verifiedAt: Date }[];
  /**
   * Admin-entered at link-generation time (G2): who the admin actually sent
   * this specific link to, and via which address. Bookkeeping only — not
   * enforced against the submitted `pointOfContact`, but surfaced side-by-side
   * on the admin review UI so a mismatch (someone other than the intended
   * recipient submitted the form) is visible before approval, not silent.
   */
  expectedContactEmail?: string;
  submittedAt?: Date;
  approvedAt?: Date;
  approvedBy?: mongoose.Types.ObjectId;
  rejectionReason?: string;

  // --- Monetization (M0/MD2-MD6/MD12) ---
  /** Tier chosen/assigned. Unset for pre-monetization (legacy) institutes and institutes not yet through onboarding. */
  plan?: InstitutePlan;
  /** MD6 seat cap (Standard tier). No hardcoded default here — the 3,000 figure is MD5 config, applied by the service layer at enrollment time, not baked into the schema. */
  seatLimit?: number;
  /** MD3: tier requested on the onboarding form, before an Institution-tier deal is priced. */
  requestedTier?: InstitutePlan;
  /** MD3/MD5: Institution-tier only — manually set by the platform owner, never self-serve.
   * Integer paise (smallest currency unit), same unit as every PaymentRecord amount field. */
  adminSetPrice?: number;
  /** M4: Institution-tier only — the Razorpay Plan created server-side (POST /v1/plans) at
   * `adminSetPrice`, once, at approve-for-payment time. Standard tier shares one reusable
   * fixed-price Plan instead (not stored per-institute). When a recurring promo is applied this
   * may point at a discounted Plan; `razorpayFullPricePlanId` keeps the undiscounted id to revert to. */
  razorpayPlanId?: string;
  /** Undiscounted Plan id to restore when a recurring promo ends or is deactivated. */
  razorpayFullPricePlanId?: string;
  /** Recurring promo currently baked into the subscription Plan / cycle-2+ invoices. */
  appliedPromoCode?: string;
  /** Inclusive paid_count after which the recurring promo must stop (unset = until deactivated). */
  promoEndsAfterPaidCount?: number;
  /**
   * Stable 8-char public invoice prefix for this institute (e.g. KVV4TUR8). Assigned on first
   * invoice and never reused. Display/filename form is `{invoiceCode}-{seq}` → Invoice-KVV4TUR8-0001.
   */
  invoiceCode?: string;
  /** Per-institute invoice sequence; `$inc`'d atomically when an invoice number is reserved. */
  invoiceSequence?: number;
  /** M4: the cycle-2-onward tax breakdown, computed at checkout (and recomputed if billing
   * address or an applied recurring promo changes). Integer paise. `discountAmount` is 0 when
   * no recurring promo applies — older documents omit it and readers treat that as 0. */
  recurringCycleAmounts?: { subtotal: number; discountAmount?: number; cgst: number; sgst: number; igst: number; total: number };
  /** MD2 state-machine field. No default — see IInstituteAccessState doc above. */
  accessState?: InstituteAccessState;
  /** M4-owned billing status; no default, mirrors accessState's no-default reasoning. */
  billingStatus?: InstituteBillingStatus;
  razorpaySubscriptionId?: string;
  razorpayCustomerId?: string;
  paymentMethodStatus?: string;
  nextBillingDate?: Date;
  /** MD4: set when a charge fails; drives the overdue -> suspended-non-payment transition. */
  gracePeriodEndsAt?: Date;
  /** When portal access was withdrawn (grace expiry or cycle-end cancel). Starts the 1-month retain. */
  accessSuspendedAt?: Date;
  /** Academic data is grant-exportable / resumable until this instant; then we purge. */
  dataRetentionEndsAt?: Date;
  /** Institute-admin billing desk (request resume/export) closes at this instant. */
  billingDeskEndsAt?: Date;
  resumeRequestedAt?: Date;
  exportRequestedAt?: Date;
  exportGrantExpiresAt?: Date;
  /** Replacement Razorpay sub created during honor period, not yet Autopay-authorized. */
  continuationSubscriptionId?: string;
  /** First plan charge of the replacement sub (start_at). Kept until that charge lands. */
  continuationStartsAt?: Date;
  formerRazorpaySubscriptionIds?: string[];
  /** Dedupes the last-7-days access-ending notice against this nextBillingDate. */
  cycleEndWarnedFor?: Date;
  firstActivatedAt?: Date;
  /** Set once academic data has been deleted after the retention window. Invoices stay. */
  dataPurgedAt?: Date;
  /** Platform-admin issued resume checkout token (public /resume/:token). */
  resumeToken?: string;
  resumeTokenExpiresAt?: Date;
  /** Dedupes the week-before renewal reminder against this nextBillingDate. */
  upcomingRenewalRemindedFor?: Date;
  /** MD12 reimbursement checkbox: true = invoice addressed to the university (legalName/gstin/billingAddress required), false = addressed to payerAddress. */
  billToUniversity?: boolean;
  legalName?: string;
  /** 15-char GSTIN, regex-validated; mandatory when billToUniversity is true (service-layer conditional, not expressible in Mongoose). */
  gstin?: string;
  billingAddress?: IBillingAddress;
  /** MD12 opt-out path: the individual payer's own address, used when billToUniversity is false. */
  payerAddress?: IBillingAddress;
  /** True while a cycle-end cancellation is scheduled. Cleared when they authorize a replacement Autopay. */
  cancelAtCycleEnd?: boolean;
  /** Why cycle-end cancel was scheduled — selects the access-ended email when Razorpay fires cancelled. */
  cancelReason?: 'dns-unverified' | 'payment-method-removed' | 'user-requested';
  /**
   * MD17–MD19: a scheduled/in-flight tier change. Separate from every honor-period field on
   * purpose (see PendingReplacementSchema). Cleared on swap, on undo, or on auto-abort.
   */
  pendingReplacement?: {
    kind: 'plan-change';
    direction: 'upgrade' | 'downgrade';
    targetPlan: 'standard' | 'institution';
    effectiveMode: 'immediate' | 'cycle-end';
    /** Institution (upgrade) only — owner-set at approval. Integer paise. */
    targetPricePaise?: number;
    /** Downgrade: STANDARD_SEAT_CAP. Upgrade: owner-set (> STANDARD_SEAT_CAP). */
    targetSeatLimit?: number;
    /** Razorpay Plan the replacement sub runs on (Institution upgrade → per-institute Plan). */
    targetRazorpayPlanId?: string;
    /** The replacement Razorpay subscription id, once created. */
    newSubscriptionId?: string;
    /** Delta-form (upgrade): ranges Standard onboarding never collected. */
    expectedStudentCount?: { min: number; max: number };
    expectedFacultyCount?: { min: number; max: number };
    note?: string;
    requestedAt: Date;
    /** Institution upgrade: platform-owner priced + approved. */
    approvedAt?: Date;
    /** Customer authorized the replacement mandate (Autopay). */
    authorizedAt?: Date;
    /** Set once the old sub has been cancel-scheduled on Razorpay (cycle-end prep). */
    oldSubCancelScheduledAt?: Date;
  };
  cardOnFile?: ICardOnFile;

  createdAt: Date;
  updatedAt: Date;
}

const IdFormatSchema = new Schema<IIdFormat>({
  // NOT required at the DB level, unlike the TS interface (which describes
  // the intended steady state): a document written before this migration
  // (e.g. SRM-AP, pre-mask) still has `pattern`/`example` in the old shape
  // and no `mask` yet. Requiring it here would fail every unrelated save on
  // that institute (mobile-country-code PATCH, approve, ...) until
  // migrate-id-format-to-mask.ts runs. testIdFormat only ever reads
  // `pattern`, so validation behavior is unaffected either way.
  mask: {
    type: String,
    trim: true,
    minlength: 1,
    maxlength: 30,
    validate: {
      validator: (v: string) => !v || !/\s/.test(v),
      message: 'Mask cannot contain whitespace',
    },
  },
  pattern: { type: String, required: true, trim: true, maxlength: 200 },
  example: { type: String, required: true, trim: true, maxlength: 50 },
}, { _id: false });

const CountRangeSchema = new Schema<{ min: number; max: number }>({
  min: { type: Number, required: true, min: 0 },
  max: { type: Number, required: true, min: 0 },
}, { _id: false });

CountRangeSchema.pre('validate', function (next) {
  if (this.max < this.min) {
    this.invalidate('max', 'max must be greater than or equal to min');
  }
  next();
});

/**
 * MD17–MD19: a scheduled or in-flight tier change (Standard ↔ Institution). Deliberately its
 * own sub-document, NOT `continuationSubscriptionId` / `cancelAtCycleEnd` / any honor-period
 * predicate — a plan change keeps full `active` access and must stay invisible to
 * `isHonorPeriod` / `isContinuationPendingAuth`, or `POST /billing/checkout` would mint a
 * third subscription off it. `newSubscriptionId` is the sole replacement-sub pointer;
 * `findInstituteBySubscription` matches it explicitly.
 */
const PendingReplacementSchema = new Schema<NonNullable<IInstitute['pendingReplacement']>>({
  kind: { type: String, enum: ['plan-change'], required: true },
  direction: { type: String, enum: ['upgrade', 'downgrade'], required: true },
  targetPlan: { type: String, enum: ['standard', 'institution'], required: true },
  effectiveMode: { type: String, enum: ['immediate', 'cycle-end'], required: true },
  targetPricePaise: {
    type: Number,
    min: 0,
    validate: { validator: (v: number) => v == null || Number.isInteger(v), message: 'targetPricePaise must be an integer (paise)' },
  },
  targetSeatLimit: { type: Number, min: 1 },
  targetRazorpayPlanId: { type: String, trim: true, maxlength: 200 },
  newSubscriptionId: { type: String, trim: true, maxlength: 200 },
  expectedStudentCount: { type: CountRangeSchema },
  expectedFacultyCount: { type: CountRangeSchema },
  note: { type: String, trim: true, maxlength: 2000 },
  requestedAt: { type: Date, required: true },
  approvedAt: { type: Date },
  authorizedAt: { type: Date },
  oldSubCancelScheduledAt: { type: Date },
}, { _id: false });

const DnsVerificationSchema = new Schema<{ domain: string; verifiedAt: Date }>({
  domain: { type: String, trim: true, lowercase: true, required: true },
  verifiedAt: { type: Date, required: true },
}, { _id: false });

// MD12: shared shape for both billingAddress (university) and payerAddress (individual
// opt-out) — state is required on both since it's one side of the CGST/SGST-vs-IGST check.
const BillingAddressSchema = new Schema<IBillingAddress>({
  line1: { type: String, required: true, trim: true, maxlength: 300 },
  line2: { type: String, trim: true, maxlength: 300 },
  district: { type: String, trim: true, maxlength: 100 },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  state: { type: String, required: true, trim: true, maxlength: 100 },
  pin: { type: String, required: true, trim: true, maxlength: 12 },
  country: { type: String, trim: true, maxlength: 100 },
}, { _id: false });

const InstituteSchema = new Schema<IInstitute>({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200,
  },
  shortName: {
    type: String,
    trim: true,
    maxlength: 50,
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'active', 'suspended'],
    required: true,
    default: 'pending',
  },
  emailDomains: {
    type: [String],
    default: [],
    set: (domains: string[]) => domains.map(d => d.trim().toLowerCase()),
    validate: {
      validator: (domains: string[]) => domains.every(d => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d)),
      message: 'emailDomains must contain valid domain names',
    },
  },
  website: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  logoUrl: {
    type: String,
    trim: true,
    maxlength: 2000,
  },
  timezone: {
    type: String,
    required: true,
    trim: true,
    default: 'Asia/Kolkata',
    maxlength: 100,
  },
  expectedStudentCount: { type: CountRangeSchema },
  expectedFacultyCount: { type: CountRangeSchema },
  pointOfContact: {
    name: { type: String, trim: true, maxlength: 200 },
    email: { type: String, trim: true, lowercase: true, maxlength: 200 },
    phone: { type: String, trim: true, maxlength: 30 },
    phoneVerified: { type: Boolean, default: false },
    emailVerified: { type: Boolean, default: false },
  },
  studentIdFormat: { type: IdFormatSchema },
  facultyIdFormat: { type: IdFormatSchema },
  mobileCountryCode: {
    type: String,
    trim: true,
    maxlength: 5,
    validate: {
      validator: (v: string) => /^\+\d{1,4}$/.test(v),
      message: 'Mobile country code must look like "+91"',
    },
  },
  enrollmentToken: {
    type: String,
    trim: true,
  },
  requireDnsVerification: {
    type: Boolean,
    required: true,
    default: false,
  },
  dnsVerificationToken: {
    type: String,
    trim: true,
  },
  dnsVerifiedAt: { type: Date },
  dnsVerifications: {
    type: [DnsVerificationSchema],
    default: [],
  },
  expectedContactEmail: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: 200,
  },
  submittedAt: { type: Date },
  approvedAt: { type: Date },
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  rejectionReason: { type: String, trim: true, maxlength: 1000 },

  // --- Monetization (M0) — no `default` on accessState/billingStatus/plan/seatLimit/
  // requestedTier: an unset value must stay distinguishable from an explicit one so M1's
  // per-request re-derivation can grandfather legacy institutes into 'active' (plan line 170).
  plan: { type: String, enum: ['standard', 'institution'] },
  seatLimit: { type: Number, min: 0 },
  requestedTier: { type: String, enum: ['standard', 'institution'] },
  adminSetPrice: {
    type: Number,
    min: 0,
    validate: { validator: Number.isInteger, message: 'adminSetPrice must be an integer (paise)' },
  },
  razorpayPlanId: { type: String, trim: true, maxlength: 200 },
  razorpayFullPricePlanId: { type: String, trim: true, maxlength: 200 },
  appliedPromoCode: { type: String, trim: true, uppercase: true, maxlength: 40 },
  promoEndsAfterPaidCount: { type: Number, min: 1, max: 1200 },
  recurringCycleAmounts: {
    subtotal: { type: Number, min: 0 },
    discountAmount: { type: Number, min: 0 },
    cgst: { type: Number, min: 0 },
    sgst: { type: Number, min: 0 },
    igst: { type: Number, min: 0 },
    total: { type: Number, min: 0 },
  },
  accessState: { type: String, enum: ['frozen-pending-dns', 'active', 'overdue', 'suspended-non-payment', 'cancelled'] },
  billingStatus: { type: String, enum: ['none', 'active', 'failed', 'suspended', 'cancelled'] },
  razorpaySubscriptionId: { type: String, trim: true, maxlength: 200 },
  razorpayCustomerId: { type: String, trim: true, maxlength: 200 },
  paymentMethodStatus: { type: String, trim: true, maxlength: 100 },
  nextBillingDate: { type: Date },
  gracePeriodEndsAt: { type: Date },
  accessSuspendedAt: { type: Date },
  dataRetentionEndsAt: { type: Date },
  dataPurgedAt: { type: Date },
  resumeToken: { type: String, trim: true, maxlength: 80, unique: true, sparse: true },
  resumeTokenExpiresAt: { type: Date },
  billingDeskEndsAt: { type: Date },
  resumeRequestedAt: { type: Date },
  exportRequestedAt: { type: Date },
  exportGrantExpiresAt: { type: Date },
  continuationSubscriptionId: { type: String, trim: true, maxlength: 200 },
  continuationStartsAt: { type: Date },
  formerRazorpaySubscriptionIds: [{ type: String, trim: true, maxlength: 200 }],
  cycleEndWarnedFor: { type: Date },
  firstActivatedAt: { type: Date },
  upcomingRenewalRemindedFor: { type: Date },
  billToUniversity: { type: Boolean },
  legalName: { type: String, trim: true, maxlength: 200 },
  gstin: {
    type: String,
    trim: true,
    uppercase: true,
    maxlength: 15,
    validate: {
      // 15-char GSTIN format: 2-digit state code, 10-char PAN, entity code, 'Z', checksum.
      validator: (v: string) => !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(v),
      message: 'GSTIN must be a valid 15-character GSTIN',
    },
  },
  billingAddress: { type: BillingAddressSchema },
  payerAddress: { type: BillingAddressSchema },
  cancelAtCycleEnd: { type: Boolean },
  cancelReason: {
    type: String,
    enum: ['dns-unverified', 'payment-method-removed', 'user-requested'],
  },
  pendingReplacement: { type: PendingReplacementSchema },
  invoiceCode: {
    type: String,
    trim: true,
    uppercase: true,
    minlength: 8,
    maxlength: 8,
    match: [/^[A-Z0-9]{8}$/, 'invoiceCode must be 8 alphanumeric characters'],
  },
  invoiceSequence: { type: Number, min: 0, default: 0 },
  cardOnFile: {
    method: { type: String, trim: true, maxlength: 20 },
    authType: { type: String, trim: true, maxlength: 20 },
    last4: { type: String, trim: true, maxlength: 4 },
    network: { type: String, trim: true, maxlength: 40 },
    type: { type: String, trim: true, maxlength: 20 },
    expiryMonth: { type: Number, min: 1, max: 12 },
    expiryYear: { type: Number, min: 2000, max: 2100 },
    vpa: { type: String, trim: true, maxlength: 100 },
    bank: { type: String, trim: true, maxlength: 80 },
    wallet: { type: String, trim: true, maxlength: 40 },
  },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

// A domain resolves to exactly one tenant — enforced at the DB level, not just app logic.
// Partial (not sparse): G2 creates pending-status rows with emailDomains still `[]` (domains
// arrive later via the public enrollment form) — an empty array is present, not missing, so a
// plain sparse index would still key it and collide on the second pending institute. The partial
// filter only indexes docs whose array actually has an element.
InstituteSchema.index(
  { emailDomains: 1 },
  { unique: true, partialFilterExpression: { 'emailDomains.0': { $exists: true } } }
);
InstituteSchema.index({ status: 1 });
InstituteSchema.index({ enrollmentToken: 1 }, { unique: true, sparse: true });
InstituteSchema.index(
  { invoiceCode: 1 },
  { unique: true, sparse: true }
);

export const Institute = mongoose.model<IInstitute>('Institute', InstituteSchema);
export default Institute;
