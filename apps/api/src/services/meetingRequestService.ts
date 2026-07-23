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
  mode?: 'online' | 'in-person';
  meetUrl?: string;
  location?: string;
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
    mode: input.mode,
    meetUrl: input.meetUrl,
    location: input.location,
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

/** Requester + (for group requests) every group member — the notification audience for a request's outcome. */
async function requesterAudience(request: IMeetingRequest): Promise<string[]> {
  const recipients = new Set<string>([request.requesterId.toString()]);
  if (request.groupId) {
    const group = await Group.findById(request.groupId).select('members');
    group?.members.forEach(m => recipients.add(m.toString()));
  }
  return [...recipients];
}

/**
 * Faculty responds to a pending request. Three outcomes:
 *  - declined
 *  - confirmed: accept a proposed slot as-is (optionally overriding mode/link/location),
 *    or accept using a counter time (`counterSlot` + `requiresApproval: false` — schedules
 *    immediately, no student sign-off needed)
 *  - counter-proposed: `counterSlot` + `requiresApproval: true` — proposes a different
 *    time/mode and waits for the student to accept/decline via respondCounterProposal;
 *    nothing is scheduled yet.
 */
export async function respondMeetingRequest(input: {
  requestId: string | mongoose.Types.ObjectId;
  facultyId: mongoose.Types.ObjectId;
  action: 'confirmed' | 'declined';
  slotIndex?: number;
  note?: string;
  mode?: 'online' | 'in-person';
  meetUrl?: string;
  location?: string;
  counterSlot?: { start: Date; durationMinutes?: number };
  requiresApproval?: boolean;
}, actor?: AuditActor): Promise<IMeetingRequest> {
  const request = await MeetingRequest.findById(input.requestId);
  if (!request) throw new MeetingRequestError('REQUEST_NOT_FOUND', 'Meeting request not found');
  if (request.facultyId.toString() !== input.facultyId.toString()) {
    throw new MeetingRequestError('NOT_YOUR_REQUEST', 'This meeting request is not addressed to you');
  }
  if (request.status !== 'pending') {
    throw new MeetingRequestError('REQUEST_RESOLVED', `This request is already ${request.status}`);
  }

  if (input.action === 'declined') {
    request.status = 'declined';
    request.facultyNote = input.note;
    request.respondedAt = new Date();
    await request.save();

    await audit({
      actor: actor ?? { userId: input.facultyId },
      action: 'meeting-request.declined',
      entity: 'MeetingRequest',
      entityId: request._id,
      after: { status: 'declined' },
      termId: request.termId,
    });

    const faculty = await User.findById(input.facultyId).select('name');
    for (const userId of await requesterAudience(request)) {
      await sendNotification({
        userId,
        templateKey: 'meeting-request.declined',
        data: { facultyName: faculty?.name ?? 'The faculty', note: input.note },
      }).catch(() => undefined);
    }
    return request;
  }

  if (input.counterSlot && new Date(input.counterSlot.start).getTime() <= Date.now()) {
    throw new MeetingRequestError('SLOT_IN_PAST', 'Proposed slot must be in the future');
  }

  if (input.counterSlot && input.requiresApproval) {
    request.status = 'counter-proposed';
    request.counterSlot = input.counterSlot;
    request.counterMode = input.mode;
    request.counterMeetUrl = input.meetUrl;
    request.counterLocation = input.location;
    request.counterNote = input.note;
    request.respondedAt = new Date();
    await request.save();

    await audit({
      actor: actor ?? { userId: input.facultyId },
      action: 'meeting-request.counter-propose',
      entity: 'MeetingRequest',
      entityId: request._id,
      after: { status: 'counter-proposed', counterSlot: input.counterSlot.start },
      termId: request.termId,
    });

    for (const userId of await requesterAudience(request)) {
      await sendNotification({
        userId,
        templateKey: 'meeting-request.counter-proposed',
        data: { slot: new Date(input.counterSlot.start).toISOString(), note: input.note },
      }).catch(() => undefined);
    }
    return request;
  }

  if (input.counterSlot) {
    request.counterSlot = input.counterSlot;
    request.counterMode = input.mode;
    request.counterMeetUrl = input.meetUrl;
    request.counterLocation = input.location;
  } else {
    const idx = input.slotIndex ?? 0;
    if (idx < 0 || idx >= request.proposedSlots.length) {
      throw new MeetingRequestError('INVALID_SLOT_INDEX', 'slotIndex does not match a proposed slot');
    }
    request.confirmedSlotIndex = idx;
    if (input.mode) request.mode = input.mode;
    if (input.meetUrl) request.meetUrl = input.meetUrl;
    if (input.location) request.location = input.location;
  }
  request.status = 'confirmed';
  request.facultyNote = input.note;
  request.respondedAt = new Date();

  // P4: bridge into a real MeetingLog + calendar sync — always, whether or not a
  // project has been assigned yet (see createMeetingFromConfirmedRequest's own
  // comment). Deliberately called BEFORE any `request.save()` here: it persists
  // `request` itself (status + resultingMeetingId together) only once the bridge
  // actually succeeds, so a thrown MeetingError (e.g. SLOT_CONFLICT) leaves this
  // request exactly as it was — still pending — instead of "confirming" nothing.
  const { createMeetingFromConfirmedRequest } = await import('./meetingService');
  await createMeetingFromConfirmedRequest(request);

  await audit({
    actor: actor ?? { userId: input.facultyId },
    action: 'meeting-request.confirmed',
    entity: 'MeetingRequest',
    entityId: request._id,
    after: { status: 'confirmed', slotIndex: request.confirmedSlotIndex },
    termId: request.termId,
  });

  const faculty = await User.findById(input.facultyId).select('name');
  const slot = request.counterSlot?.start
    ?? (request.confirmedSlotIndex !== undefined ? request.proposedSlots[request.confirmedSlotIndex].start : undefined);
  for (const userId of await requesterAudience(request)) {
    await sendNotification({
      userId,
      templateKey: 'meeting-request.confirmed',
      data: { facultyName: faculty?.name ?? 'The faculty', slot: slot ? new Date(slot).toISOString() : undefined, note: input.note },
    }).catch(() => undefined);
  }

  return request;
}

