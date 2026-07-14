import mongoose from 'mongoose';
import axios from 'axios';
import { MeetingLog, IMeetingLog } from '../models/MeetingLog';
import { RescheduleRequest, IRescheduleRequest } from '../models/RescheduleRequest';
import { MeetingRequest, IMeetingRequest } from '../models/MeetingRequest';
import { Group } from '../models/Group';
import { Application } from '../models/Application';
import { Project } from '../models/Project';
import { User } from '../models/User';
import { TermTrack } from '../models/TermTrack';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import {
  createEventForParticipants,
  updateEventForParticipants,
  deleteEventForParticipants,
  CalendarEventRef,
} from './googleCalendarService';
import { escapeLatex, renderTemplate, buildAttendanceTableTex, compileLatex, CompileFile } from './texCompileService';
import { StorageService } from './storageService';
import { logger } from '../utils/logger';

/**
 * Central meeting lifecycle service (P4). Routes stay thin; every state
 * transition — schedule, faculty-controlled edit/cancel (item 27), end +
 * mandatory attendance (item 12), reschedule request/approve (item 10), MoM
 * submit/approve with the LaTeX pipeline (item 28) — lives here, audited and
 * notified, mirroring the pattern set by applicationPhaseService/joinRequestService.
 */

export class MeetingError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'MeetingError';
  }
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

async function meetingEndDate(start: Date): Promise<Date> {
  return new Date(start.getTime() + 30 * 60 * 1000); // default 30-min block for calendar events
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

export async function scheduleSupervisorMeeting(input: {
  scheduledBy: mongoose.Types.ObjectId;
  role: 'student' | 'faculty' | 'coordinator';
  projectId?: string | mongoose.Types.ObjectId;
  meetingDate: Date;
  mode: 'online' | 'in-person';
  location?: string;
  meetUrl?: string;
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

  const meeting = await MeetingLog.create({
    type: 'supervisor',
    groupId,
    studentId,
    projectId,
    termId,
    trackId,
    facultyId,
    createdBy: input.scheduledBy,
    meetingRequestId: input.meetingRequestId,
    attendees: attendeeIds.map(id => ({ studentId: id, present: false })),
    mode: input.mode,
    meetingDate: input.meetingDate,
    startedAt: input.meetingDate,
    location: input.location,
    meetUrl: input.meetUrl,
    status: 'scheduled',
  });

  await syncCreateCalendarEvents(meeting);

  await audit({
    actor: actor ?? { userId: input.scheduledBy },
    action: 'meeting.schedule',
    entity: 'MeetingLog',
    entityId: meeting._id,
    after: { projectId: projectId.toString(), meetingDate: input.meetingDate },
    termId,
  });

  const faculty = await User.findById(facultyId).select('name');
  for (const userId of attendeeIds) {
    await sendNotification({
      userId,
      templateKey: 'meeting.scheduled',
      data: { facultyName: faculty?.name ?? 'Your faculty', meetingDate: meeting.meetingDate.toISOString() },
    }).catch(() => undefined);
  }

  return meeting;
}

/** Internal, student-only meetings (item 11) — no faculty, no MoM/attendance surfaces. */
export async function scheduleInternalMeeting(input: {
  createdBy: mongoose.Types.ObjectId;
  meetingDate: Date;
  mode: 'online' | 'in-person';
  location?: string;
  meetUrl?: string;
}, actor?: AuditActor): Promise<IMeetingLog> {
  const group = await Group.findOne({ members: input.createdBy });
  if (!group) throw new MeetingError('NO_GROUP', 'Internal meetings require an active group');
  if (!group.assignedProjectId) throw new MeetingError('NO_ASSIGNED_PROJECT', 'Group has no assigned project yet');

  const project = await Project.findById(group.assignedProjectId).select('termId trackId');
  if (!project) throw new MeetingError('PROJECT_NOT_FOUND', 'Project not found');

  const meeting = await MeetingLog.create({
    type: 'internal',
    groupId: group._id,
    projectId: group.assignedProjectId,
    termId: project.termId,
    trackId: project.trackId,
    createdBy: input.createdBy,
    attendees: group.members.map(id => ({ studentId: id, present: false })),
    mode: input.mode,
    meetingDate: input.meetingDate,
    startedAt: input.meetingDate,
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
    termId: project.termId,
  });

  return meeting;
}

/** Bridges a confirmed P3 MeetingRequest into the full lifecycle when a project can be resolved. */
export async function createMeetingFromConfirmedRequest(request: IMeetingRequest): Promise<IMeetingLog | null> {
  if (request.confirmedSlotIndex === undefined) return null;
  const slot = request.proposedSlots[request.confirmedSlotIndex];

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
  if (!projectId) {
    // No resolvable project yet (request made before assignment) — the confirmed
    // slot stands on its own in the MeetingRequest UI; nothing more to bridge.
    return null;
  }

  try {
    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: request.facultyId,
      role: 'faculty',
      projectId,
      meetingDate: new Date(slot.start),
      mode: 'online',
      meetingRequestId: request._id,
    }, { userId: request.facultyId });
    request.resultingMeetingId = meeting._id;
    await request.save();
    return meeting;
  } catch (error) {
    logger.error('Failed to bridge confirmed MeetingRequest into a MeetingLog:', error);
    return null;
  }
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
}

