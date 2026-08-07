import mongoose, { Document, Schema } from 'mongoose';

/**
 * Institute — the tenant record (GD7, G0). Every SystemConfig doc, and every
 * denormalized instituteId elsewhere, resolves back to one of these.
 * Auth-path resolution (checkUserAuthorization, Google OAuth callback) matches
 * an incoming email's domain against `emailDomains` for approved/active rows
 * only — pending/rejected/suspended institutes never resolve a login.
 */
export type InstituteStatus = 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';

export interface IIdFormat {
  prefix?: string;
  digitCount: number;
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
  expectedStudentCount?: number;
  expectedFacultyCount?: number;
  pointOfContact?: {
    name: string;
    email: string;
    phone?: string;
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
  prefix: { type: String, trim: true, maxlength: 20 },
  digitCount: { type: Number, required: true, min: 1, max: 30 },
  pattern: { type: String, required: true, trim: true, maxlength: 200 },
  example: { type: String, required: true, trim: true, maxlength: 50 },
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
  expectedStudentCount: {
    type: Number,
    min: 0,
  },
  expectedFacultyCount: {
    type: Number,
    min: 0,
  },
  pointOfContact: {
    name: { type: String, trim: true, maxlength: 200 },
    email: { type: String, trim: true, lowercase: true, maxlength: 200 },
    phone: { type: String, trim: true, maxlength: 30 },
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
