import mongoose, { Document, Schema } from 'mongoose';

/**
 * GroupSizeExtensionRequest — faculty → coordinator/admin request to raise the
 * member cap of one specific accepted group beyond the track's
 * groupRules.maxSize (MASTER_PLAN P3 item 6). On approval the new cap is
 * written to Group.maxSizeOverride and every subsequent join/merge check
 * follows the new limit. Audited on both creation and decision.
 */
export interface IGroupSizeExtensionRequest extends Document {
  _id: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  /** Requesting faculty (must supervise the group's assigned project) */
  facultyId: mongoose.Types.ObjectId;
  /** Cap in force when the request was made (track rule or previous override) */
  currentMaxSize: number;
  requestedMaxSize: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decidedBy?: mongoose.Types.ObjectId;
  decidedAt?: Date;
  decisionNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const GroupSizeExtensionRequestSchema = new Schema<IGroupSizeExtensionRequest>({
  termId: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
  trackId: { type: Schema.Types.ObjectId, ref: 'TermTrack', required: true },
  groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true },
  projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  facultyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  currentMaxSize: { type: Number, required: true, min: 1 },
  requestedMaxSize: { type: Number, required: true, min: 2, max: 50 },
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'cancelled'],
    required: true,
    default: 'pending',
  },
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  decidedAt: { type: Date },
  decisionNote: { type: String, trim: true, maxlength: 1000 },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

GroupSizeExtensionRequestSchema.index({ status: 1, trackId: 1 });
GroupSizeExtensionRequestSchema.index({ facultyId: 1, status: 1 });
GroupSizeExtensionRequestSchema.index({ groupId: 1, status: 1 });

export const GroupSizeExtensionRequest = mongoose.model<IGroupSizeExtensionRequest>(
  'GroupSizeExtensionRequest',
  GroupSizeExtensionRequestSchema
);
export default GroupSizeExtensionRequest;
