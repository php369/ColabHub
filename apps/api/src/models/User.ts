import mongoose, { Document, Schema } from 'mongoose';
import { invalidateAuthContext } from '../services/authContextCache';

/**
 * Base user roles (P1). Project-type membership is NOT a role: it resolves per-term
 * through Enrollment → TermTrack. Coordinator is a flag (isCoordinator), never its own
 * base role, optionally tied to one project type (D10) — historically faculty-only,
 * but MD14 lets institute-admin carry it too (dual-role, switchable dashboard; base
 * role stays 'institute-admin', never coerced — see roleService.ts). 'view-only' is
 * the deans/HODs role (D11). 'institute-admin' (M0/MD1): tenant-scoped admin, unlike
 * 'admin' which is cross-institute (GD8) — always carries an instituteId, exactly one
 * per institute enforced server-side (MD13, unaffected by MD14's coordinator flag).
 */
export type UserRole = 'student' | 'faculty' | 'admin' | 'view-only' | 'institute-admin';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  googleId: string;
  name?: string;
  email: string;
  role: UserRole;
  /** Tenant (G0/G1). Optional in the schema — admin is cross-institute by design (GD8) — but
   * required for every non-admin role via the pre-save check below. */
  instituteId?: mongoose.Types.ObjectId;
  firstName?: string;
  lastName?: string;
  gender?: 'Male' | 'Female' | 'Other';
  initial?: string; // For faculty: Prof. Dr. Mr. Ms.
  designation?: string; // For faculty: Prof, Associate Prof., Assistant prof, adhoc
  dateOfJoining?: Date;
  mobileNumber?: string;
  /** G13: set once an SMS OTP sent to mobileNumber (+ institute country code) is confirmed.
   * Any change to mobileNumber must reset this — see the pre-save hook below. */
  mobileVerified?: boolean;
  mobileVerifiedAt?: Date;
  specialisation?: string;
  departmentOther?: string; // For "others" option in department
  specialisationOther?: string; // For "others" option in specialisation
  studentId?: string; // Unique identifier for students (Registration Number)
  facultyId?: string; // Unique identifier for faculty (Employee ID)
  department?: string; // Department for all users
  /** Student's self-reported CGPA (0-10 scale). Optional, no backfill — set from the Profile page or an application submission. */
  cgpa?: number;
  /** D10: faculty coordinator flag. MD14: institute-admin can carry it too (dual-role,
   * switchable dashboard) — see services/adminService.ts's setCoordinatorFlag. Never
   * meaningful on student/view-only/admin. */
  isCoordinator?: boolean;
  /** D10: when set, coordinator powers are scoped to this project type; unset = global */
  coordinatorProjectTypeId?: mongoose.Types.ObjectId;
  /** Faculty cabin/office location, shown to students (P4 wires the UI) */
  cabinLocation?: string;

  lastSeen: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>({
  googleId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  name: {
    type: String,
    required: false,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    validate: {
      // SystemConfig-driven (D1/D2), institute-scoped (G0): regular function (not
      // an arrow fn) so `this` is the document being validated — reads instituteId
      // off it when set, otherwise isEmailAllowed falls back to domain resolution.
      // The global admin (config.ADMIN_EMAIL) is exempt — it carries no
      // instituteId (GD8) and its first-ever-login save must succeed even against
      // an empty DB where nothing resolves. See utils/globalAdmin.ts.
      validator: async function (this: IUser, email: string): Promise<boolean> {
        const { isGlobalAdminEmail } = await import('../utils/globalAdmin');
        if (isGlobalAdminEmail(email)) return true;
        const { isEmailAllowed } = await import('../services/systemConfigService');
        return isEmailAllowed(email, this.instituteId);
      },
      message: 'Email domain is not allowed for this portal'
    }
  },
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    index: true,
  },
  role: {
    type: String,
    enum: ['student', 'faculty', 'admin', 'view-only', 'institute-admin'],
    required: true,
    default: 'student'
  },
  firstName: {
    type: String,
    trim: true
  },
  lastName: {
    type: String,
    trim: true
  },
  gender: {
    type: String,
    enum: ['Male', 'Female', 'Other'],
    trim: true
  },
  initial: {
    type: String,
    enum: ['Prof.', 'Dr.', 'Mr.', 'Ms.'],
    trim: true
  },
  designation: {
    type: String,
    enum: ['Professor', 'Associate Professor', 'Assistant Professor', 'Ad-Hoc'],
    trim: true
  },
  dateOfJoining: {
    type: Date
  },
  mobileNumber: {
    type: String,
    trim: true,
    validate: {
      validator: (v: string) => /^\d{10}$/.test(v),
      message: 'Mobile number must be 10 digits'
    }
  },
  mobileVerified: {
    type: Boolean,
    default: false,
  },
  mobileVerifiedAt: {
    type: Date,
  },
  specialisation: {
    type: String,
    trim: true
  },
  departmentOther: {
    type: String,
    trim: true
  },
  specialisationOther: {
    type: String,
    trim: true
  },
  studentId: {
    // Uniqueness enforced by the compound index below (instituteId, studentId) —
    // not a global unique field anymore (G1: two institutes may reuse the same reg. no.).
    type: String,
    trim: true,
    validate: {
      // G3: format comes from the resolved institute's own studentIdFormat
      // (regular function, not arrow, so `this` is the document — same
      // pattern as the email validator above). No format configured on the
      // institute = no constraint here; this only covers direct-model saves
      // (creation, admin add-user, migration scripts) — routes/users.ts's
      // PATCH /me additionally validates explicitly, since findByIdAndUpdate
      // doesn't reliably give update validators sibling-field context.
      validator: async function (this: IUser, value: string): Promise<boolean> {
        if (!value || !this.instituteId) return true;
        const { getInstituteById, testIdFormat } = await import('../services/instituteService');
        const institute = await getInstituteById(this.instituteId.toString());
        return testIdFormat(value, institute?.studentIdFormat);
      },
      message: 'Registration number does not match the institute\'s configured format',
    },
  },
  facultyId: {
    // Uniqueness enforced by the compound index below (instituteId, facultyId).
    type: String,
    trim: true,
    validate: {
      validator: async function (this: IUser, value: string): Promise<boolean> {
        if (!value || !this.instituteId) return true;
        const { getInstituteById, testIdFormat } = await import('../services/instituteService');
        const institute = await getInstituteById(this.instituteId.toString());
        return testIdFormat(value, institute?.facultyIdFormat);
      },
      message: 'Employee ID does not match the institute\'s configured format',
    },
  },
  department: {
    type: String,
    trim: true
  },
  cgpa: {
    type: Number,
    min: 0,
    max: 10
  },
  isCoordinator: {
    type: Boolean,
    default: false
  },
  coordinatorProjectTypeId: {
    type: Schema.Types.ObjectId,
    ref: 'ProjectType'
  },
  cabinLocation: {
    type: String,
    trim: true,
    maxlength: 200
  },

  lastSeen: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    }
  }
});

