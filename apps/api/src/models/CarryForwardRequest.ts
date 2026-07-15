import mongoose, { Document, Schema } from 'mongoose';

/**
 * CarryForwardRequest — project continuity across terms (P7, D6/D7).
 *
 * Any former member of a completed project (any past term, not just adjacent —
 * D7) may request to continue it into an active-term track; the requester
 * becomes the new group's leader. The receiving faculty (defaulted to the
 * source project's supervisor) approves or declines. Approval instantiates a
 * brand-new Group + Project pre-linked to that faculty, skipping the
 * marketplace entirely; only title/description/lineage carry over — no marks,
 * submissions or external assignments (D6). Decline leaves the requester's
 * enrollment untouched, so the normal solo/group path-choice flow applies.
 */
export interface ICarryForwardMemberSnapshot {
  userId: mongoose.Types.ObjectId;
  eligible: boolean;
  reason?: string;
}

export interface ICarryForwardRequest extends Document {
  _id: mongoose.Types.ObjectId;
  sourceProjectId: mongoose.Types.ObjectId;
  sourceTermId: mongoose.Types.ObjectId;
  sourceTrackId: mongoose.Types.ObjectId;
  /** Absent when the source project was completed solo. */
  sourceGroupId?: mongoose.Types.ObjectId;
  /** Leader of the new (carried-forward) group — any former member may request. */
  requestedById: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  /** Receiving faculty — defaulted to the source project's supervisor, not chosen by the leader. */
  facultyId: mongoose.Types.ObjectId;
  status: 'pending' | 'approved' | 'declined' | 'cancelled';
  /** Eligibility snapshot computed at request time — display data only; the decision recomputes fresh. */
  memberSnapshot: ICarryForwardMemberSnapshot[];
  decisionReason?: string;
  decidedAt?: Date;
  decidedBy?: mongoose.Types.ObjectId;
  resultingGroupId?: mongoose.Types.ObjectId;
  resultingProjectId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CarryForwardMemberSnapshotSchema = new Schema<ICarryForwardMemberSnapshot>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  eligible: { type: Boolean, required: true },
  reason: { type: String, trim: true, maxlength: 300 },
}, { _id: false });

const CarryForwardRequestSchema = new Schema<ICarryForwardRequest>({
  sourceProjectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  sourceTermId: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
  sourceTrackId: { type: Schema.Types.ObjectId, ref: 'TermTrack', required: true },
  sourceGroupId: { type: Schema.Types.ObjectId, ref: 'Group' },
  requestedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  termId: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
  trackId: { type: Schema.Types.ObjectId, ref: 'TermTrack', required: true },
  facultyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: {
    type: String,
    enum: ['pending', 'approved', 'declined', 'cancelled'],
    required: true,
    default: 'pending',
  },
  memberSnapshot: { type: [CarryForwardMemberSnapshotSchema], default: [] },
  decisionReason: { type: String, trim: true, maxlength: 1000 },
  decidedAt: { type: Date },
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  resultingGroupId: { type: Schema.Types.ObjectId, ref: 'Group' },
  resultingProjectId: { type: Schema.Types.ObjectId, ref: 'Project' },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

// Faculty inbox tab
CarryForwardRequestSchema.index({ facultyId: 1, status: 1 });
// Student's own pending lookup for a given target track
CarryForwardRequestSchema.index({ requestedById: 1, trackId: 1, status: 1 });
// Duplicate-source guard: no two live requests carrying the same source project into the same track
CarryForwardRequestSchema.index({ sourceProjectId: 1, trackId: 1, status: 1 });

export const CarryForwardRequest = mongoose.model<ICarryForwardRequest>(
  'CarryForwardRequest',
  CarryForwardRequestSchema
);
export default CarryForwardRequest;
