import mongoose from 'mongoose';
import axios from 'axios';
import { Readable } from 'stream';
import { MeetingLog, IMeetingLog, DEFAULT_DURATION_MINUTES } from '../models/MeetingLog';
import { RescheduleRequest, IRescheduleRequest } from '../models/RescheduleRequest';
import { MeetingRequest, IMeetingRequest } from '../models/MeetingRequest';
import { Group } from '../models/Group';
import { Application } from '../models/Application';
import { Project } from '../models/Project';
import { User } from '../models/User';
import { hasWindowOpened } from './windowService';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import {
  createEventForOrganizer,
  updateEventForParticipants,
  deleteEventForParticipants,
  CalendarEventRef,
} from './googleCalendarService';
import { getEffectiveSystemConfig } from './systemConfigService';
import { stampAndSignMom, PdfStampError } from './pdfStampService';
import { getActiveSigningCertificate } from './signingCertificateService';
import { StorageService } from './storageService';
import { logger } from '../utils/logger';
import { FRONTEND_URL } from '../config/environment';

/**
 * Central meeting lifecycle service (P4). Routes stay thin; every state
 * transition — schedule, faculty-controlled edit/cancel (item 27), end +
 * mandatory attendance (item 12), reschedule request/approve (item 10), MoM
 * upload/approve with a PAdES-signed approval page (item 28, D20/D28) — lives here,
 * audited and notified, mirroring the pattern set by
 * applicationPhaseService/joinRequestService.
 */

export class MeetingError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'MeetingError';
  }
}

/**
 * Fetch a stored file's bytes whether it's an `r2://` object ref (post-D18)
 * or a legacy absolute Supabase public URL (pre-migration documents).
 */
async function fetchStoredFile(ref: string): Promise<{ data: Buffer; contentType: string }> {
  if (StorageService.isObjectRef(ref)) {
    return StorageService.downloadObject(ref);
  }
  const response = await axios.get(ref, { responseType: 'arraybuffer' });
  return {
    data: Buffer.from(response.data),
    contentType: String(response.headers?.['content-type'] ?? 'application/octet-stream'),
  };
}

/**
 * M7 (docs/plan/MONETIZATION_PLAN.md): the streaming counterpart of fetchStoredFile — for a caller
 * that only relays bytes to an HTTP response (getMomFileForUser below), not one that needs to touch
 * the bytes server-side (line ~836's MoM-signing re-read stays on the buffered fetchStoredFile).
 */
async function fetchStoredFileStream(ref: string): Promise<{ stream: Readable; contentType: string; contentLength?: number }> {
  if (StorageService.isObjectRef(ref)) {
    return StorageService.getObjectStream(ref);
  }
  const response = await axios.get(ref, { responseType: 'stream' });
  return {
    stream: response.data,
    contentType: String(response.headers?.['content-type'] ?? 'application/octet-stream'),
    contentLength: response.headers?.['content-length'] ? Number(response.headers['content-length']) : undefined,
  };
}

interface StudentProjectContext {
  projectId: mongoose.Types.ObjectId;
  facultyId: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  studentId?: mongoose.Types.ObjectId;
  attendeeIds: mongoose.Types.ObjectId[];
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
}

async function resolveStudentProjectContext(userId: mongoose.Types.ObjectId): Promise<StudentProjectContext> {
  const group = await Group.findOne({ members: userId });

  let projectId: mongoose.Types.ObjectId | undefined;
  let groupId: mongoose.Types.ObjectId | undefined;
  let studentId: mongoose.Types.ObjectId | undefined;
  let attendeeIds: mongoose.Types.ObjectId[] = [];

  if (group?.assignedProjectId) {
    groupId = group._id;
    projectId = group.assignedProjectId;
    attendeeIds = group.members;
  } else {
    const application = await Application.findOne({ studentId: userId, status: 'approved' });
    if (!application) {
      throw new MeetingError('NO_ASSIGNED_PROJECT', 'You do not have an assigned project yet');
    }
    projectId = application.projectId;
    studentId = userId;
    attendeeIds = [userId];
  }

  const project = await Project.findById(projectId).select('facultyId termId trackId');
  if (!project) throw new MeetingError('PROJECT_NOT_FOUND', 'Project not found');

  return {
    projectId,
    facultyId: project.facultyId,
    groupId,
    studentId,
    attendeeIds,
    termId: project.termId,
    trackId: project.trackId,
  };
}

function meetingParticipantIds(meeting: IMeetingLog): mongoose.Types.ObjectId[] {
  const ids = meeting.attendees.map(a => a.studentId);
  if (meeting.facultyId) ids.push(meeting.facultyId);
  return ids;
}

function isParticipant(meeting: IMeetingLog, userId: string): boolean {
  if (meeting.facultyId?.toString() === userId) return true;
  if (meeting.studentId?.toString() === userId) return true;
  return meeting.attendees.some(a => a.studentId.toString() === userId);
}

function meetingEndDate(start: Date, durationMinutes?: number): Date {
  return new Date(start.getTime() + (durationMinutes ?? DEFAULT_DURATION_MINUTES) * 60_000);
}

const MIN_DURATION_MINUTES = 5;
const MAX_DURATION_MINUTES = 480;

/** Validates a caller-supplied duration, applying the default when omitted. */
function resolveDurationMinutes(durationMinutes?: number): number {
  if (durationMinutes === undefined) return DEFAULT_DURATION_MINUTES;
  if (!Number.isFinite(durationMinutes) || durationMinutes < MIN_DURATION_MINUTES || durationMinutes > MAX_DURATION_MINUTES) {
    throw new MeetingError('INVALID_DURATION', `Duration must be between ${MIN_DURATION_MINUTES} and ${MAX_DURATION_MINUTES} minutes`);
  }
  return durationMinutes;
}

