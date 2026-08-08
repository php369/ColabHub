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
    /** G13/enrollment-form WhatsApp OTP: set once this phone number is confirmed. */
    phoneVerified?: boolean;
  };
  studentIdFormat?: IIdFormat;
  facultyIdFormat?: IIdFormat;
  /** G13: country calling code (e.g. "+91") prepended to User.mobileNumber to form the
   * E.164 address WhatsApp OTP sends to. Submitted by the institute's own point of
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

const DnsVerificationSchema = new Schema<{ domain: string; verifiedAt: Date }>({
  domain: { type: String, trim: true, lowercase: true, required: true },
  verifiedAt: { type: Date, required: true },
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

export const Institute = mongoose.model<IInstitute>('Institute', InstituteSchema);
export default Institute;
