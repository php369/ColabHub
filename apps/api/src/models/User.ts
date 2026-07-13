import mongoose, { Document, Schema } from 'mongoose';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  googleId: string;
  name?: string;
  email: string;
  role: 'idp-student' | 'urop-student' | 'capstone-student' | 'faculty' | 'admin';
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
  isExternalEvaluator?: boolean; // For faculty members serving as external evaluators
  currentGroupId?: mongoose.Types.ObjectId; // Direct link to user's current group
  assignedProjectId?: mongoose.Types.ObjectId; // Direct link to assigned project (for both group and solo students)
  assignedFacultyId?: mongoose.Types.ObjectId; // Direct link to assigned faculty mentor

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
    enum: ['idp-student', 'urop-student', 'capstone-student', 'faculty', 'admin'],
    required: true,
    default: 'idp-student'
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
  isExternalEvaluator: {
    type: Boolean,
    default: false
  },
  currentGroupId: {
    type: Schema.Types.ObjectId,
    ref: 'Group'
  },
  assignedProjectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project'
  },
  assignedFacultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User'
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

export const User = mongoose.model<IUser>('User', UserSchema);
export default User;
