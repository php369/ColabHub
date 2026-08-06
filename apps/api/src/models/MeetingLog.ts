import mongoose, { Document, Schema } from 'mongoose';
import { denormalizeInstituteId } from './plugins/denormalizeInstituteId';

/**
 * The canonical meeting entity (P4 rewrite). Two kinds:
 *  - 'supervisor': faculty<->student(s), full lifecycle — faculty-controlled
 *    edit/cancel (item 27), faculty-marked attendance on end (item 12), leader
 *    MoM PDF upload + faculty approval with a PAdES-signed approval page (item 28, D20/D28).
 *  - 'internal': student-only, scheduled among group members, no MoM/attendance
 *    surfaces at all (item 11) — facultyId is not required for these.
 *
 * Status machine: scheduled -> ended -> mom-submitted -> approved
 *                                     \-> rejected -> mom-submitted (resubmit)
 *                 scheduled -> cancelled (faculty/creator, before start)
 * Internal meetings only ever reach 'scheduled' -> 'ended' (any attendee, once
 * started — no MoM/attendance step) or 'scheduled' -> 'cancelled' (creator, before start).
 */
export type MeetingType = 'supervisor' | 'internal';
export type MeetingStatus = 'scheduled' | 'ended' | 'mom-submitted' | 'approved' | 'rejected' | 'cancelled';

/** Applied wherever durationMinutes is read but unset (pre-migration documents). */
export const DEFAULT_DURATION_MINUTES = 30;

export interface IMeetingLog extends Document {
  _id: mongoose.Types.ObjectId;
  /** Denormalized from termId at save time (G1, GD6). */
  instituteId?: mongoose.Types.ObjectId;
  type: MeetingType;
  groupId?: mongoose.Types.ObjectId; // Optional for solo students
  studentId?: mongoose.Types.ObjectId; // For solo students
  projectId?: mongoose.Types.ObjectId; // Required for 'supervisor' meetings, absent for 'internal' meetings scheduled before project assignment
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
  /** Planned length in minutes — optional so pre-existing documents stay valid; DEFAULT_DURATION_MINUTES applies wherever it's read but unset. */
  durationMinutes?: number;
  /** Denormalized startedAt + durationMinutes, kept in sync by the pre-save hook below — lets conflict-detection run as a plain indexed range query. */
  scheduledEndAt?: Date;
  endedAt?: Date;
  location?: string; // For in-person meetings
  meetUrl?: string; // Google Meet URL for online meetings
  purpose?: string; // Agenda/reason for the meeting — from the source MeetingRequest, or collected directly when faculty schedules
  minutesOfMeeting?: string; // Optional short summary text alongside the uploaded MoM PDF
  momPdfUrl?: string; // Leader/solo-uploaded MoM PDF (D20 — manual upload, no generation)
  momSignedPdfUrl?: string; // Same PDF, PAdES-signed (D28/Phase 10 — was a pdf-lib visual stamp pre-Phase-10)
  signingCertificateId?: mongoose.Types.ObjectId; // Which SigningCertificate signed momSignedPdfUrl (D28). Absent on pre-Phase-10 docs — not an error, just "not PKI-signed".
  momPdfSha256?: string; // SHA-256 hash of the original (unsigned) momPdfUrl at sign time — shown on the /verify/:docId portal (D28)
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
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    index: true,
  },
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
    // Not required even for 'supervisor' meetings: a meeting bridged from a pre-assignment
    // MeetingRequest (the marketplace "discuss before applying" flow) has no project yet.
    type: Schema.Types.ObjectId,
    ref: 'Project',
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
  durationMinutes: {
    type: Number,
    min: 5,
    max: 480,
  },
  scheduledEndAt: {
    type: Date,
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
  purpose: {
    type: String,
    trim: true,
    maxlength: 500
  },
  minutesOfMeeting: {
    type: String,
    trim: true,
    maxlength: 2000
  },
  momPdfUrl: { type: String, trim: true, maxlength: 2000 },
  momSignedPdfUrl: { type: String, trim: true, maxlength: 2000 },
  signingCertificateId: { type: Schema.Types.ObjectId, ref: 'SigningCertificate' },
  momPdfSha256: { type: String, trim: true, lowercase: true, maxlength: 64 },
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
      // D28/Phase 10: momPdfUrl/momSignedPdfUrl are r2:// refs that the global
      // presignFileUrls middleware would otherwise turn into presigned URLs in
      // every API response containing a meeting — exactly the DOM-exposed link
      // the view-only renderer is designed to avoid. Clients fetch MoM bytes
      // through the authenticated streaming endpoint (GET /:id/mom/file)
      // instead; these booleans are enough for the UI to know what's on file.
      ret.hasMomPdf = !!ret.momPdfUrl;
      ret.hasMomSignedPdf = !!ret.momSignedPdfUrl;
      delete ret.momPdfUrl;
      delete ret.momSignedPdfUrl;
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

// Keep scheduledEndAt in sync with startedAt/durationMinutes — single source of
// truth so conflict-detection queries never drift from what was actually saved.
MeetingLogSchema.pre('save', function (next) {
  if (this.isModified('startedAt') || this.isModified('durationMinutes') || this.isNew) {
    const minutes = this.durationMinutes ?? DEFAULT_DURATION_MINUTES;
    this.scheduledEndAt = new Date(this.startedAt.getTime() + minutes * 60_000);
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
MeetingLogSchema.index({ status: 1, startedAt: 1 }); // conflict-detection range scans (assertNoSchedulingConflict)
MeetingLogSchema.index({ 'attendees.studentId': 1, status: 1 });
MeetingLogSchema.index({ createdBy: 1 });
MeetingLogSchema.index({ meetingRequestId: 1 });
MeetingLogSchema.index({ signingCertificateId: 1 }, { sparse: true });

denormalizeInstituteId(MeetingLogSchema);

export const MeetingLog = mongoose.model<IMeetingLog>('MeetingLog', MeetingLogSchema);
export default MeetingLog;