export async function editMeeting(
  meetingId: string,
  actorId: string,
  updates: { meetingDate?: Date; mode?: 'online' | 'in-person'; location?: string; meetUrl?: string },
  actor?: AuditActor
): Promise<IMeetingLog> {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  assertCanManage(meeting, actorId);

  const before = { meetingDate: meeting.meetingDate, mode: meeting.mode, location: meeting.location, meetUrl: meeting.meetUrl };
  if (updates.meetingDate) { meeting.meetingDate = updates.meetingDate; meeting.startedAt = updates.meetingDate; }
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

  if (meeting.type === 'supervisor') {
    await notifyParticipants(meeting, 'meeting.edited', { meetingDate: meeting.meetingDate.toISOString() }, actorId);
  }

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

  if (meeting.type === 'supervisor') {
    await notifyParticipants(meeting, 'meeting.cancelled', { reason: reason ?? '' }, actorId);
  }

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
// MoM: template-driven leader form -> preview -> submit -> faculty approval (item 28)
// ---------------------------------------------------------------------------

const RESERVED_FIELD_KEYS = new Set(['attendanceTable', 'meetingDate', 'groupName', 'facultyName', 'projectTitle', 'signatureBlock']);

async function requireMomTemplate(trackId: mongoose.Types.ObjectId) {
  const track = await TermTrack.findById(trackId);
  const template = track?.templates?.mom;
  if (!template?.templateUrl) {
    throw new MeetingError('MOM_TEMPLATE_NOT_CONFIGURED', "This track's MoM template has not been set up by the admin yet");
  }
  return template;
}

function assertLeaderOrSolo(meeting: IMeetingLog, actorId: string, group: { leaderId: mongoose.Types.ObjectId } | null): void {
  if (meeting.groupId) {
    if (!group || group.leaderId.toString() !== actorId) {
      throw new MeetingError('NOT_GROUP_LEADER', 'Only the group leader can submit the MoM');
    }
  } else if (meeting.studentId?.toString() !== actorId) {
    throw new MeetingError('NOT_AUTHORIZED', 'You can only submit the MoM for your own meeting');
  }
}

function validateMomFields(fieldSpec: Array<{ key: string; label: string; minChars?: number; maxChars?: number; required?: boolean }>, values: Record<string, string>) {
  for (const spec of fieldSpec) {
    const value = values[spec.key] ?? '';
    if (spec.required && !value.trim()) {
      throw new MeetingError('MOM_FIELD_REQUIRED', `"${spec.label}" is required`);
    }
    if (spec.minChars && value.trim().length > 0 && value.trim().length < spec.minChars) {
      throw new MeetingError('MOM_FIELD_TOO_SHORT', `"${spec.label}" must be at least ${spec.minChars} characters`);
    }
    if (spec.maxChars && value.length > spec.maxChars) {
      throw new MeetingError('MOM_FIELD_TOO_LONG', `"${spec.label}" must be at most ${spec.maxChars} characters`);
    }
  }
}

async function buildRenderedTex(meeting: IMeetingLog, fieldValues: Record<string, string>, signatureBlock: string): Promise<string> {
  const track = await TermTrack.findById(meeting.trackId);
  const template = track?.templates?.mom;
  if (!template?.templateUrl) throw new MeetingError('MOM_TEMPLATE_NOT_CONFIGURED', "This track's MoM template is not configured");

  const { data: templateSource } = await axios.get<string>(template.templateUrl, { responseType: 'text', transformResponse: [(d) => d] });

  const [faculty, attendeeUsers, group] = await Promise.all([
    meeting.facultyId ? User.findById(meeting.facultyId).select('name') : null,
    User.find({ _id: { $in: meeting.attendees.map(a => a.studentId) } }).select('name'),
    meeting.groupId ? Group.findById(meeting.groupId).select('groupName groupCode') : null,
  ]);
  const project = await Project.findById(meeting.projectId).select('title');

  const attendanceRows = meeting.attendees.map(a => {
    const user = attendeeUsers.find(u => u._id.toString() === a.studentId.toString());
    return { name: user?.name ?? 'Unknown', present: a.present };
  });

  const escapedValues: Record<string, string> = {
    attendanceTable: buildAttendanceTableTex(attendanceRows),
    meetingDate: escapeLatex(meeting.meetingDate.toDateString()),
    groupName: escapeLatex(group?.groupName ?? group?.groupCode ?? ''),
    facultyName: escapeLatex(faculty?.name ?? ''),
    projectTitle: escapeLatex(project?.title ?? ''),
    signatureBlock,
  };
  for (const spec of template.fields) {
    if (RESERVED_FIELD_KEYS.has(spec.key)) continue;
    escapedValues[spec.key] = escapeLatex(fieldValues[spec.key] ?? '');
  }

  return renderTemplate(templateSource, escapedValues);
}

export async function getMomContext(meetingId: string, requesterId: string) {
  const meeting = await MeetingLog.findById(meetingId);
  if (!meeting) throw new MeetingError('MEETING_NOT_FOUND', 'Meeting not found');
  if (meeting.type !== 'supervisor') throw new MeetingError('NOT_SUPERVISOR_MEETING', 'Internal meetings have no MoM');
  const group = meeting.groupId ? await Group.findById(meeting.groupId).select('leaderId') : null;
  assertLeaderOrSolo(meeting, requesterId, group);
  if (meeting.status !== 'ended' && meeting.status !== 'rejected') {
    throw new MeetingError('NOT_READY_FOR_MOM', 'Attendance must be marked before the MoM can be filled in');
  }
  const template = await requireMomTemplate(meeting.trackId);
  return { meeting, fields: template.fields };
}

export async function previewMom(meetingId: string, requesterId: string, fieldValues: Record<string, string>): Promise<Buffer> {
  const { meeting, fields } = await getMomContext(meetingId, requesterId);
  validateMomFields(fields, fieldValues);
  const tex = await buildRenderedTex(meeting, fieldValues, '\\textit{(signature appears after faculty approval)}');
  const { pdf } = await compileLatex(tex);
  return pdf;
}

export async function submitMom(
  meetingId: string,
  requesterId: string,
  fieldValues: Record<string, string>,
  actor?: AuditActor
): Promise<IMeetingLog> {
  const { meeting, fields } = await getMomContext(meetingId, requesterId);
  validateMomFields(fields, fieldValues);

  const tex = await buildRenderedTex(meeting, fieldValues, '\\textit{(awaiting faculty approval)}');
  const { pdf } = await compileLatex(tex);

  const [pdfUpload, texUpload] = await Promise.all([
    StorageService.uploadFile(pdf, `mom-${meeting._id}.pdf`, 'mom', 'application/pdf'),
    StorageService.uploadFile(Buffer.from(tex, 'utf8'), `mom-${meeting._id}.tex`, 'mom', 'application/x-tex'),
  ]);

  meeting.momFields = fieldValues;
  meeting.momPdfUrl = pdfUpload.url;
  meeting.momTexUrl = texUpload.url;
  meeting.minutesOfMeeting = fields.map(f => `${f.label}: ${fieldValues[f.key] ?? ''}`).join('\n').slice(0, 5000);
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

  // Approval: recompile with the faculty's signature (or a typed fallback) baked in.
  const faculty = await User.findById(facultyId).select('name signatureUrl');
  const approvalDate = new Date().toDateString();
  let signatureBlock: string;
  const extraFiles: CompileFile[] = [];
  if (faculty?.signatureUrl) {
    try {
      const { data } = await axios.get(faculty.signatureUrl, { responseType: 'arraybuffer' });
      extraFiles.push({ name: 'signature.png', data: Buffer.from(data) });
      signatureBlock = `\\includegraphics[width=4cm]{signature.png}\\\\ ${escapeLatex(faculty.name ?? '')} -- ${escapeLatex(approvalDate)}`;
    } catch (error) {
      logger.warn('Failed to fetch faculty signature image, falling back to typed signature:', error);
      signatureBlock = `\\textit{Digitally approved by ${escapeLatex(faculty?.name ?? 'faculty')} on ${escapeLatex(approvalDate)}}`;
    }
  } else {
    signatureBlock = `\\textit{Digitally approved by ${escapeLatex(faculty?.name ?? 'faculty')} on ${escapeLatex(approvalDate)}}`;
  }

  const tex = await buildRenderedTex(meeting, meeting.momFields ?? {}, signatureBlock);
  const { pdf } = await compileLatex(tex, extraFiles);

  const [pdfUpload, texUpload] = await Promise.all([
    StorageService.uploadFile(pdf, `mom-signed-${meeting._id}.pdf`, 'mom', 'application/pdf'),
    StorageService.uploadFile(Buffer.from(tex, 'utf8'), `mom-signed-${meeting._id}.tex`, 'mom', 'application/x-tex'),
  ]);

  meeting.momSignedPdfUrl = pdfUpload.url;
  meeting.momSignedTexUrl = texUpload.url;
  meeting.status = 'approved';
  meeting.reviewedBy = new mongoose.Types.ObjectId(facultyId);
  meeting.reviewedAt = new Date();
  if (facultyNotes?.trim()) meeting.rejectionReason = undefined;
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

async function syncCreateCalendarEvents(meeting: IMeetingLog): Promise<void> {
  try {
    const end = await meetingEndDate(meeting.startedAt);
    const refs = await createEventForParticipants(meetingParticipantIds(meeting), {
      summary: 'Project meeting',
      description: meeting.location ? undefined : meeting.meetUrl,
      start: meeting.startedAt,
      end,
      location: meeting.location,
    });
    meeting.calendarEventIds = refs;
    await meeting.save();
  } catch (error) {
    logger.warn('Calendar sync (create) failed, continuing without it:', error);
  }
}

async function syncUpdateCalendarEvents(meeting: IMeetingLog): Promise<void> {
  try {
    const end = await meetingEndDate(meeting.startedAt);
    await updateEventForParticipants(meeting.calendarEventIds as unknown as CalendarEventRef[], {
      summary: 'Project meeting',
      start: meeting.startedAt,
      end,
      location: meeting.location,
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
