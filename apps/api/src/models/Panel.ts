import mongoose, { Document, Schema } from 'mongoose';

/**
 * Panel — a 3-faculty external evaluation panel (P6, D8/D9).
 *
 * Formation is tier-based: the eligible faculty pool (track panelConfig, D9) is
 * ordered by designation rank then dateOfJoining seniority and split into 3 equal
 * tiers; a panel takes one member from each tier (the "1st, 51st, 101st" pattern).
 * `seat` records which tier a member was drawn from (1 = most senior tier); manual
 * swaps replace the facultyId in a seat but keep the seat number.
 *
 * `status` gates student visibility: assignments appear on student home pages only
 * once the panel is published. Post-publish edits are admin-only (audited).
 */

export interface IPanelMember {
  facultyId: mongoose.Types.ObjectId;
  /** Tier seat this member occupies (1 = senior tier, 3 = junior tier) */
  seat: 1 | 2 | 3;
}

export interface IPanel extends Document {
  _id: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  /** Sequential number within the track (display: "Panel 3") */
  panelNumber: number;
  /**
   * Department bucket the panel was formed from when panelConfig.mode is
   * 'same-as-project' (assignments then match project department to panel
   * department). Unset in 'custom' mode (single cross-department pool).
   */
  department?: string;
  members: IPanelMember[];
  status: 'draft' | 'published';
  publishedAt?: Date;
  publishedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PanelMemberSchema = new Schema<IPanelMember>({
  facultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  seat: {
    type: Number,
    enum: [1, 2, 3],
    required: true,
  },
}, { _id: false });

const PanelSchema = new Schema<IPanel>({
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
  panelNumber: {
    type: Number,
    required: true,
    min: 1,
  },
  department: {
    type: String,
    trim: true,
    maxlength: 200,
  },
  members: {
    type: [PanelMemberSchema],
    required: true,
  },
  status: {
    type: String,
    enum: ['draft', 'published'],
    required: true,
    default: 'draft',
  },
  publishedAt: {
    type: Date,
  },
  publishedBy: {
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

// A panel is always exactly 3 distinct faculty covering seats 1, 2, 3 (D8).
PanelSchema.pre('validate', function (next) {
  if (this.members.length !== 3) {
    return next(new Error('A panel must have exactly 3 members (D8)'));
  }
  const facultyIds = this.members.map(m => m.facultyId.toString());
  if (new Set(facultyIds).size !== 3) {
    return next(new Error('Panel members must be distinct faculty'));
  }
  const seats = this.members.map(m => m.seat).sort();
  if (seats.join(',') !== '1,2,3') {
    return next(new Error('Panel members must cover tier seats 1, 2 and 3'));
  }
  next();
});

PanelSchema.pre('save', function (next) {
  if (this.isModified('status') && this.status === 'published' && !this.publishedAt) {
    this.publishedAt = new Date();
  }
  next();
});

PanelSchema.index({ trackId: 1, panelNumber: 1 }, { unique: true });
PanelSchema.index({ trackId: 1, status: 1 });
PanelSchema.index({ 'members.facultyId': 1 });

export const Panel = mongoose.model<IPanel>('Panel', PanelSchema);
export default Panel;
