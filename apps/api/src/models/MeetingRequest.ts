import mongoose, { Document, Schema } from 'mongoose';

/**
 * MeetingRequest — application-phase meeting request core (MASTER_PLAN P3):
 * a student (solo or on behalf of their group) proposes slots to a faculty
 * member; the faculty confirms one slot or declines. P4 extends this into the
 * full meetings system (calendar sync, reschedules, attendance, MoM) — keep
 * this model minimal and generic so P4 can build on it rather than replace it.
 */
export interface IProposedSlot {
  start: Date;
  /** Planned length in minutes — optional so pre-existing documents stay valid; DEFAULT_DURATION_MINUTES (MeetingLog.ts) applies wherever it's read but unset. */
  durationMinutes?: number;
  note?: string;
}

export interface IMeetingRequest extends Document {
  _id: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  facultyId: mongoose.Types.ObjectId;
  /** Student who raised the request (group leader when groupId is set) */
  requesterId: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  /** Project the students want to discuss, when raised from a project card */
  projectId?: mongoose.Types.ObjectId;
  purpose?: string;
  proposedSlots: IProposedSlot[];
  /** Student's initial mode/link preference — unset means no preference stated */
  mode?: 'online' | 'in-person';
  meetUrl?: string;
  location?: string;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'counter-proposed';
  /** Index into proposedSlots chosen by the faculty on confirmation */
  confirmedSlotIndex?: number;
  facultyNote?: string;
  respondedAt?: Date;
  /**
   * Faculty's counter-proposal (a different time/mode than requested). When
   * `requiresApproval` was true on the confirm call, status becomes
   * 'counter-proposed' and nothing is scheduled until the student accepts via
   * respond-counter; when false, these values are used to schedule immediately.
   */
  counterSlot?: { start: Date; durationMinutes?: number };
  counterMode?: 'online' | 'in-person';
  counterMeetUrl?: string;
  counterLocation?: string;
  counterNote?: string;
  /** Set by P4 when confirmation could resolve a project, bridging into the full meeting lifecycle */
  resultingMeetingId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ProposedSlotSchema = new Schema<IProposedSlot>({
  start: { type: Date, required: true },
  durationMinutes: { type: Number, min: 5, max: 480 },
  note: { type: String, trim: true, maxlength: 200 },
}, { _id: false });

const MeetingRequestSchema = new Schema<IMeetingRequest>({
  termId: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
  trackId: { type: Schema.Types.ObjectId, ref: 'TermTrack', required: true },
  facultyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  groupId: { type: Schema.Types.ObjectId, ref: 'Group' },
  projectId: { type: Schema.Types.ObjectId, ref: 'Project' },
  purpose: { type: String, trim: true, maxlength: 500 },
  proposedSlots: {
    type: [ProposedSlotSchema],
    required: true,
    validate: {
      validator: (slots: IProposedSlot[]) => slots.length >= 1 && slots.length <= 3,
      message: 'Propose between 1 and 3 slots',
    },
  },
  mode: { type: String, enum: ['online', 'in-person'] },
  meetUrl: {
    type: String,
    trim: true,
    validate: {
      validator: (url: string) => !url || url.startsWith('https://meet.google.com/'),
      message: 'Meet URL must be a valid Google Meet link',
    },
  },
  location: { type: String, trim: true, maxlength: 200 },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'declined', 'cancelled', 'counter-proposed'],
    required: true,
    default: 'pending',
  },
  confirmedSlotIndex: { type: Number, min: 0 },
  facultyNote: { type: String, trim: true, maxlength: 500 },
  respondedAt: { type: Date },
  counterSlot: {
    start: { type: Date },
    durationMinutes: { type: Number, min: 5, max: 480 },
    _id: false,
  },
  counterMode: { type: String, enum: ['online', 'in-person'] },
  counterMeetUrl: {
    type: String,
    trim: true,
    validate: {
      validator: (url: string) => !url || url.startsWith('https://meet.google.com/'),
      message: 'Meet URL must be a valid Google Meet link',
    },
  },
  counterLocation: { type: String, trim: true, maxlength: 200 },
  counterNote: { type: String, trim: true, maxlength: 500 },
  resultingMeetingId: { type: Schema.Types.ObjectId, ref: 'MeetingLog' },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

MeetingRequestSchema.index({ facultyId: 1, status: 1 });
MeetingRequestSchema.index({ requesterId: 1, trackId: 1 });
MeetingRequestSchema.index({ groupId: 1, status: 1 });

export const MeetingRequest = mongoose.model<IMeetingRequest>('MeetingRequest', MeetingRequestSchema);
export default MeetingRequest;