/** Student accepts or declines a faculty counter-proposal raised via respondMeetingRequest. */
export async function respondCounterProposal(input: {
  requestId: string | mongoose.Types.ObjectId;
  requesterId: mongoose.Types.ObjectId;
  action: 'accept' | 'decline';
}, actor?: AuditActor): Promise<IMeetingRequest> {
  const request = await MeetingRequest.findById(input.requestId);
  if (!request) throw new MeetingRequestError('REQUEST_NOT_FOUND', 'Meeting request not found');
  if (request.requesterId.toString() !== input.requesterId.toString()) {
    throw new MeetingRequestError('NOT_INITIATOR', 'Only the requester can respond to this counter-proposal');
  }
  if (request.status !== 'counter-proposed') {
    throw new MeetingRequestError('REQUEST_RESOLVED', `This request is not awaiting a counter-proposal response (currently ${request.status})`);
  }

  if (input.action === 'decline') {
    request.status = 'declined';
    request.respondedAt = new Date();
    await request.save();

    await audit({
      actor: actor ?? { userId: input.requesterId },
      action: 'meeting-request.counter-decline',
      entity: 'MeetingRequest',
      entityId: request._id,
      termId: request.termId,
    });

    const requester = await User.findById(input.requesterId).select('name');
    await sendNotification({
      userId: request.facultyId,
      templateKey: 'meeting-request.counter-declined',
      data: { requesterName: requester?.name ?? 'The student' },
    }).catch(() => undefined);

    return request;
  }

  request.status = 'confirmed';
  request.respondedAt = new Date();

  // Same ordering rationale as respondMeetingRequest's confirm branch: the bridge
  // saves `request` itself on success, so a thrown error leaves it untouched.
  const { createMeetingFromConfirmedRequest } = await import('./meetingService');
  await createMeetingFromConfirmedRequest(request);

  await audit({
    actor: actor ?? { userId: input.requesterId },
    action: 'meeting-request.counter-accept',
    entity: 'MeetingRequest',
    entityId: request._id,
    termId: request.termId,
  });

  await sendNotification({
    userId: request.facultyId,
    templateKey: 'meeting-request.counter-accepted',
    data: { slot: request.counterSlot ? new Date(request.counterSlot.start).toISOString() : undefined },
  }).catch(() => undefined);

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
