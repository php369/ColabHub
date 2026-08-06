import mongoose, { Document, Schema } from 'mongoose';
import { invalidateAuthContext } from '../services/authContextCache';
import { denormalizeInstituteId } from './plugins/denormalizeInstituteId';

export interface IGroup extends Document {
  _id: mongoose.Types.ObjectId;
  /** Denormalized from termId at save time (G1, GD6). */
  instituteId?: mongoose.Types.ObjectId;
  groupId: string; // Unique identifier
  groupNumber?: number; // Sequential group number assigned when approved
  groupCode: string; // 6-char alphanumeric
  groupName?: string;
  description?: string; // Group description
  avatarUrl?: string; // Group avatar/image URL
  leaderId: mongoose.Types.ObjectId; // Student who created the group
  members: mongoose.Types.ObjectId[]; // size rules come from the track's groupRules
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId; // TermTrack — owns project type, DOM and group rules
  status: 'forming' | 'complete' | 'applied' | 'approved' | 'frozen';
  /**
   * Per-group size-cap override granted via an approved GroupSizeExtensionRequest
   * (P3 item 6). When set, it replaces the track's groupRules.maxSize for all
   * join/merge checks on this group.
   */
  maxSizeOverride?: number;
  assignedProjectId?: mongoose.Types.ObjectId;
  assignedFacultyId?: mongoose.Types.ObjectId;
  // Aliases for compatibility
  projectId?: mongoose.Types.ObjectId;
  facultyId?: mongoose.Types.ObjectId;
  code?: string;
  memberIds?: mongoose.Types.ObjectId[];
  meetUrl?: string;
  calendarEventId?: string;
  draftProjects: mongoose.Types.ObjectId[]; // Projects selected but not yet submitted
  createdAt: Date;
  updatedAt: Date;
}

const GroupSchema = new Schema<IGroup>({
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    index: true,
  },
  groupId: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  groupNumber: {
    type: Number,
    sparse: true, // Allow multiple null values but unique non-null values
    unique: true
  },
  groupCode: {
    type: String,
    required: true,
    unique: true,
    length: 6,
    uppercase: true,
    validate: {
      validator: (code: string) => {
        // Validate 6-char alphanumeric code
        const validChars = /^[A-Z0-9]{6}$/;
        return validChars.test(code);
      },
      message: 'Code must be 6 alphanumeric characters'
    }
  },
  groupName: {
    type: String,
    trim: true,
    maxlength: 100
  },
  description: {
    type: String,
    trim: true,
    maxlength: 500
  },
  avatarUrl: {
    type: String,
    trim: true
  },
  leaderId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  members: [{
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }],
  termId: {
    type: Schema.Types.ObjectId,
    ref: 'Term',
    required: true
  },
  trackId: {
    type: Schema.Types.ObjectId,
    ref: 'TermTrack',
    required: true
  },
  status: {
    type: String,
    enum: ['forming', 'complete', 'applied', 'approved', 'frozen'],
    required: true,
    default: 'forming'
  },
  maxSizeOverride: {
    type: Number,
    min: 1,
    max: 50
  },
  assignedProjectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project'
  },
  assignedFacultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  meetUrl: {
    type: String,
    validate: {
      validator: (url: string) => !url || url.startsWith('https://meet.google.com/'),
      message: 'Meet URL must be a valid Google Meet link'
    }
  },
  calendarEventId: {
    type: String,
    trim: true
  },
  draftProjects: [{
    type: Schema.Types.ObjectId,
    ref: 'Project',
    default: []
  }]
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    }
  }
});

// Indexes for performance optimization
GroupSchema.index({ leaderId: 1 }); // Find groups by leader
GroupSchema.index({ members: 1 }); // Find groups by member
GroupSchema.index({ termId: 1, trackId: 1 }); // Groups by term/track
GroupSchema.index({ createdAt: -1 }); // Recent groups

// Structural check only — min/max size rules live in the track's groupRules and are
// enforced by the service layer against the group's TermTrack.
GroupSchema.pre('save', function (next) {
  if (this.members.length < 1) {
    next(new Error('Group must have at least one member'));
  } else {
    next();
  }
});

// Virtual properties for compatibility
GroupSchema.virtual('projectId').get(function () {
  return this.assignedProjectId;
});

GroupSchema.virtual('facultyId').get(function () {
  return this.assignedFacultyId;
});

GroupSchema.virtual('code').get(function () {
  return this.groupCode;
});

GroupSchema.virtual('memberIds').get(function () {
  return this.members;
});

// Additional indexes for performance
GroupSchema.index({ status: 1, trackId: 1 });

// Leadership changes must drop the leader's cached auth context (9B.1) so
// leader-only actions unlock immediately instead of after the 60s TTL.
// Covers creation + any save (leader transfer) and findByIdAndDelete
// (dissolution — every dissolve site uses it).
GroupSchema.post('save', function () {
  invalidateAuthContext(this.leaderId);
});
GroupSchema.post('findOneAndDelete', function (doc: { leaderId?: mongoose.Types.ObjectId } | null) {
  invalidateAuthContext(doc?.leaderId);
});

denormalizeInstituteId(GroupSchema);

export const Group = mongoose.model<IGroup>('Group', GroupSchema);
export default Group;