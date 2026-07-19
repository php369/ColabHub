import mongoose, { Document, Schema } from 'mongoose';
import { invalidateAuthContext } from '../services/authContextCache';

/**
 * Base user roles (P1). Project-type membership is NOT a role: it resolves per-term
 * through Enrollment → TermTrack. Coordinator is a faculty flag (isCoordinator),
 * optionally tied to one project type (D10). 'view-only' is the deans/HODs role (D11).
 */
export type UserRole = 'student' | 'faculty' | 'admin' | 'view-only';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  googleId: string;
  name?: string;
  email: string;
  role: UserRole;
  firstName?: string;
  lastName?: string;
  gender?: 'Male' | 'Female' | 'Other';
  initial?: string; // For faculty: Prof. Dr. Mr. Ms.
  designation?: string; // For faculty: Prof, Associate Prof., Assistant prof, adhoc
  dateOfJoining?: Date;
  mobileNumber?: string;
  specialisation?: string;
  departmentOther?: string; // For "others" option in department
  specialisationOther?: string; // For "others" option in specialisation
  studentId?: string; // Unique identifier for students (Registration Number)
  facultyId?: string; // Unique identifier for faculty (Employee ID)
  department?: string; // Department for all users
  isCoordinator?: boolean; // For faculty members (coordinator is also a faculty)
  /** D10: when set, coordinator powers are scoped to this project type; unset = global */
  coordinatorProjectTypeId?: mongoose.Types.ObjectId;
  /** Faculty cabin/office location, shown to students (P4 wires the UI) */
  cabinLocation?: string;
  /** Faculty digital signature image (storage object ref), attached to approved MoM PDFs (D13/item 28) */
  signatureUrl?: string;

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
      // SystemConfig-driven (D1/D2): allowed domains + explicit allowlist
      validator: async (email: string): Promise<boolean> => {
        const { isEmailAllowed } = await import('../services/systemConfigService');
        return isEmailAllowed(email);
      },
      message: 'Email domain is not allowed for this portal'
    }
  },
  role: {
    type: String,
    enum: ['student', 'faculty', 'admin', 'view-only'],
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
    type: String,
    sparse: true,
    unique: true,
    trim: true
  },
  facultyId: {
    type: String,
    sparse: true,
    unique: true,
    trim: true
  },
  department: {
    type: String,
    trim: true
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
  signatureUrl: {
    type: String,
    trim: true,
    maxlength: 2000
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
