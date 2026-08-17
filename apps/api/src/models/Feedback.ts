import mongoose, { Schema, Document } from 'mongoose';
import { IUser } from './User';

export interface IFeedbackContext {
  url: string;
  browser: string;
  os: string;
  viewport: string;
  timestamp: Date;
  appVersion?: string;
  userEmail?: string;
}

export interface IFeedback extends Document {
  feedbackId: string;
  title: string;
  description: string;
  type: 'Bug Report' | 'Feature Request' | 'UI/UX Feedback' | 'Performance Issue' | 'General Feedback';
  context: IFeedbackContext;
  user?: mongoose.Types.ObjectId | IUser;
  /** G7: denormalized from the submitter's User.instituteId at creation time — coordinators are auto-scoped to their own institute (GET /feedback), admin gets the "Institute" filter. Optional: feedback submitted before this field existed has none. */
  instituteId?: mongoose.Types.ObjectId;
  status: 'New' | 'In Review' | 'Planned' | 'Fixed' | 'Closed' | 'Duplicate';
  adminNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const feedbackSchema = new Schema<IFeedback>(
  {
    feedbackId: {
      type: String,
      required: true,
      unique: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: ['Bug Report', 'Feature Request', 'UI/UX Feedback', 'Performance Issue', 'General Feedback'],
      required: true,
    },
    context: {
      url: { type: String, required: true },
      browser: { type: String, required: true },
      os: { type: String, required: true },
      viewport: { type: String, required: true },
      timestamp: { type: Date, default: Date.now },
      appVersion: { type: String },
      userEmail: { type: String },
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    instituteId: {
      type: Schema.Types.ObjectId,
      ref: 'Institute',
    },
    status: {
      type: String,
      enum: ['New', 'In Review', 'Planned', 'Fixed', 'Closed', 'Duplicate'],
      default: 'New',
    },
    adminNotes: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Add an index for faster queries on user and status.
// No explicit feedbackId index here — the field's own `unique: true` already declares one, and
// declaring it twice is what produced Mongoose's "Duplicate schema index on {feedbackId:1}"
// warning on every boot.
feedbackSchema.index({ user: 1 });
feedbackSchema.index({ status: 1 });
feedbackSchema.index({ type: 1 });
feedbackSchema.index({ instituteId: 1 });

export const Feedback = mongoose.model<IFeedback>('Feedback', feedbackSchema);
export default Feedback;