// Indexes for performance (email already has unique index)
UserSchema.index({ role: 1, isCoordinator: 1 });
UserSchema.index({ department: 1 });
UserSchema.index({ lastSeen: -1 });

// G1: compound-unique, institute-scoped (was a global sparse-unique single-field
// index — two institutes may now legitimately reuse the same reg./employee no.).
// Partial (not sparse): a compound sparse index only excludes docs missing *every*
// indexed field, which would still collide same-institute users that both lack
// studentId — a partial filter on studentId's presence is what we actually want.
UserSchema.index(
  { instituteId: 1, studentId: 1 },
  { unique: true, partialFilterExpression: { studentId: { $exists: true } } }
);
UserSchema.index(
  { instituteId: 1, facultyId: 1 },
  { unique: true, partialFilterExpression: { facultyId: { $exists: true } } }
);

// G0: instituteId is required for every non-admin role (admin is cross-institute
// by design, GD8 — checkUserAuthorization grants it via config.ADMIN_EMAIL before
// any Institute resolution runs, so it can't be forced to carry one). Self-heals
// via the sole-institute fallback first — same pattern as Term's pre-validate
// hook — for any write path that creates a user without resolving one explicitly.
// G13: a changed mobile number invalidates any prior verification — the number
// that got verified is no longer the number on file. Skipped when mobileVerified
// itself is being set in the same save (mobileOtpService's verify path sets both
// together), so a legitimate verify-success write isn't immediately undone.
UserSchema.pre('save', function (next) {
  if (this.isModified('mobileNumber') && !this.isModified('mobileVerified')) {
    this.mobileVerified = false;
    this.mobileVerifiedAt = undefined;
  }
  next();
});

// Same reset, for the update-query path (routes/users.ts PATCH /me uses
// findByIdAndUpdate, which document middleware above never sees). Unlike the
// pre('save') hook, presence in $set isn't enough here: the onboarding
// modal's final submit re-sends mobileNumber unconditionally (even after the
// user already verified it a step earlier), so this must compare against
// what's actually stored, not just check the key exists.
UserSchema.pre('findOneAndUpdate', async function (next) {
  const update = this.getUpdate() as Record<string, any> | null;
  const setPart = update?.$set ?? update;
  if (setPart && 'mobileNumber' in setPart && !('mobileVerified' in setPart)) {
    const current = await this.model.findOne(this.getQuery()).select('mobileNumber').lean();
    if (!current || (current as any).mobileNumber !== setPart.mobileNumber) {
      // A plain `undefined` value gets silently dropped from a Mongoose
      // update object rather than clearing the field in MongoDB — $unset is
      // the only way to actually remove mobileVerifiedAt here, so it's added
      // directly on the update object (getUpdate() returns it by reference).
      this.set({ mobileVerified: false });
      const currentUpdate = this.getUpdate() as Record<string, any>;
      currentUpdate.$unset = { ...(currentUpdate.$unset ?? {}), mobileVerifiedAt: 1 };
    }
  }
  next();
});

UserSchema.pre('save', async function (next) {
  if (this.role !== 'admin' && !this.instituteId) {
    const { getSoleInstitute } = await import('../services/instituteService');
    const sole = await getSoleInstitute();
    if (sole) this.instituteId = sole._id;
  }
  if (this.role !== 'admin' && !this.instituteId) {
    return next(new Error('instituteId is required for non-admin users'));
  }
  next();
});

// Any user-doc save may change role/coordinator flags — drop the cached auth
// context (9B.1) so permission changes take effect immediately, not after 60s.
UserSchema.post('save', function () {
  invalidateAuthContext(this._id);
});
UserSchema.post('findOneAndUpdate', function (doc: { _id?: mongoose.Types.ObjectId } | null) {
  invalidateAuthContext(doc?._id);
});

export const User = mongoose.model<IUser>('User', UserSchema);
export default User;
