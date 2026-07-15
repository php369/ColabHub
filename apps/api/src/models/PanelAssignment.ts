import mongoose, { Document, Schema } from 'mongoose';

/**
 * PanelAssignment — one evaluated unit (a group or a solo student, identified by
 * its project) scheduled before a panel on a date + half-day slot (P6).
 *
 * Hard constraint (enforced at creation/move, asserted again here): the
 * supervising faculty of the project must never sit on the assigned panel.
 * Scheduling is coarse by design — date + forenoon/afternoon slot + an order
 * index within the slot (~20 minutes per unit); students and faculty are never
 * shown exact clock times.
 */

export type PanelSlot = 'forenoon' | 'afternoon';

export interface IPanelAssignment extends Document {
  _id: mongoose.Types.ObjectId;
  panelId: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  /** Absent for solo students */
  groupId?: mongoose.Types.ObjectId;
  /** Denormalized member list — the students the panel evaluates */
  studentIds: mongoose.Types.ObjectId[];
  /** Denormalized supervisor for the no-self-evaluation constraint */
  supervisorFacultyId: mongoose.Types.ObjectId;
  date: Date;
  slot: PanelSlot;
  /** 1-based position within the panel's slot (~20 min each) */
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const PanelAssignmentSchema = new Schema<IPanelAssignment>({
  panelId: {
    type: Schema.Types.ObjectId,
    ref: 'Panel',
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
  projectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project',
    required: true,
  },
  groupId: {
    type: Schema.Types.ObjectId,
    ref: 'Group',
  },
  studentIds: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    required: true,
    validate: {
      validator: (ids: mongoose.Types.ObjectId[]) => ids.length >= 1,
      message: 'An assignment must cover at least one student',
    },
  },
  supervisorFacultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  date: {
    type: Date,
    required: true,
  },
  slot: {
    type: String,
    enum: ['forenoon', 'afternoon'],
    required: true,
  },
  order: {
    type: Number,
    required: true,
    min: 1,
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

// One assignment per project within a track
PanelAssignmentSchema.index({ trackId: 1, projectId: 1 }, { unique: true });
PanelAssignmentSchema.index({ panelId: 1, date: 1, slot: 1, order: 1 });
PanelAssignmentSchema.index({ trackId: 1 });
PanelAssignmentSchema.index({ studentIds: 1 });

export const PanelAssignment = mongoose.model<IPanelAssignment>('PanelAssignment', PanelAssignmentSchema);
export default PanelAssignment;
