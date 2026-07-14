import mongoose, { Document, Schema } from 'mongoose';

/**
 * Enrollment — (userId, termId, trackId) membership that replaces role-encoded
 * project types and the old single-slot User.currentGroupId/assignedProjectId/
 * assignedFacultyId fields. A student's groups, projects and marks resolve
 * per-term through Enrollment → Group/Project. Created by the eligibility upload.
 */
export interface IEnrollment extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  status: 'active' | 'withdrawn' | 'completed';
  /**
   * Application-phase path choice (P3 split flow, item 8). Locked once chosen —
   * the only sanctioned transitions are the join/merge engine (e.g. solo→solo
   * team-up converts both to 'group') or the destructive "restart application".
   */
  applicationPath?: 'solo' | 'group';
  pathChosenAt?: Date;
  /** Current group within this enrollment's track (set when the student joins one) */
  groupId?: mongoose.Types.ObjectId;
  /** Assigned project within this enrollment's track (set on acceptance) */
  projectId?: mongoose.Types.ObjectId;
  /** Assigned faculty mentor within this enrollment's track */
  facultyId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const EnrollmentSchema = new Schema<IEnrollment>({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  termId: {
    type: Schema.Types.ObjectId,
    ref: 'Term',
    required: true,
  },
  trackId: {
    type: Schema.Types.ObjectId,
    ref: 'TermTrack',
    required: true,
  },
  status: {
    type: String,
    enum: ['active', 'withdrawn', 'completed'],
    required: true,
    default: 'active',
  },
  applicationPath: {
    type: String,
    enum: ['solo', 'group'],
  },
  pathChosenAt: {
    type: Date,
  },
  groupId: {
    type: Schema.Types.ObjectId,
    ref: 'Group',
  },
  projectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project',
  },
  facultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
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

EnrollmentSchema.index({ userId: 1, termId: 1, trackId: 1 }, { unique: true });
EnrollmentSchema.index({ termId: 1, trackId: 1, status: 1 });
EnrollmentSchema.index({ trackId: 1, groupId: 1 });

export const Enrollment = mongoose.model<IEnrollment>('Enrollment', EnrollmentSchema);
export default Enrollment;
