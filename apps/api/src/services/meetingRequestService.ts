import mongoose from 'mongoose';
import { MeetingRequest, IMeetingRequest, IProposedSlot } from '../models/MeetingRequest';
import { Group } from '../models/Group';
import { Enrollment } from '../models/Enrollment';
import { User } from '../models/User';
import { requireTrack, ApplicationPhaseError } from './applicationPhaseService';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';

/**
 * Application-phase meeting requests (P3): students propose 1–3 slots to a
 * faculty member; the faculty confirms one or declines. This is the minimal
 * request/confirm core the plan calls for — P4 extends it into the full
 * meetings system rather than replacing it.
 */

export class MeetingRequestError extends ApplicationPhaseError {}

export async function createMeetingRequest(input: {
  requesterId: mongoose.Types.ObjectId;
  trackId: string | mongoose.Types.ObjectId;
  facultyId: string | mongoose.Types.ObjectId;
  projectId?: string | mongoose.Types.ObjectId;
  purpose?: string;
  proposedSlots: IProposedSlot[];
}, actor?: AuditActor): Promise<IMeetingRequest> {
  const track = await requireTrack(input.trackId);

  const enrollment = await Enrollment.findOne({
    userId: input.requesterId,
    trackId: track._id,
    status: 'active',
  });
  if (!enrollment) {
    throw new MeetingRequestError('NOT_ENROLLED', 'You are not enrolled in this track');
  }

  const faculty = await User.findById(input.facultyId).select('name role');
  if (!faculty || faculty.role !== 'faculty') {
    throw new MeetingRequestError('FACULTY_NOT_FOUND', 'Faculty member not found');
  }

  if (!input.proposedSlots?.length || input.proposedSlots.length > 3) {
    throw new MeetingRequestError('INVALID_SLOTS', 'Propose between 1 and 3 slots');
  }
  const now = Date.now();
  for (const slot of input.proposedSlots) {
    if (new Date(slot.start).getTime() <= now) {
      throw new MeetingRequestError('SLOT_IN_PAST', 'Proposed slots must be in the future');
    }
  }

  const group = await Group.findOne({ members: input.requesterId, trackId: track._id });

  const request = await MeetingRequest.create({
    termId: track.termId,
    trackId: track._id,
    facultyId: input.facultyId,
    requesterId: input.requesterId,
    groupId: group?._id,
    projectId: input.projectId,
    purpose: input.purpose,
    proposedSlots: input.proposedSlots,
  });

  await audit({
    actor: actor ?? { userId: input.requesterId },
    action: 'meeting-request.create',
    entity: 'MeetingRequest',
    entityId: request._id,
    after: { facultyId: input.facultyId.toString(), slots: input.proposedSlots.length },
    termId: request.termId,
  });

  const requester = await User.findById(input.requesterId).select('name');
  await sendNotification({
    userId: input.facultyId,
    templateKey: 'meeting-request.received',
    data: {
      requesterName: requester?.name ?? 'A student',
      groupName: group?.groupName ?? group?.groupCode,
      purpose: input.purpose,
    },
  }).catch(() => undefined);

  return request;
}

