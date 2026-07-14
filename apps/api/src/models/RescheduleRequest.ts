import mongoose, { Document, Schema } from 'mongoose';

/**
 * Student-initiated reschedule request against a scheduled MeetingLog (P4, item 10).
 * The original meetingDate/startedAt stands until faculty approves — approval is
 * what actually moves the meeting.
 */
export interface IRescheduleRequest extends Document {
  _id: mongoose.Types.ObjectId;
  meetingId: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  requestedBy: mongoose.Types.ObjectId;
  reason: string;
  proposedSlot: {
    start: Date;
    end?: Date;
  };
  status: 'pending' | 'approved' | 'declined';
  facultyNote?: string;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RescheduleRequestSchema = new Schema<IRescheduleRequest>({
  meetingId: {
    type: Schema.Types.ObjectId,
    ref: 'MeetingLog',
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
  requestedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  reason: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500,
  },
  proposedSlot: {
    start: { type: Date, required: true },
    end: { type: Date },
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'declined'],
    required: true,
    default: 'pending',
  },
  facultyNote: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  respondedAt: {
    type: Date,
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

RescheduleRequestSchema.index({ meetingId: 1, status: 1 });
RescheduleRequestSchema.index({ requestedBy: 1 });

export const RescheduleRequest = mongoose.model<IRescheduleRequest>('RescheduleRequest', RescheduleRequestSchema);
export default RescheduleRequest;
