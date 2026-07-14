import mongoose, { Document, Schema } from 'mongoose';

/**
 * The canonical meeting entity (P4 rewrite). Two kinds:
 *  - 'supervisor': faculty<->student(s), full lifecycle — faculty-controlled
 *    edit/cancel (item 27), faculty-marked attendance on end (item 12), leader
 *    MoM submission + faculty approval with the LaTeX pipeline (item 28).
 *  - 'internal': student-only, scheduled among group members, no MoM/attendance
 *    surfaces at all (item 11) — facultyId is not required for these.
 *
 * Status machine (supervisor meetings only; internal meetings stay 'scheduled'
 * until cancelled): scheduled -> ended -> mom-submitted -> approved
 *                                              \-> rejected -> mom-submitted (resubmit)
 *                    scheduled -> cancelled (faculty, before start)
 */
export type MeetingType = 'supervisor' | 'internal';
export type MeetingStatus = 'scheduled' | 'ended' | 'mom-submitted' | 'approved' | 'rejected' | 'cancelled';

export interface IMeetingLog extends Document {
  _id: mongoose.Types.ObjectId;
  type: MeetingType;
  groupId?: mongoose.Types.ObjectId; // Optional for solo students
  studentId?: mongoose.Types.ObjectId; // For solo students
  projectId: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  facultyId?: mongoose.Types.ObjectId; // required for 'supervisor', absent for 'internal'
  createdBy: mongoose.Types.ObjectId; // Group leader, solo student, or faculty
  meetingRequestId?: mongoose.Types.ObjectId; // Link back to the P3 MeetingRequest that produced this meeting, if any
  attendees: Array<{
    studentId: mongoose.Types.ObjectId;
    present: boolean;
  }>;
  mode: 'online' | 'in-person';
  meetingDate: Date;
  startedAt: Date;
  endedAt?: Date;
  location?: string; // For in-person meetings
  meetUrl?: string; // Google Meet URL for online meetings
  minutesOfMeeting?: string; // Legacy flat-text mirror of momFields, kept for existing grading/assessment views
  momFields?: Record<string, string>; // Structured MoM content keyed by the track's mom template field spec
  momPdfUrl?: string;
  momTexUrl?: string;
  momSignedPdfUrl?: string;
  momSignedTexUrl?: string;
  attendanceMarkedBy?: mongoose.Types.ObjectId; // Faculty who submitted attendance on ending the meeting
  attendanceMarkedAt?: Date;
  calendarEventIds: Array<{
    userId: mongoose.Types.ObjectId;
    eventId: string;
  }>;
  status: MeetingStatus;
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  rejectionReason?: string; // Faculty notes when rejecting a MoM submission
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancellationReason?: string;
  grade?: number; // Grade out of 5 for the meeting log
  createdAt: Date;
  updatedAt: Date;
}

const MeetingLogSchema = new Schema<IMeetingLog>({
  type: {
    type: String,
    enum: ['supervisor', 'internal'],
    required: true,
    default: 'supervisor',
  },
  groupId: {
    type: Schema.Types.ObjectId,
    ref: 'Group'
  },
  studentId: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  projectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project',
    required: true
  },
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
  facultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
  },
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  meetingRequestId: {
    type: Schema.Types.ObjectId,
    ref: 'MeetingRequest',
  },
  attendees: [{
    studentId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    present: {
      type: Boolean,
      required: true,
      default: false
    }
  }],
  mode: {
    type: String,
    enum: ['online', 'in-person'],
    required: true
  },
  meetingDate: {
    type: Date,
    required: true
  },
  startedAt: {
    type: Date,
    required: true
  },
  endedAt: {
    type: Date
  },
  location: {
    type: String,
    trim: true,
    maxlength: 200
  },
  meetUrl: {
    type: String,
    trim: true,
    validate: {
      validator: (url: string) => !url || url.startsWith('https://meet.google.com/'),
      message: 'Meet URL must be a valid Google Meet link'
    }
  },
  minutesOfMeeting: {
    type: String,
    trim: true,
    maxlength: 5000
  },
  momFields: {
    type: Schema.Types.Mixed,
  },
  momPdfUrl: { type: String, trim: true, maxlength: 2000 },
  momTexUrl: { type: String, trim: true, maxlength: 2000 },
  momSignedPdfUrl: { type: String, trim: true, maxlength: 2000 },
  momSignedTexUrl: { type: String, trim: true, maxlength: 2000 },
  attendanceMarkedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
  },
  attendanceMarkedAt: {
    type: Date,
  },
  calendarEventIds: [{
    _id: false,
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    eventId: { type: String, required: true },
  }],
  status: {
    type: String,
    enum: ['scheduled', 'ended', 'mom-submitted', 'approved', 'rejected', 'cancelled'],
    required: true,
    default: 'scheduled'
  },
  reviewedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  reviewedAt: {
    type: Date
  },
  rejectionReason: {
    type: String,
    trim: true,
    maxlength: 1000
  },
  cancelledBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
  },
  cancelledAt: {
    type: Date,
  },
  cancellationReason: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  grade: {
    type: Number,
    min: 0,
    max: 5,
    default: null
  }
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    }
  }
});

// Validation: Must have either groupId OR studentId (not both, not neither)
MeetingLogSchema.pre('save', function (next) {
  const hasGroup = !!this.groupId;
  const hasStudent = !!this.studentId;

  if (hasGroup && hasStudent) {
    return next(new Error('Meeting log cannot have both groupId and studentId'));
  }
  if (!hasGroup && !hasStudent) {
    return next(new Error('Meeting log must have either groupId or studentId'));
  }
  next();
});

// Supervisor meetings require a faculty; internal meetings never do (no faculty involved).
MeetingLogSchema.pre('save', function (next) {
  if (this.type === 'supervisor' && !this.facultyId) {
    return next(new Error('Supervisor meetings require facultyId'));
  }
  if (this.type === 'internal' && this.facultyId) {
    return next(new Error('Internal meetings cannot have a facultyId'));
  }
  next();
});

// Validation for attendees (at least one attendee required)
MeetingLogSchema.pre('save', function (next) {
  if (this.attendees.length < 1) {
    next(new Error('Meeting log must have at least one attendee'));
  } else {
    next();
  }
});

// Set reviewedAt when status changes to approved/rejected
MeetingLogSchema.pre('save', function (next) {
  if (this.isModified('status') && (this.status === 'approved' || this.status === 'rejected')) {
    if (!this.reviewedAt) {
      this.reviewedAt = new Date();
    }
  }
  next();
});

// Validate endedAt is after startedAt if provided
MeetingLogSchema.pre('save', function (next) {
  if (this.endedAt && this.startedAt && this.endedAt <= this.startedAt) {
    const error = new Error(`Meeting end time must be after start time. Start: ${this.startedAt.toISOString()}, End: ${this.endedAt.toISOString()}`);
    next(error);
  } else {
    next();
  }
});

// Indexes for performance
MeetingLogSchema.index({ groupId: 1, createdAt: -1 });
MeetingLogSchema.index({ facultyId: 1, status: 1 });
MeetingLogSchema.index({ status: 1 });
MeetingLogSchema.index({ createdBy: 1 });
MeetingLogSchema.index({ meetingRequestId: 1 });

export const MeetingLog = mongoose.model<IMeetingLog>('MeetingLog', MeetingLogSchema);
export default MeetingLog;