export async function respondMeetingRequest(input: {
  requestId: string | mongoose.Types.ObjectId;
  facultyId: mongoose.Types.ObjectId;
  action: 'confirmed' | 'declined';
  slotIndex?: number;
  note?: string;
}, actor?: AuditActor): Promise<IMeetingRequest> {
  const request = await MeetingRequest.findById(input.requestId);
  if (!request) throw new MeetingRequestError('REQUEST_NOT_FOUND', 'Meeting request not found');
  if (request.facultyId.toString() !== input.facultyId.toString()) {
    throw new MeetingRequestError('NOT_YOUR_REQUEST', 'This meeting request is not addressed to you');
  }
  if (request.status !== 'pending') {
    throw new MeetingRequestError('REQUEST_RESOLVED', `This request is already ${request.status}`);
  }

  if (input.action === 'confirmed') {
    const idx = input.slotIndex ?? 0;
    if (idx < 0 || idx >= request.proposedSlots.length) {
      throw new MeetingRequestError('INVALID_SLOT_INDEX', 'slotIndex does not match a proposed slot');
    }
    request.confirmedSlotIndex = idx;
  }
  request.status = input.action;
  request.facultyNote = input.note;
  request.respondedAt = new Date();
  await request.save();

  if (input.action === 'confirmed') {
    // P4: bridge into the full meeting lifecycle when a project can be resolved
    // (e.g. request raised after project assignment). Best-effort — a request
    // raised during marketplace browsing, before any project exists, simply
    // has no resulting meeting yet.
    const { createMeetingFromConfirmedRequest } = await import('./meetingService');
    await createMeetingFromConfirmedRequest(request);
  }

  await audit({
    actor: actor ?? { userId: input.facultyId },
    action: `meeting-request.${input.action}`,
    entity: 'MeetingRequest',
    entityId: request._id,
    after: { status: input.action, slotIndex: request.confirmedSlotIndex },
    termId: request.termId,
  });

  const faculty = await User.findById(input.facultyId).select('name');
  const slot = request.confirmedSlotIndex !== undefined
    ? new Date(request.proposedSlots[request.confirmedSlotIndex].start).toISOString()
    : undefined;

  // Notify the requester and, for group requests, every member.
  const recipients = new Set<string>([request.requesterId.toString()]);
  if (request.groupId) {
    const group = await Group.findById(request.groupId).select('members');
    group?.members.forEach(m => recipients.add(m.toString()));
  }
  for (const userId of recipients) {
    await sendNotification({
      userId,
      templateKey: input.action === 'confirmed' ? 'meeting-request.confirmed' : 'meeting-request.declined',
      data: { facultyName: faculty?.name ?? 'The faculty', slot, note: input.note },
    }).catch(() => undefined);
  }

  return request;
}

export async function cancelMeetingRequest(
  requestId: string | mongoose.Types.ObjectId,
  requesterId: mongoose.Types.ObjectId,
  actor?: AuditActor
): Promise<IMeetingRequest> {
  const request = await MeetingRequest.findById(requestId);
  if (!request) throw new MeetingRequestError('REQUEST_NOT_FOUND', 'Meeting request not found');
  if (request.requesterId.toString() !== requesterId.toString()) {
    throw new MeetingRequestError('NOT_INITIATOR', 'Only the requester can cancel this meeting request');
  }
  if (request.status !== 'pending') {
    throw new MeetingRequestError('REQUEST_RESOLVED', `This request is already ${request.status}`);
  }

  request.status = 'cancelled';
  request.respondedAt = new Date();
  await request.save();

  await audit({
    actor: actor ?? { userId: requesterId },
    action: 'meeting-request.cancel',
    entity: 'MeetingRequest',
    entityId: request._id,
    termId: request.termId,
  });

  return request;
}

export async function listMeetingRequestsForFaculty(
  facultyId: mongoose.Types.ObjectId,
  status?: IMeetingRequest['status']
) {
  const query: any = { facultyId };
  if (status) query.status = status;
  return MeetingRequest.find(query)
    .populate('requesterId', 'name email studentId department')
    .populate('groupId', 'groupName groupCode members')
    .populate('projectId', 'projectId title')
    .sort({ createdAt: -1 });
}

export async function listMeetingRequestsForStudent(
  userId: mongoose.Types.ObjectId,
  trackId?: string | mongoose.Types.ObjectId
) {
  const groups = await Group.find({ members: userId }).select('_id');
  const query: any = {
    $or: [{ requesterId: userId }, { groupId: { $in: groups.map(g => g._id) } }],
  };
  if (trackId) {
    query.trackId = trackId;
  }
  return MeetingRequest.find(query)
    .populate('facultyId', 'name email facultyId cabinLocation')
    .populate('projectId', 'projectId title')
    .sort({ createdAt: -1 });
}
