import mongoose, { Document, Schema } from 'mongoose';

/**
 * ExternalMark — one panelist's independent mark for one student on one external
 * DOM component (P6, D8). Each of the 3 panelists enters marks on their own
 * dashboard; the panel service averages whatever marks exist into the student's
 * StudentEvaluation external component on every write, so panelist dashboards
 * stay in near-realtime sync through ordinary polling.
 */

export interface IExternalMark extends Document {
  _id: mongoose.Types.ObjectId;
  assignmentId: mongoose.Types.ObjectId;
  panelId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  studentId: mongoose.Types.ObjectId;
  panelistId: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  /** External DOM component key on the track */
  componentKey: string;
  /** Raw score out of the component's conductedMarks (range enforced by the service against the DOM) */
  conduct: number;
  comments?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ExternalMarkSchema = new Schema<IExternalMark>({
  assignmentId: {
    type: Schema.Types.ObjectId,
    ref: 'PanelAssignment',
    required: true,
  },
  panelId: {
    type: Schema.Types.ObjectId,
    ref: 'Panel',
    required: true,
  },
  projectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project',
    required: true,
  },
  studentId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  panelistId: {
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
  componentKey: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 50,
  },
  conduct: {
    type: Number,
    required: true,
    min: 0,
  },
  comments: {
    type: String,
    trim: true,
    maxlength: 1000,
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

// One mark per (student, panelist, component) within an assignment
ExternalMarkSchema.index(
  { assignmentId: 1, studentId: 1, panelistId: 1, componentKey: 1 },
  { unique: true }
);
ExternalMarkSchema.index({ assignmentId: 1, studentId: 1 });
ExternalMarkSchema.index({ panelistId: 1, trackId: 1 });

export const ExternalMark = mongoose.model<IExternalMark>('ExternalMark', ExternalMarkSchema);
export default ExternalMark;
