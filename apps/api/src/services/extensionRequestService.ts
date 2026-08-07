import mongoose from 'mongoose';
import { GroupSizeExtensionRequest, IGroupSizeExtensionRequest } from '../models/GroupSizeExtensionRequest';
import { Group } from '../models/Group';
import { Project } from '../models/Project';
import { TermTrack } from '../models/TermTrack';
import { effectiveMaxSize, ApplicationPhaseError } from './applicationPhaseService';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import { getTermIdsForInstitute } from './instituteService';

/**
 * Group-size extension requests (P3 item 6): the supervising faculty asks the
 * coordinator/admin to raise one group's member cap beyond the track rule.
 * Approval writes Group.maxSizeOverride; every join/merge check follows it.
 */

export class ExtensionRequestError extends ApplicationPhaseError {}

export async function createExtensionRequest(input: {
  facultyId: mongoose.Types.ObjectId;
  projectId: string | mongoose.Types.ObjectId;
  requestedMaxSize: number;
  reason: string;
}, actor?: AuditActor): Promise<IGroupSizeExtensionRequest> {
  const project = await Project.findOne({ _id: input.projectId, facultyId: input.facultyId });
  if (!project) {
    throw new ExtensionRequestError('PROJECT_NOT_FOUND', 'Project not found or does not belong to you');
  }
  if (project.status !== 'assigned' || !project.assignedTo) {
    throw new ExtensionRequestError('PROJECT_NOT_ASSIGNED', 'Extensions apply to projects with an accepted group');
  }

  const group = await Group.findById(project.assignedTo);
  if (!group) {
    throw new ExtensionRequestError('GROUP_NOT_FOUND', 'The accepted group for this project no longer exists');
  }

  const track = await TermTrack.findById(project.trackId);
  if (!track || track.status === 'archived') {
    throw new ExtensionRequestError('TRACK_INVALID', 'Track not found or archived');
  }

  const currentMax = effectiveMaxSize(group, track);
  if (input.requestedMaxSize <= currentMax) {
    throw new ExtensionRequestError(
      'NOT_AN_EXTENSION',
      `Requested cap must exceed the current cap of ${currentMax}`
    );
  }

  const existing = await GroupSizeExtensionRequest.findOne({ groupId: group._id, status: 'pending' });
  if (existing) {
    throw new ExtensionRequestError('DUPLICATE_REQUEST', 'A pending extension request already exists for this group');
  }

  const request = await GroupSizeExtensionRequest.create({
    termId: project.termId,
    trackId: project.trackId,
    groupId: group._id,
    projectId: project._id,
    facultyId: input.facultyId,
    currentMaxSize: currentMax,
    requestedMaxSize: input.requestedMaxSize,
    reason: input.reason,
  });

  await audit({
    actor: actor ?? { userId: input.facultyId },
    action: 'extension-request.create',
    entity: 'GroupSizeExtensionRequest',
    entityId: request._id,
    after: { groupId: group._id.toString(), currentMax, requestedMaxSize: input.requestedMaxSize },
    termId: request.termId,
  });

  return request;
}

export async function decideExtensionRequest(
  requestId: string | mongoose.Types.ObjectId,
  deciderId: mongoose.Types.ObjectId,
  decision: 'approved' | 'rejected',
  note?: string,
  actor?: AuditActor,
  /** G8: non-admin decider's own institute — undefined (admin) skips the check, GD8. */
  deciderInstituteId?: string
): Promise<IGroupSizeExtensionRequest> {
  const request = await GroupSizeExtensionRequest.findById(requestId);
  if (!request) throw new ExtensionRequestError('REQUEST_NOT_FOUND', 'Extension request not found');
  if (deciderInstituteId) {
    const termIds = await getTermIdsForInstitute(deciderInstituteId);
    if (!termIds.includes(request.termId.toString())) {
      throw new ExtensionRequestError('REQUEST_NOT_FOUND', 'Extension request not found');
    }
  }
  if (request.status !== 'pending') {
    throw new ExtensionRequestError('REQUEST_RESOLVED', `This request is already ${request.status}`);
  }

  request.status = decision;
  request.decidedBy = deciderId;
  request.decidedAt = new Date();
  request.decisionNote = note;
  await request.save();

  let newMaxSize: number | undefined;
  if (decision === 'approved') {
    const group = await Group.findById(request.groupId);
    if (!group) {
      throw new ExtensionRequestError('GROUP_NOT_FOUND', 'The group for this request no longer exists');
    }
    group.maxSizeOverride = request.requestedMaxSize;
    await group.save();
    newMaxSize = request.requestedMaxSize;
  }

  await audit({
    actor: actor ?? { userId: deciderId },
    action: `extension-request.${decision}`,
    entity: 'GroupSizeExtensionRequest',
    entityId: request._id,
    before: { currentMaxSize: request.currentMaxSize },
    after: { status: decision, newMaxSize },
    termId: request.termId,
  });

  const project = await Project.findById(request.projectId).select('title');
  await sendNotification({
    userId: request.facultyId,
    templateKey: 'extension.decided',
    data: {
      approved: decision === 'approved',
      projectTitle: project?.title ?? 'your project',
      newMaxSize,
      note,
    },
  }).catch(() => undefined);

  return request;
}

export async function listExtensionRequests(filters: {
  status?: IGroupSizeExtensionRequest['status'];
  trackId?: string | mongoose.Types.ObjectId;
  facultyId?: mongoose.Types.ObjectId;
  /** G8: coordinator/admin-only listing, scoped to one institute's terms via termId. */
  termIds?: string[];
}) {
  const query: any = {};
  if (filters.status) query.status = filters.status;
  if (filters.trackId) query.trackId = filters.trackId;
  if (filters.facultyId) query.facultyId = filters.facultyId;
  if (filters.termIds) query.termId = { $in: filters.termIds };

  return GroupSizeExtensionRequest.find(query)
    .populate('facultyId', 'name email facultyId')
    .populate('projectId', 'projectId title')
    .populate({ path: 'groupId', select: 'groupName groupCode members maxSizeOverride', populate: { path: 'members', select: 'name' } })
    .populate('decidedBy', 'name email')
    .sort({ createdAt: -1 });
}