/**
 * Rejects scheduling/editing a meeting that overlaps another one any of the given
 * participants (faculty or attendee) is already booked into. A meeting's busy window
 * is [startedAt, endedAt] once it's actually ended (early or late), or [startedAt,
 * scheduledEndAt] while still 'scheduled' — so ending a meeting early immediately
 * frees the rest of its originally-planned window for new bookings.
 */
async function assertNoSchedulingConflict(
  participantIds: mongoose.Types.ObjectId[],
  start: Date,
  end: Date,
  excludeMeetingId?: mongoose.Types.ObjectId
): Promise<void> {
  const conflict = await MeetingLog.findOne({
    ...(excludeMeetingId ? { _id: { $ne: excludeMeetingId } } : {}),
    status: { $in: ['scheduled', 'ended'] },
    startedAt: { $lt: end },
    $or: [{ facultyId: { $in: participantIds } }, { 'attendees.studentId': { $in: participantIds } }],
    $and: [
      {
        $or: [
          { endedAt: { $exists: true, $gt: start } },
          { endedAt: { $exists: false }, scheduledEndAt: { $gt: start } },
        ],
      },
    ],
  }).select('type startedAt meetingDate');

  if (conflict) {
    const label = conflict.type === 'internal' ? 'an internal meeting' : 'a supervisor meeting';
    throw new MeetingError(
      'SLOT_CONFLICT',
      `This time overlaps with ${label} already scheduled at ${conflict.startedAt.toISOString()}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

interface FinalizeSupervisorMeetingCtx {
  scheduledBy: mongoose.Types.ObjectId;
  projectId?: mongoose.Types.ObjectId;
  facultyId: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  studentId?: mongoose.Types.ObjectId;
  attendeeIds: mongoose.Types.ObjectId[];
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  meetingDate: Date;
  mode: 'online' | 'in-person';
  location?: string;
  meetUrl?: string;
  purpose?: string;
  durationMinutes?: number;
  meetingRequestId?: mongoose.Types.ObjectId;
}

/**
 * Shared tail for every supervisor-meeting creation path: conflict check, create,
 * calendar sync, audit, notify. `projectId` is optional — a meeting bridged from a
 * pre-assignment MeetingRequest (marketplace "discuss before applying") has none yet.
 */
async function finalizeSupervisorMeeting(ctx: FinalizeSupervisorMeetingCtx, actor?: AuditActor): Promise<IMeetingLog> {
  const durationMinutes = resolveDurationMinutes(ctx.durationMinutes);
  const end = meetingEndDate(ctx.meetingDate, durationMinutes);
  await assertNoSchedulingConflict([...ctx.attendeeIds, ctx.facultyId], ctx.meetingDate, end);

  const meeting = await MeetingLog.create({
    type: 'supervisor',
    groupId: ctx.groupId,
    studentId: ctx.studentId,
    projectId: ctx.projectId,
    termId: ctx.termId,
    trackId: ctx.trackId,
    facultyId: ctx.facultyId,
    createdBy: ctx.scheduledBy,
    meetingRequestId: ctx.meetingRequestId,
    attendees: ctx.attendeeIds.map(id => ({ studentId: id, present: false })),
    mode: ctx.mode,
    meetingDate: ctx.meetingDate,
    startedAt: ctx.meetingDate,
    durationMinutes,
    location: ctx.location,
    meetUrl: ctx.meetUrl,
    purpose: ctx.purpose,
    status: 'scheduled',
  });

  await syncCreateCalendarEvents(meeting);

  await audit({
    actor: actor ?? { userId: ctx.scheduledBy },
    action: 'meeting.schedule',
    entity: 'MeetingLog',
    entityId: meeting._id,
    after: { projectId: ctx.projectId?.toString(), meetingDate: ctx.meetingDate },
    termId: ctx.termId,
  });

  const faculty = await User.findById(ctx.facultyId).select('name');
  for (const userId of ctx.attendeeIds) {
    await sendNotification({
      userId,
      templateKey: 'meeting.scheduled',
      data: { facultyName: faculty?.name ?? 'Your faculty', meetingDate: meeting.meetingDate.toISOString() },
    }).catch(() => undefined);
  }

  return meeting;
}

export async function scheduleSupervisorMeeting(input: {
  scheduledBy: mongoose.Types.ObjectId;
  role: 'student' | 'faculty' | 'coordinator';
  projectId?: string | mongoose.Types.ObjectId;
  meetingDate: Date;
  mode: 'online' | 'in-person';
  location?: string;
  meetUrl?: string;
  purpose?: string;
  durationMinutes?: number;
  meetingRequestId?: mongoose.Types.ObjectId;
}, actor?: AuditActor): Promise<IMeetingLog> {
  let projectId: mongoose.Types.ObjectId;
  let facultyId: mongoose.Types.ObjectId;
  let groupId: mongoose.Types.ObjectId | undefined;
  let studentId: mongoose.Types.ObjectId | undefined;
  let attendeeIds: mongoose.Types.ObjectId[];
  let termId: mongoose.Types.ObjectId;
  let trackId: mongoose.Types.ObjectId;

  if (input.role === 'student') {
    const ctx = await resolveStudentProjectContext(input.scheduledBy);
    projectId = ctx.projectId; facultyId = ctx.facultyId; groupId = ctx.groupId;
    studentId = ctx.studentId; attendeeIds = ctx.attendeeIds; termId = ctx.termId; trackId = ctx.trackId;
  } else {
    if (!input.projectId) throw new MeetingError('MISSING_REQUIRED_FIELDS', 'projectId is required');
    const project = await Project.findOne({ _id: input.projectId, facultyId: input.scheduledBy, status: 'assigned' });
    if (!project) throw new MeetingError('PROJECT_NOT_FOUND', 'Project not found or not assigned to you');
    projectId = project._id; facultyId = input.scheduledBy; termId = project.termId; trackId = project.trackId;

    const group = await Group.findOne({ assignedProjectId: projectId });
    if (group) {
      groupId = group._id; attendeeIds = group.members;
    } else {
      const application = await Application.findOne({ projectId, status: 'approved' });
      if (!application?.studentId) throw new MeetingError('NO_ASSIGNEE', 'Project has no assigned student or group');
      studentId = application.studentId; attendeeIds = [application.studentId];
    }
  }

  if (!(await hasWindowOpened('application', trackId))) {
    throw new MeetingError('APPLICATION_WINDOW_NOT_OPEN', 'Meetings unlock once the application window opens for this term');
  }

  return finalizeSupervisorMeeting({
    scheduledBy: input.scheduledBy,
    projectId, facultyId, groupId, studentId, attendeeIds, termId, trackId,
    meetingDate: input.meetingDate,
    mode: input.mode,
    location: input.location,
    meetUrl: input.meetUrl,
    purpose: input.purpose,
    durationMinutes: input.durationMinutes,
    meetingRequestId: input.meetingRequestId,
  }, actor);
}

/** Internal, student-only meetings (item 11) — no faculty, no MoM/attendance surfaces. */
export async function scheduleInternalMeeting(input: {
  createdBy: mongoose.Types.ObjectId;
  meetingDate: Date;
  mode: 'online' | 'in-person';
  location?: string;
  meetUrl?: string;
  durationMinutes?: number;
}, actor?: AuditActor): Promise<IMeetingLog> {
  const group = await Group.findOne({ members: input.createdBy });
  if (!group) throw new MeetingError('NO_GROUP', 'Internal meetings require an active group');

  if (!(await hasWindowOpened('application', group.trackId))) {
    throw new MeetingError('APPLICATION_WINDOW_NOT_OPEN', 'Meetings unlock once the application window opens for this term');
  }

  const durationMinutes = resolveDurationMinutes(input.durationMinutes);
  const end = meetingEndDate(input.meetingDate, durationMinutes);
  await assertNoSchedulingConflict(group.members, input.meetingDate, end);

  const meeting = await MeetingLog.create({
    type: 'internal',
    groupId: group._id,
    projectId: group.assignedProjectId,
    termId: group.termId,
    trackId: group.trackId,
    createdBy: input.createdBy,
    attendees: group.members.map(id => ({ studentId: id, present: false })),
    mode: input.mode,
    meetingDate: input.meetingDate,
    startedAt: input.meetingDate,
    durationMinutes,
    location: input.location,
    meetUrl: input.meetUrl,
    status: 'scheduled',
  });

  await syncCreateCalendarEvents(meeting);

  await audit({
    actor: actor ?? { userId: input.createdBy },
    action: 'meeting.schedule-internal',
    entity: 'MeetingLog',
    entityId: meeting._id,
    termId: group.termId,
  });

  const scheduler = await User.findById(input.createdBy).select('name');
  for (const memberId of group.members) {
    if (memberId.toString() === input.createdBy.toString()) continue;
    await sendNotification({
      userId: memberId,
      templateKey: 'meeting.scheduled-internal',
      data: { schedulerName: scheduler?.name ?? 'A group member', meetingDate: meeting.meetingDate.toISOString() },
    }).catch(() => undefined);
  }

  return meeting;
}

/**
 * Bridges a confirmed P3 MeetingRequest into a real, calendar-synced MeetingLog —
 * always, whether or not the requester's group/project has been assigned yet. The
 * marketplace "discuss a project before applying" case is the common pre-assignment
 * path: facultyId/groupId-or-studentId/attendees/term/track are all already on the
 * request itself, so no Project is required to build a real meeting. When a project
 * *can* be resolved (group already assigned, or an approved solo Application), it's
 * attached so the meeting shows up alongside the student's other project meetings.
 *
 * The resolved time/mode/link/duration come from whichever path confirmed the
 * request: an originally-proposed slot (`confirmedSlotIndex`) or an accepted faculty
 * counter-proposal (`counterSlot`) — the counter, when present, always wins since it
 * represents the most recently agreed time.
 *
 * Deliberately does NOT swallow errors (SLOT_CONFLICT, APPLICATION_WINDOW_NOT_OPEN,
 * etc.) — callers (respondMeetingRequest/respondCounterProposal) must call this
 * BEFORE persisting the request as 'confirmed', so a thrown error leaves the request
 * untouched instead of silently "confirming" a meeting that was never created.
 */
export async function createMeetingFromConfirmedRequest(request: IMeetingRequest): Promise<IMeetingLog | null> {
  const resolvedSlot = request.counterSlot?.start !== undefined
    ? request.counterSlot
    : (request.confirmedSlotIndex !== undefined ? request.proposedSlots[request.confirmedSlotIndex] : undefined);
  if (!resolvedSlot?.start) return null;

  const resolvedMode = request.counterMode ?? request.mode ?? 'online';
  const resolvedMeetUrl = request.counterMeetUrl ?? request.meetUrl;
  const resolvedLocation = request.counterLocation ?? request.location;

  let projectId = request.projectId;
  if (!projectId) {
    if (request.groupId) {
      const group = await Group.findById(request.groupId).select('assignedProjectId');
      projectId = group?.assignedProjectId;
    } else {
      const application = await Application.findOne({ studentId: request.requesterId, status: 'approved' }).select('projectId');
      projectId = application?.projectId;
    }
  }

  let groupId: mongoose.Types.ObjectId | undefined;
  let studentId: mongoose.Types.ObjectId | undefined;
  let attendeeIds: mongoose.Types.ObjectId[];
  if (request.groupId) {
    const group = await Group.findById(request.groupId).select('members');
    if (!group) throw new MeetingError('NO_GROUP', 'The requesting group no longer exists');
    groupId = group._id;
    attendeeIds = group.members;
  } else {
    studentId = request.requesterId;
    attendeeIds = [request.requesterId];
  }

  // No hasWindowOpened check here (unlike scheduleSupervisorMeeting/scheduleInternalMeeting):
  // a MeetingRequest can only exist if the application window was already open when it was
  // created (requireApplicationWindow on POST /meeting-requests), and that window never
  // closes once opened (hasWindowOpened only checks startDate <= now) — re-checking here
  // would be redundant, not a real gate.
  const meeting = await finalizeSupervisorMeeting({
    scheduledBy: request.facultyId,
    projectId,
    facultyId: request.facultyId,
    groupId,
    studentId,
    attendeeIds,
    termId: request.termId,
    trackId: request.trackId,
    meetingDate: new Date(resolvedSlot.start),
    mode: resolvedMode,
    location: resolvedLocation,
    meetUrl: resolvedMeetUrl,
    purpose: request.purpose,
    durationMinutes: resolvedSlot.durationMinutes,
    meetingRequestId: request._id,
  }, { userId: request.facultyId });

  request.resultingMeetingId = meeting._id;
  await request.save();
  return meeting;
}

// ---------------------------------------------------------------------------
// Faculty-controlled edit/cancel (item 27) — internal meetings by their creator
// ---------------------------------------------------------------------------

function assertCanManage(meeting: IMeetingLog, actorId: string): void {
  if (meeting.type === 'internal') {
    if (meeting.createdBy.toString() !== actorId) {
      throw new MeetingError('NOT_AUTHORIZED', 'Only the student who scheduled this internal meeting can change it');
    }
  } else if (meeting.facultyId?.toString() !== actorId) {
    throw new MeetingError('NOT_AUTHORIZED', 'Only the supervising faculty can change this meeting');
  }
  if (meeting.status !== 'scheduled') {
    throw new MeetingError('NOT_EDITABLE', 'This meeting can no longer be edited or cancelled');
  }
  if (meeting.startedAt.getTime() <= Date.now()) {
    throw new MeetingError('MEETING_IN_PAST', 'This meeting has already started and can no longer be edited or cancelled');
  }
}

export async function editMeeting(
  meetingId: string,
  actorId: string,
  updates: { meetingDate?: Date; mode?: 'online' | 'in-person'; location?: string; meetUrl?: string; durationMinutes?: number },
  actor?: AuditActor
): Promise<IMeetingLog> {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  assertCanManage(meeting, actorId);

  const before = {
    meetingDate: meeting.meetingDate, mode: meeting.mode, location: meeting.location,
    meetUrl: meeting.meetUrl, durationMinutes: meeting.durationMinutes,
  };
  const newStart = updates.meetingDate ?? meeting.startedAt;
  const newDuration = updates.durationMinutes !== undefined ? resolveDurationMinutes(updates.durationMinutes) : (meeting.durationMinutes ?? DEFAULT_DURATION_MINUTES);
  if (updates.meetingDate || updates.durationMinutes !== undefined) {
    const newEnd = meetingEndDate(newStart, newDuration);
    await assertNoSchedulingConflict(meetingParticipantIds(meeting), newStart, newEnd, meeting._id);
  }

  if (updates.meetingDate) { meeting.meetingDate = updates.meetingDate; meeting.startedAt = updates.meetingDate; }
  if (updates.durationMinutes !== undefined) meeting.durationMinutes = newDuration;
  if (updates.mode) meeting.mode = updates.mode;
  if (updates.location !== undefined) meeting.location = updates.location;
  if (updates.meetUrl !== undefined) meeting.meetUrl = updates.meetUrl;
  await meeting.save();

  await syncUpdateCalendarEvents(meeting);

  await audit({
    actor: actor ?? { userId: actorId },
    action: 'meeting.edit',
    entity: 'MeetingLog',
    entityId: meeting._id,
    before,
    after: updates,
    termId: meeting.termId,
  });

  await notifyParticipants(
    meeting,
    meeting.type === 'internal' ? 'meeting.edited-internal' : 'meeting.edited',
    { meetingDate: meeting.meetingDate.toISOString() },
    actorId
  );

  return meeting;
}

export async function cancelMeeting(
  meetingId: string,
  actorId: string,
  reason: string | undefined,
  actor?: AuditActor
): Promise<IMeetingLog> {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  assertCanManage(meeting, actorId);

  meeting.status = 'cancelled';
  meeting.cancelledBy = new mongoose.Types.ObjectId(actorId);
  meeting.cancelledAt = new Date();
  meeting.cancellationReason = reason;
  await meeting.save();

  await deleteEventForParticipants(meeting.calendarEventIds as unknown as CalendarEventRef[]);
  meeting.calendarEventIds = [];
  await meeting.save();

  await audit({
    actor: actor ?? { userId: actorId },
    action: 'meeting.cancel',
    entity: 'MeetingLog',
    entityId: meeting._id,
    after: { reason },
    termId: meeting.termId,
  });

  await notifyParticipants(meeting, 'meeting.cancelled', { reason: reason ?? '' }, actorId);

  return meeting;
}

// ---------------------------------------------------------------------------
// End meeting + mandatory faculty-marked attendance (item 12)
// ---------------------------------------------------------------------------

export async function endMeetingWithAttendance(
  meetingId: string,
  facultyId: string,
  attendees: Array<{ studentId: string; present: boolean }>,
  actor?: AuditActor
): Promise<IMeetingLog> {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (meeting.type !== 'supervisor') throw new MeetingError('NOT_SUPERVISOR_MEETING', 'Internal meetings have no attendance step');
  if (meeting.facultyId?.toString() !== facultyId) throw new MeetingError('NOT_AUTHORIZED', 'Only the supervising faculty can end this meeting');
  if (meeting.status !== 'scheduled') throw new MeetingError('ALREADY_ENDED', 'This meeting has already been ended');
  if (!attendees?.length) throw new MeetingError('ATTENDANCE_REQUIRED', 'Attendance is required to end a meeting');

  const expected = new Set(meeting.attendees.map(a => a.studentId.toString()));
  const provided = new Set(attendees.map(a => a.studentId));
  for (const id of expected) {
    if (!provided.has(id)) throw new MeetingError('INCOMPLETE_ATTENDANCE', 'Attendance must cover every original attendee');
  }

  meeting.attendees = attendees.map(a => ({ studentId: new mongoose.Types.ObjectId(a.studentId), present: a.present }));
  meeting.status = 'ended';
  meeting.endedAt = new Date();
  meeting.attendanceMarkedBy = new mongoose.Types.ObjectId(facultyId);
  meeting.attendanceMarkedAt = new Date();
  await meeting.save();

  await audit({
    actor: actor ?? { userId: facultyId },
    action: 'meeting.end-attendance',
    entity: 'MeetingLog',
    entityId: meeting._id,
    after: { attendees: attendees.length },
    termId: meeting.termId,
  });

  await notifyParticipants(meeting, 'meeting.attendance-marked', {}, facultyId);

  return meeting;
}

/**
 * Ends an internal (student-only) meeting — no MoM/attendance step, so unlike
 * endMeetingWithAttendance this is a plain status flip any current attendee can
 * trigger (not just the creator/scheduler), at any point after it's started —
 * early, on time, or long overdue. Fixes internal meetings never reaching a
 * terminal state on their own (they'd otherwise sit "scheduled" forever) and,
 * combined with assertNoSchedulingConflict treating `endedAt` as the real busy-window
 * end, immediately frees up the rest of the originally-planned duration.
 */
export async function endInternalMeeting(meetingId: string, actorId: string, actor?: AuditActor): Promise<IMeetingLog> {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (meeting.type !== 'internal') throw new MeetingError('NOT_INTERNAL_MEETING', 'Only internal meetings can be ended this way');
  if (!isParticipant(meeting, actorId)) throw new MeetingError('NOT_AUTHORIZED', 'You are not part of this meeting');
  if (meeting.status !== 'scheduled') throw new MeetingError('ALREADY_ENDED', 'This meeting has already been ended');
  if (meeting.startedAt.getTime() > Date.now()) throw new MeetingError('MEETING_NOT_STARTED', 'This meeting has not started yet — cancel it instead');

  meeting.status = 'ended';
  meeting.endedAt = new Date();
  await meeting.save();

  await audit({
    actor: actor ?? { userId: actorId },
    action: 'meeting.end-internal',
    entity: 'MeetingLog',
    entityId: meeting._id,
    termId: meeting.termId,
  });

  await notifyParticipants(meeting, 'meeting.ended-internal', {}, actorId);

  return meeting;
}

// ---------------------------------------------------------------------------
// Reschedule requests (item 10) — original time stands until faculty approves
// ---------------------------------------------------------------------------

export async function requestReschedule(input: {
  meetingId: string;
  requestedBy: string;
  reason: string;
  proposedSlot: { start: Date; end?: Date };
}, actor?: AuditActor): Promise<IRescheduleRequest> {
  const meeting = await MeetingLog.findById(input.meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (meeting.type !== 'supervisor') throw new MeetingError('NOT_SUPERVISOR_MEETING', 'Internal meetings cannot be rescheduled through this flow');
  if (!isParticipant(meeting, input.requestedBy)) throw new MeetingError('NOT_AUTHORIZED', 'You are not part of this meeting');
  if (meeting.status !== 'scheduled') throw new MeetingError('NOT_RESCHEDULABLE', 'Only a scheduled, upcoming meeting can be rescheduled');
  if (meeting.startedAt.getTime() <= Date.now()) throw new MeetingError('MEETING_IN_PAST', 'This meeting has already started');
  if (new Date(input.proposedSlot.start).getTime() <= Date.now()) throw new MeetingError('SLOT_IN_PAST', 'Proposed slot must be in the future');

  const existing = await RescheduleRequest.findOne({ meetingId: meeting._id, status: 'pending' });
  if (existing) throw new MeetingError('REQUEST_PENDING', 'A reschedule request is already pending for this meeting');

  const request = await RescheduleRequest.create({
    meetingId: meeting._id,
    termId: meeting.termId,
    trackId: meeting.trackId,
    requestedBy: input.requestedBy,
    reason: input.reason,
    proposedSlot: input.proposedSlot,
  });

  await audit({
    actor: actor ?? { userId: input.requestedBy },
    action: 'meeting.reschedule-request',
    entity: 'RescheduleRequest',
    entityId: request._id,
    termId: meeting.termId,
  });

  if (meeting.facultyId) {
    const requester = await User.findById(input.requestedBy).select('name');
    await sendNotification({
      userId: meeting.facultyId,
      templateKey: 'meeting.reschedule-requested',
      data: { requesterName: requester?.name ?? 'A student', reason: input.reason, proposedSlot: input.proposedSlot.start.toISOString() },
    }).catch(() => undefined);
  }

  return request;
}

export async function respondReschedule(
  requestId: string,
  facultyId: string,
  action: 'approved' | 'declined',
  note: string | undefined,
  actor?: AuditActor
): Promise<IRescheduleRequest> {
  const request = await RescheduleRequest.findById(requestId);
  if (!request) throw new MeetingError('REQUEST_NOT_FOUND', 'Reschedule request not found');
  if (request.status !== 'pending') throw new MeetingError('REQUEST_RESOLVED', `This request is already ${request.status}`);

  const meeting = await MeetingLog.findById(request.meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (meeting.facultyId?.toString() !== facultyId) throw new MeetingError('NOT_AUTHORIZED', 'Only the supervising faculty can decide this request');

  if (action === 'approved') {
    // Check before persisting anything — a conflict must leave both the request
    // and the meeting untouched rather than "approving" a slot no one actually got.
    const newEnd = meetingEndDate(request.proposedSlot.start, meeting.durationMinutes);
    await assertNoSchedulingConflict(meetingParticipantIds(meeting), request.proposedSlot.start, newEnd, meeting._id);
  }

  request.status = action;
  request.facultyNote = note;
  request.respondedAt = new Date();
  await request.save();

  if (action === 'approved') {
    meeting.meetingDate = request.proposedSlot.start;
    meeting.startedAt = request.proposedSlot.start;
    await meeting.save();
    await syncUpdateCalendarEvents(meeting);
  }

  await audit({
    actor: actor ?? { userId: facultyId },
    action: `meeting.reschedule-${action}`,
    entity: 'RescheduleRequest',
    entityId: request._id,
    termId: meeting.termId,
  });

  await notifyParticipants(
    meeting,
    action === 'approved' ? 'meeting.reschedule-approved' : 'meeting.reschedule-declined',
    { note: note ?? '', meetingDate: meeting.meetingDate.toISOString() },
    facultyId
  );

  return request;
}

export async function listRescheduleRequestsForFaculty(facultyId: string, status?: string) {
  const meetings = await MeetingLog.find({ facultyId }).select('_id');
  const query: any = { meetingId: { $in: meetings.map(m => m._id) } };
  if (status) query.status = status;
  return RescheduleRequest.find(query)
    .populate('requestedBy', 'name email')
    .populate('meetingId', 'meetingDate projectId groupId studentId')
    .sort({ createdAt: -1 });
}

// ---------------------------------------------------------------------------
// MoM: leader/solo uploads a PDF -> faculty approves with a stamped signature
// page, or rejects with feedback (item 28, D20 — manual upload, no generation)
// ---------------------------------------------------------------------------

const MAX_MOM_PDF_BYTES = 10 * 1024 * 1024;

function assertLeaderOrSolo(meeting: IMeetingLog, actorId: string, group: { leaderId: mongoose.Types.ObjectId } | null): void {
  if (meeting.groupId) {
    if (!group || group.leaderId.toString() !== actorId) {
      throw new MeetingError('NOT_GROUP_LEADER', 'Only the group leader can submit the MoM');
    }
  } else if (meeting.studentId?.toString() !== actorId) {
    throw new MeetingError('NOT_AUTHORIZED', 'You can only submit the MoM for your own meeting');
  }
}

export async function getMomContext(meetingId: string, requesterId: string) {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (meeting.type !== 'supervisor') throw new MeetingError('NOT_SUPERVISOR_MEETING', 'Internal meetings have no MoM');
  const group = meeting.groupId ? await Group.findById(meeting.groupId).select('leaderId') : null;
  assertLeaderOrSolo(meeting, requesterId, group);
  return {
    meeting,
    canUpload: meeting.status === 'ended' || meeting.status === 'rejected',
  };
}

export async function submitMom(
  meetingId: string,
  requesterId: string,
  file: { buffer: Buffer; mimetype: string },
  summary: string | undefined,
  actor?: AuditActor
): Promise<IMeetingLog> {
  const { meeting, canUpload } = await getMomContext(meetingId, requesterId);
  if (!canUpload) throw new MeetingError('NOT_READY_FOR_MOM', 'Attendance must be marked before the MoM can be uploaded');
  if (file.mimetype !== 'application/pdf') throw new MeetingError('INVALID_FILE_TYPE', 'MoM must be uploaded as a PDF');
  if (file.buffer.length > MAX_MOM_PDF_BYTES) throw new MeetingError('FILE_TOO_LARGE', 'MoM PDF must be under 10 MB');

  const upload = await StorageService.uploadFile(file.buffer, `mom-${meeting._id}.pdf`, 'mom', 'application/pdf');

  meeting.momPdfUrl = upload.url;
  meeting.momSignedPdfUrl = undefined;
  meeting.minutesOfMeeting = summary?.trim().slice(0, 2000) || undefined;
  meeting.status = 'mom-submitted';
  meeting.rejectionReason = undefined;
  await meeting.save();

  await audit({
    actor: actor ?? { userId: requesterId },
    action: 'meeting.mom-submit',
    entity: 'MeetingLog',
    entityId: meeting._id,
    termId: meeting.termId,
  });

  if (meeting.facultyId) {
    await sendNotification({ userId: meeting.facultyId, templateKey: 'meeting.mom-submitted', data: {} }).catch(() => undefined);
  }

  return meeting;
}

export async function approveMom(
  meetingId: string,
  facultyId: string,
  approved: boolean,
  facultyNotes: string | undefined,
  actor?: AuditActor
): Promise<IMeetingLog> {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (meeting.facultyId?.toString() !== facultyId) throw new MeetingError('NOT_AUTHORIZED', 'Only the supervising faculty can review this MoM');
  if (meeting.status !== 'mom-submitted') throw new MeetingError('NOT_SUBMITTED', 'No MoM is pending review for this meeting');

  if (!approved) {
    if (!facultyNotes?.trim()) throw new MeetingError('REJECTION_FEEDBACK_REQUIRED', 'Feedback is required when rejecting a MoM submission');
    meeting.status = 'rejected';
    meeting.rejectionReason = facultyNotes.trim();
    meeting.reviewedBy = new mongoose.Types.ObjectId(facultyId);
    meeting.reviewedAt = new Date();
    await meeting.save();

    await audit({
      actor: actor ?? { userId: facultyId },
      action: 'meeting.mom-reject',
      entity: 'MeetingLog',
      entityId: meeting._id,
      after: { rejectionReason: meeting.rejectionReason },
      termId: meeting.termId,
    });
    await notifyParticipants(meeting, 'meeting.mom-rejected', { reason: meeting.rejectionReason ?? '' }, facultyId);
    return meeting;
  }

  if (!meeting.momPdfUrl) throw new MeetingError('NOT_SUBMITTED', 'No MoM PDF is on file for this meeting');

  const faculty = await User.findById(facultyId).select('name email');
  const { data: sourcePdf } = await fetchStoredFile(meeting.momPdfUrl);

  let cert: Awaited<ReturnType<typeof getActiveSigningCertificate>>;
  try {
    cert = await getActiveSigningCertificate();
  } catch (error: any) {
    throw new MeetingError('MOM_SIGN_UNAVAILABLE', error.message ?? 'MoM signing is not configured on this environment');
  }

  let signResult: Awaited<ReturnType<typeof stampAndSignMom>>;
  try {
    signResult = await stampAndSignMom({
      pdf: sourcePdf,
      approverName: faculty?.name ?? 'faculty',
      approverEmail: faculty?.email ?? '',
      approvalDate: new Date(),
      documentId: meeting._id.toString(),
      notes: facultyNotes,
      verifyBaseUrl: `${FRONTEND_URL}/verify`,
      certificate: { p12: cert.p12, passphrase: cert.passphrase },
    });
  } catch (error) {
    if (error instanceof PdfStampError) throw new MeetingError('MOM_STAMP_FAILED', error.message);
    throw error;
  }

  const upload = await StorageService.uploadFile(signResult.signedPdf, `mom-signed-${meeting._id}.pdf`, 'mom', 'application/pdf');

  meeting.momSignedPdfUrl = upload.url;
  meeting.momPdfSha256 = signResult.originalPdfSha256;
  meeting.signingCertificateId = cert.record._id;
  meeting.status = 'approved';
  meeting.reviewedBy = new mongoose.Types.ObjectId(facultyId);
  meeting.reviewedAt = new Date();
  await meeting.save();

  await audit({
    actor: actor ?? { userId: facultyId },
    action: 'meeting.mom-approve',
    entity: 'MeetingLog',
    entityId: meeting._id,
    termId: meeting.termId,
  });
  await notifyParticipants(meeting, 'meeting.mom-approved', {}, facultyId);

  return meeting;
}

// ---------------------------------------------------------------------------
// Calendar + notification helpers
// ---------------------------------------------------------------------------

/**
 * Builds a real, type-aware event summary/description instead of a generic placeholder.
 * The event's actual start/end are always correct — Google just displays them in each
 * viewer's own account-level timezone setting, which we don't control. The first
 * description line spells out the intended local time with an explicit zone label so
 * it reads unambiguously regardless of the viewer's own Calendar timezone preference.
 */
async function buildCalendarEventContent(meeting: IMeetingLog): Promise<{ summary: string; description: string }> {
  let subject = 'Project Meeting';
  if (meeting.type === 'internal') {
    const group = meeting.groupId ? await Group.findById(meeting.groupId).select('groupName groupCode') : null;
    subject = `Internal Group Meeting${group ? ` — ${group.groupName || group.groupCode}` : ''}`;
  } else if (meeting.projectId) {
    const project = await Project.findById(meeting.projectId).select('title');
    subject = `Project Meeting${project?.title ? ` — ${project.title}` : ''}`;
  }

  const modeLine = meeting.mode === 'online'
    ? `Online${meeting.meetUrl ? ` — ${meeting.meetUrl}` : ''}`
    : `In-person${meeting.location ? ` — ${meeting.location}` : ''}`;

  const { timezone } = await getEffectiveSystemConfig(meeting.instituteId);
  const end = meeting.scheduledEndAt ?? meetingEndDate(meeting.startedAt, meeting.durationMinutes);
  const dateFmt = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit', hour12: true });
  const scheduledLine = `Scheduled: ${dateFmt.format(meeting.startedAt)}, ${timeFmt.format(meeting.startedAt)} – ${timeFmt.format(end)} (${timezone})`;

  const lines = [
    scheduledLine,
    meeting.type === 'internal' ? 'Internal group meeting (no faculty).' : 'Project supervisor meeting.',
    `Mode: ${modeLine}`,
  ];
  if (meeting.purpose) lines.push(`Purpose: ${meeting.purpose}`);

  return { summary: subject, description: lines.join('\n') };
}

/** Every other participant's email — invited as Google attendees on the organizer's event. */
async function otherParticipantEmails(meeting: IMeetingLog): Promise<string[]> {
  const otherIds = meetingParticipantIds(meeting).filter(id => id.toString() !== meeting.createdBy.toString());
  const users = await User.find({ _id: { $in: otherIds } }).select('email');
  return users.map(u => u.email).filter((e): e is string => !!e);
}

async function syncCreateCalendarEvents(meeting: IMeetingLog): Promise<void> {
  try {
    const end = meeting.scheduledEndAt ?? meetingEndDate(meeting.startedAt, meeting.durationMinutes);
    const { summary, description } = await buildCalendarEventContent(meeting);
    const { timezone } = await getEffectiveSystemConfig(meeting.instituteId);
    const refs = await createEventForOrganizer(meeting.createdBy, await otherParticipantEmails(meeting), {
      summary,
      description,
      start: meeting.startedAt,
      end,
      location: meeting.location,
      timeZone: timezone,
    });
    meeting.calendarEventIds = refs;
    await meeting.save();
  } catch (error) {
    logger.warn('Calendar sync (create) failed, continuing without it:', error);
  }
}

async function syncUpdateCalendarEvents(meeting: IMeetingLog): Promise<void> {
  try {
    const end = meeting.scheduledEndAt ?? meetingEndDate(meeting.startedAt, meeting.durationMinutes);
    const { summary, description } = await buildCalendarEventContent(meeting);
    const { timezone } = await getEffectiveSystemConfig(meeting.instituteId);
    await updateEventForParticipants(meeting.calendarEventIds as unknown as CalendarEventRef[], {
      summary,
      description,
      start: meeting.startedAt,
      end,
      location: meeting.location,
      timeZone: timezone,
      attendeeEmails: await otherParticipantEmails(meeting),
    });
  } catch (error) {
    logger.warn('Calendar sync (update) failed, continuing without it:', error);
  }
}

async function notifyParticipants(meeting: IMeetingLog, templateKey: string, data: Record<string, string>, excludeUserId?: string): Promise<void> {
  const recipients = new Set(meetingParticipantIds(meeting).map(id => id.toString()));
  if (excludeUserId) recipients.delete(excludeUserId);
  for (const userId of recipients) {
    await sendNotification({ userId, templateKey, data }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// Listing helpers
// ---------------------------------------------------------------------------

export async function listMeetingsForFaculty(facultyId: mongoose.Types.ObjectId) {
  return MeetingLog.find({ facultyId })
    .populate('groupId', 'groupCode groupName members')
    .populate('studentId', 'name email studentId')
    .populate('projectId', 'title projectId')
    .populate('attendees.studentId', 'name email studentId')
    .sort({ meetingDate: -1 });
}

/** Admin-wide, read-only meeting list (D9 Master Control tab) — no scoping, all meetings. */
export async function listMeetingsForAdmin(instituteId?: string) {
  const query = instituteId ? { instituteId } : {};
  return MeetingLog.find(query)
    .populate('facultyId', 'name email')
    .populate('groupId', 'groupCode groupName members')
    .populate('studentId', 'name email studentId')
    .populate('projectId', 'title projectId')
    .sort({ meetingDate: -1 });
}

export async function listMeetingsForStudent(userId: mongoose.Types.ObjectId) {
  const group = await Group.findOne({ members: userId });
  const query: any = group
    ? { $or: [{ groupId: group._id }, { type: 'internal', groupId: group._id }] }
    : { studentId: userId };
  return MeetingLog.find(query)
    .populate('facultyId', 'name email cabinLocation')
    .populate('projectId', 'title projectId')
    .populate('attendees.studentId', 'name email studentId')
    .sort({ meetingDate: -1 });
}

export async function getMeetingForUser(meetingId: string, userId: string) {
  const meeting = await MeetingLog.findById(meetingId)
    .populate('facultyId', 'name email cabinLocation')
    .populate('groupId', 'groupCode groupName members leaderId')
    .populate('attendees.studentId', 'name email studentId');
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (!isParticipant(meeting, userId)) throw new MeetingError('NOT_AUTHORIZED', 'You are not part of this meeting');
  return meeting;
}

/**
 * Streams MoM PDF bytes server-side for the web view-only renderer (D28/Phase 10). Deliberately
 * NOT a presigned R2 URL handed to the client — a presigned URL in the DOM can be opened directly
 * in a new tab, bypassing the canvas renderer entirely. Same participant-based authorization as
 * getMeetingForUser. M7: genuinely streamed now (piped through the route, never buffered into a
 * `Buffer` server-side) — the auth/existence checks below still run to completion (and can still
 * throw a normal MeetingError) before a single byte of the file is read, so the route's try/catch
 * still handles every failure that matters up to the point streaming actually starts.
 */
export async function getMomFileForUser(
  meetingId: string,
  userId: string,
  variant: 'draft' | 'signed'
): Promise<{ stream: Readable; contentType: string; contentLength?: number; filename: string }> {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (!isParticipant(meeting, userId)) throw new MeetingError('NOT_AUTHORIZED', 'You are not part of this meeting');

  const ref = variant === 'signed' ? meeting.momSignedPdfUrl : meeting.momPdfUrl;
  if (!ref) throw new MeetingError('NOT_SUBMITTED', `No ${variant} MoM PDF is on file for this meeting`);

  const { stream, contentType, contentLength } = await fetchStoredFileStream(ref);
  return { stream, contentType: contentType || 'application/pdf', contentLength, filename: `mom-${variant}-${meeting._id}.pdf` };
}

/**
 * Public verification lookup for the QR code printed on a signed MoM (D28/Phase 10). Deliberately
 * unauthenticated (it's meant to be reachable by anyone holding a printed/exported copy) and
 * deliberately minimal — it confirms a signature was issued by this system without exposing
 * meeting content, student names, or project details to an anonymous caller.
 */
export async function getMomVerificationInfo(meetingId: string) {
  const meeting = await MeetingLog.findById(meetingId)
    .populate('reviewedBy', 'name')
    .populate('signingCertificateId', 'version fingerprintSha256 status notBefore notAfter');
  if (!meeting || !meeting.momSignedPdfUrl) {
    throw new MeetingError('MEETING_NOT_FOUND', 'No signed document found for this ID');
  }

  const cert = meeting.signingCertificateId as any;
  const approver = meeting.reviewedBy as any;

  return {
    documentId: meeting._id.toString(),
    signed: true,
    approvedAt: meeting.reviewedAt,
    approverName: approver?.name ?? undefined,
    documentSha256: meeting.momPdfSha256,
    certificate: cert
      ? {
          version: cert.version,
          fingerprintSha256: cert.fingerprintSha256,
          status: cert.status,
          validFrom: cert.notBefore,
          validTo: cert.notAfter,
        }
      : undefined,
  };
}
