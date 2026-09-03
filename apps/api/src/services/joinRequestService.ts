import mongoose from 'mongoose';
import { JoinRequest, IJoinRequest, JoinRequestKind, IJoinConsent } from '../models/JoinRequest';
import { Group, IGroup } from '../models/Group';
import { Project } from '../models/Project';
import { Enrollment } from '../models/Enrollment';
import { Application } from '../models/Application';
import { User } from '../models/User';
import { generateGroupCode } from './groupService';
import { requireTrack, effectiveMaxSize, pendingJoinGroupCount, isUserAssignedOnTrack, ApplicationPhaseError } from './applicationPhaseService';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import { logger } from '../utils/logger';

/**
 * Join/merge engine (P3 item 6) — one consistent flow for every way people
 * combine during the application phase:
 *
 *   team-up        solo → solo (forms a new group)
 *   join-group     student → group vacancy (incl. accepted projects under cap)
 *   invite-student group → solo student
 *   merge-group    group → group (or group → solo leader's group)
 *   faculty-pick   faculty cherry-picks a student into their assigned project
 *
 * Consent chain per case is computed at creation; the join executes only when
 * every consent lands. Size checks run at creation AND execution (state can
 * change in between). Every step is audited and notified.
 */

const KIND_LABELS: Record<JoinRequestKind, string> = {
  'team-up': 'team-up request',
  'join-group': 'join request',
  'invite-student': 'group invitation',
  'merge-group': 'group merge request',
  'faculty-pick': 'project invitation',
};

export class JoinRequestError extends ApplicationPhaseError {}

interface CreateJoinRequestInput {
  kind: JoinRequestKind;
  initiatorId: mongoose.Types.ObjectId;
  trackId: string | mongoose.Types.ObjectId;
  targetUserId?: string | mongoose.Types.ObjectId;
  targetGroupId?: string | mongoose.Types.ObjectId;
  targetProjectId?: string | mongoose.Types.ObjectId;
  message?: string;
}

/** The student's current non-frozen group on a track, if any. */
async function findCurrentGroup(
  userId: mongoose.Types.ObjectId | string,
  trackId: string | mongoose.Types.ObjectId
): Promise<IGroup | null> {
  return Group.findOne({ members: userId, trackId });
}

async function requireEnrolled(
  userId: mongoose.Types.ObjectId | string,
  trackId: string | mongoose.Types.ObjectId
): Promise<void> {
  const enrollment = await Enrollment.findOne({ userId, trackId, status: 'active' });
  if (!enrollment) {
    throw new JoinRequestError('NOT_ENROLLED', 'The student is not enrolled in this track');
  }
}

function consent(role: IJoinConsent['role'], userId: mongoose.Types.ObjectId): IJoinConsent {
  return { role, userId, status: 'pending' } as IJoinConsent;
}

export async function createJoinRequest(
  input: CreateJoinRequestInput,
  actor?: AuditActor
): Promise<IJoinRequest> {
  const track = await requireTrack(input.trackId);
  const { kind, initiatorId } = input;
  const consents: IJoinConsent[] = [];
  let sourceGroup: IGroup | null = null;
  let targetGroup: IGroup | null = null;

  switch (kind) {
    case 'team-up': {
      if (!input.targetUserId) throw new JoinRequestError('TARGET_REQUIRED', 'targetUserId is required');
      if (input.targetUserId.toString() === initiatorId.toString()) {
        throw new JoinRequestError('SELF_TARGET', 'You cannot team up with yourself');
      }
      await requireEnrolled(initiatorId, track._id);
      await requireEnrolled(input.targetUserId, track._id);
      if (await findCurrentGroup(initiatorId, track._id)) {
        throw new JoinRequestError('ALREADY_IN_GROUP', 'You are already in a group on this track');
      }
      if (await findCurrentGroup(input.targetUserId, track._id)) {
        throw new JoinRequestError('TARGET_IN_GROUP', 'That student is already in a group');
      }
      // findCurrentGroup alone misses a solo-accepted student — acceptApplication's
      // solo branch never creates a Group, so they'd have no group to be "in"
      // even though they're already committed to a project.
      if (await isUserAssignedOnTrack(initiatorId, track._id)) {
        throw new JoinRequestError('ALREADY_ASSIGNED', 'You are already assigned to a project on this track');
      }
      if (await isUserAssignedOnTrack(input.targetUserId, track._id)) {
        throw new JoinRequestError('TARGET_ASSIGNED', 'That student already belongs to an accepted project');
      }
      consents.push(consent('target-student', new mongoose.Types.ObjectId(input.targetUserId.toString())));
      break;
    }

    case 'join-group': {
      if (!input.targetGroupId) throw new JoinRequestError('TARGET_REQUIRED', 'targetGroupId is required');
      await requireEnrolled(initiatorId, track._id);
      if (await findCurrentGroup(initiatorId, track._id)) {
        throw new JoinRequestError('ALREADY_IN_GROUP', 'You are already in a group on this track');
      }
      if (await isUserAssignedOnTrack(initiatorId, track._id)) {
        throw new JoinRequestError('ALREADY_ASSIGNED', 'You are already assigned to a project on this track');
      }
      targetGroup = await Group.findById(input.targetGroupId);
      if (!targetGroup || targetGroup.trackId.toString() !== track._id.toString()) {
        throw new JoinRequestError('GROUP_NOT_FOUND', 'Group not found on this track');
      }
      if (targetGroup.status === 'frozen') {
        throw new JoinRequestError('GROUP_FROZEN', 'This group is frozen');
      }
      assertVacancy(targetGroup, track, 1);

      // Once the group's project is accepted, who joins is the supervising
      // faculty's call, not the leader's — the leader only decides while the
      // group is still forming (no project assigned yet).
      if (targetGroup.assignedProjectId) {
        const facultyId = targetGroup.assignedFacultyId
          ?? (await Project.findById(targetGroup.assignedProjectId).select('facultyId'))?.facultyId;
        if (!facultyId) {
          throw new JoinRequestError('FACULTY_NOT_FOUND', 'Could not resolve the supervising faculty for this project');
        }
        consents.push(consent('faculty', facultyId));

        // Joining an already-assigned project's group is functionally an
        // application: it competes for the same per-student quota as a
        // regular application, so it must be checked here too.
        const maxApplications = track.groupRules.maxApplicationsPerStudent;
        const pendingApplications = await Application.countDocuments({
          studentId: initiatorId, trackId: track._id, status: 'pending',
        });
        const pendingJoinRequests = await pendingJoinGroupCount(initiatorId, track._id);
        if (pendingApplications + pendingJoinRequests + 1 > maxApplications) {
          throw new JoinRequestError(
            'QUOTA_EXCEEDED',
            `Application quota exceeded: ${pendingApplications + pendingJoinRequests} pending of a maximum ${maxApplications}. ` +
            `Cancel a pending application or request before sending another.`
          );
        }
      } else {
        consents.push(consent('target-leader', targetGroup.leaderId));
      }
      break;
    }

    case 'invite-student': {
      if (!input.targetUserId) throw new JoinRequestError('TARGET_REQUIRED', 'targetUserId is required');
      sourceGroup = await findCurrentGroup(initiatorId, track._id);
      if (!sourceGroup) throw new JoinRequestError('NO_GROUP', 'You are not in a group on this track');
      if (sourceGroup.leaderId.toString() !== initiatorId.toString()) {
        throw new JoinRequestError('NOT_LEADER', 'Only the group leader can invite students');
      }
      await requireEnrolled(input.targetUserId, track._id);
      if (await findCurrentGroup(input.targetUserId, track._id)) {
        throw new JoinRequestError('TARGET_IN_GROUP', 'That student is already in a group');
      }
      if (await isUserAssignedOnTrack(input.targetUserId, track._id)) {
        throw new JoinRequestError('TARGET_ASSIGNED', 'That student already belongs to an accepted project');
      }
      assertVacancy(sourceGroup, track, 1);
      consents.push(consent('target-student', new mongoose.Types.ObjectId(input.targetUserId.toString())));
      if (sourceGroup.assignedFacultyId) {
        consents.push(consent('faculty', sourceGroup.assignedFacultyId));
      }
      break;
    }

    case 'merge-group': {
      if (!input.targetGroupId) throw new JoinRequestError('TARGET_REQUIRED', 'targetGroupId is required');
      sourceGroup = await findCurrentGroup(initiatorId, track._id);
      if (!sourceGroup) throw new JoinRequestError('NO_GROUP', 'You are not in a group on this track');
      if (sourceGroup.leaderId.toString() !== initiatorId.toString()) {
        throw new JoinRequestError('NOT_LEADER', 'Only the group leader can request a merge');
      }
      if (sourceGroup.assignedProjectId) {
        throw new JoinRequestError('SOURCE_ASSIGNED', 'A group with an accepted project cannot merge into another group');
      }
      targetGroup = await Group.findById(input.targetGroupId);
      if (!targetGroup || targetGroup.trackId.toString() !== track._id.toString()) {
        throw new JoinRequestError('GROUP_NOT_FOUND', 'Target group not found on this track');
      }
      if (targetGroup._id.toString() === sourceGroup._id.toString()) {
        throw new JoinRequestError('SELF_TARGET', 'A group cannot merge into itself');
      }
      if (targetGroup.status === 'frozen') {
        throw new JoinRequestError('GROUP_FROZEN', 'The target group is frozen');
      }
      assertVacancy(targetGroup, track, sourceGroup.members.length);
      consents.push(consent('target-leader', targetGroup.leaderId));
      if (targetGroup.assignedFacultyId) {
        consents.push(consent('faculty', targetGroup.assignedFacultyId));
      }
      break;
    }

    case 'faculty-pick': {
      if (!input.targetUserId || !input.targetProjectId) {
        throw new JoinRequestError('TARGET_REQUIRED', 'targetUserId and targetProjectId are required');
      }
      const project = await Project.findOne({ _id: input.targetProjectId, facultyId: initiatorId });
      if (!project) {
        throw new JoinRequestError('PROJECT_NOT_FOUND', 'Project not found or does not belong to you');
      }
      if (project.status !== 'assigned' || !project.assignedTo) {
        throw new JoinRequestError('PROJECT_NOT_ASSIGNED', 'Students can only be picked into an already-assigned project');
      }
      await requireEnrolled(input.targetUserId, track._id);
      const targetCurrentGroup = await findCurrentGroup(input.targetUserId, track._id);
      // Enrollment-based, not just the target's current group: a solo-accepted
      // student has no Group document at all, so a Group-only check misses them.
      if (await isUserAssignedOnTrack(input.targetUserId, track._id)) {
        throw new JoinRequestError('TARGET_ASSIGNED', 'That student already belongs to an accepted project');
      }

      // assignedTo is the accepted Group, or the solo student's User id.
      targetGroup = await Group.findById(project.assignedTo);
      if (targetGroup) {
        assertVacancy(targetGroup, track, 1);
        consents.push(consent('target-student', new mongoose.Types.ObjectId(input.targetUserId.toString())));
        consents.push(consent('target-leader', targetGroup.leaderId));
      } else {
        // Solo-assigned project: picking a student will form a group, so the
        // current assignee must consent alongside the picked student.
        consents.push(consent('target-student', new mongoose.Types.ObjectId(input.targetUserId.toString())));
        consents.push(consent('target-leader', new mongoose.Types.ObjectId(project.assignedTo.toString())));
      }
      break;
    }
  }

  // One open request per (initiator, target) pair keeps the inboxes sane.
  const duplicate = await JoinRequest.findOne({
    kind,
    initiatorId,
    trackId: track._id,
    status: 'pending',
    ...(input.targetUserId ? { targetUserId: input.targetUserId } : {}),
    ...(input.targetGroupId ? { targetGroupId: input.targetGroupId } : {}),
    ...(input.targetProjectId ? { targetProjectId: input.targetProjectId } : {}),
  });
  if (duplicate) {
    throw new JoinRequestError('DUPLICATE_REQUEST', 'An identical request is already pending');
  }

  const request = await JoinRequest.create({
    termId: track.termId,
    trackId: track._id,
    kind,
    initiatorId,
    sourceGroupId: sourceGroup?._id,
    targetUserId: input.targetUserId,
    targetGroupId: targetGroup?._id ?? input.targetGroupId,
    targetProjectId: input.targetProjectId,
    message: input.message,
    consents,
  });

  await audit({
    actor: actor ?? { userId: initiatorId },
    action: `join-request.create.${kind}`,
    entity: 'JoinRequest',
    entityId: request._id,
    after: { kind, consents: consents.map(c => ({ role: c.role, userId: c.userId.toString() })) },
    termId: request.termId,
  });

  const initiator = await User.findById(initiatorId).select('name');
  for (const c of consents) {
    await sendNotification({
      userId: c.userId,
      templateKey: 'join-request.received',
      data: {
        kindLabel: KIND_LABELS[kind],
        initiatorName: initiator?.name ?? 'A student',
        groupName: (sourceGroup ?? targetGroup)?.groupName ?? (sourceGroup ?? targetGroup)?.groupCode,
      },
    }).catch(() => undefined);
  }

  return request;
}

function assertVacancy(group: IGroup, track: any, incoming: number): void {
  const cap = effectiveMaxSize(group, track);
  if (group.members.length + incoming > cap) {
    throw new JoinRequestError(
      'GROUP_FULL',
      `This would exceed the group's member cap of ${cap} (currently ${group.members.length}, adding ${incoming}). ` +
      `The supervising faculty can request a group-size extension.`
    );
  }
}

/**
 * Record one user's consent decision. Declining resolves the whole request;
 * the last pending acceptance triggers execution of the join.
 */
export async function decideJoinRequest(
  requestId: string | mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId,
  decision: 'accepted' | 'declined',
  actor?: AuditActor
): Promise<IJoinRequest> {
  const request = await JoinRequest.findById(requestId);
  if (!request) throw new JoinRequestError('REQUEST_NOT_FOUND', 'Request not found');
  if (request.status !== 'pending') {
    throw new JoinRequestError('REQUEST_RESOLVED', `This request is already ${request.status}`);
  }

  const myConsent = request.consents.find(
    c => c.userId.toString() === userId.toString() && c.status === 'pending'
  );
  if (!myConsent) {
    throw new JoinRequestError('NO_CONSENT_PENDING', 'You have no pending decision on this request');
  }

  myConsent.status = decision;
  myConsent.decidedAt = new Date();

  const decider = await User.findById(userId).select('name');

  if (decision === 'declined') {
    request.status = 'declined';
    request.resolvedAt = new Date();
    await request.save();
    await sendNotification({
      userId: request.initiatorId,
      templateKey: 'join-request.declined',
      data: { kindLabel: KIND_LABELS[request.kind], deciderName: decider?.name },
    }).catch(() => undefined);
  } else if (request.consents.every(c => c.status === 'accepted')) {
    await request.save();
    await executeJoin(request, actor);
    request.status = 'accepted';
    request.resolvedAt = new Date();
    await request.save();
    await sendNotification({
      userId: request.initiatorId,
      templateKey: 'join-request.accepted',
      data: { kindLabel: KIND_LABELS[request.kind] },
    }).catch(() => undefined);
  } else {
    await request.save();
  }

  await audit({
    actor: actor ?? { userId },
    action: `join-request.${decision}`,
    entity: 'JoinRequest',
    entityId: request._id,
    after: { status: request.status, decidedBy: userId.toString() },
    termId: request.termId,
  });

  return request;
}

export async function cancelJoinRequest(
  requestId: string | mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId,
  actor?: AuditActor
): Promise<IJoinRequest> {
  const request = await JoinRequest.findById(requestId);
  if (!request) throw new JoinRequestError('REQUEST_NOT_FOUND', 'Request not found');
  if (request.initiatorId.toString() !== userId.toString()) {
    throw new JoinRequestError('NOT_INITIATOR', 'Only the initiator can cancel this request');
  }
  if (request.status !== 'pending') {
    throw new JoinRequestError('REQUEST_RESOLVED', `This request is already ${request.status}`);
  }

  request.status = 'cancelled';
  request.resolvedAt = new Date();
  await request.save();

  await audit({
    actor: actor ?? { userId },
    action: 'join-request.cancel',
    entity: 'JoinRequest',
    entityId: request._id,
    termId: request.termId,
  });

  return request;
}

/** Requests awaiting a decision from this user. */
export async function getIncomingJoinRequests(userId: mongoose.Types.ObjectId) {
  return JoinRequest.find({ status: 'pending', consents: { $elemMatch: { userId, status: 'pending' } } })
    .populate('initiatorId', 'name email studentId department')
    .populate('targetUserId', 'name email studentId')
    .populate('sourceGroupId', 'groupName groupCode members')
    .populate('targetGroupId', 'groupName groupCode members')
    .populate('targetProjectId', 'projectId title')
    .sort({ createdAt: -1 });
}

export async function getOutgoingJoinRequests(
  userId: mongoose.Types.ObjectId,
  trackId?: string | mongoose.Types.ObjectId
) {
  const query: any = { initiatorId: userId };
  if (trackId) query.trackId = trackId;
  return JoinRequest.find(query)
    .populate('targetUserId', 'name email studentId')
    .populate('targetGroupId', 'groupName groupCode members')
    .populate('targetProjectId', 'projectId title')
    .sort({ createdAt: -1 });
}

// ---------------------------------------------------------------------------
// Execution — the actual member moves
// ---------------------------------------------------------------------------

/**
 * Perform the join. Re-validates group state and capacity (the world may have
 * changed since creation); throws JoinRequestError when no longer executable.
 */
async function executeJoin(request: IJoinRequest, actor?: AuditActor): Promise<void> {
  const track = await requireTrack(request.trackId);

  switch (request.kind) {
    case 'team-up': {
      const targetUserId = request.targetUserId!;
      for (const uid of [request.initiatorId, targetUserId]) {
        if (await findCurrentGroup(uid, track._id)) {
          throw new JoinRequestError('STATE_CHANGED', 'One of the students has since joined a group');
        }
        if (await isUserAssignedOnTrack(uid, track._id)) {
          throw new JoinRequestError('STATE_CHANGED', 'One of the students has since been accepted elsewhere');
        }
      }
      const groupCode = await generateGroupCode();
      const group = await Group.create({
        groupId: `GRP-${groupCode}`,
        groupCode,
        leaderId: request.initiatorId,
        members: [request.initiatorId, targetUserId],
        termId: request.termId,
        trackId: track._id,
        status: 2 >= Math.max(track.groupRules.minSize, 2) ? 'complete' : 'forming',
      });
      await absorbIntoGroup(group, [request.initiatorId, targetUserId], track, request, actor);
      break;
    }

    case 'join-group':
    case 'invite-student': {
      const joiningUserId = request.kind === 'join-group' ? request.initiatorId : request.targetUserId!;
      const groupId = request.kind === 'join-group' ? request.targetGroupId! : request.sourceGroupId!;
      const group = await Group.findById(groupId);
      if (!group) throw new JoinRequestError('STATE_CHANGED', 'The group no longer exists');
      if (await findCurrentGroup(joiningUserId, track._id)) {
        throw new JoinRequestError('STATE_CHANGED', 'The student has since joined another group');
      }
      if (await isUserAssignedOnTrack(joiningUserId, track._id)) {
        throw new JoinRequestError('STATE_CHANGED', 'The student has since been accepted elsewhere');
      }
      assertVacancy(group, track, 1);
      group.members.push(new mongoose.Types.ObjectId(joiningUserId.toString()));
      if (group.members.length >= Math.max(track.groupRules.minSize, 2) && group.status === 'forming') {
        group.status = 'complete';
      }
      await group.save();
      await absorbIntoGroup(group, [joiningUserId], track, request, actor);
      break;
    }

    case 'merge-group': {
      const sourceGroup = await Group.findById(request.sourceGroupId);
      const targetGroup = await Group.findById(request.targetGroupId);
      if (!sourceGroup || !targetGroup) {
        throw new JoinRequestError('STATE_CHANGED', 'One of the groups no longer exists');
      }
      // Mirrors the creation-time SOURCE_ASSIGNED guard — the source group
      // could have been accepted to a project while this merge sat pending.
      if (sourceGroup.assignedProjectId) {
        throw new JoinRequestError('STATE_CHANGED', 'The source group has since been accepted to a project');
      }
      assertVacancy(targetGroup, track, sourceGroup.members.length);

      const movedMembers = [...sourceGroup.members];
      targetGroup.members.push(...movedMembers);
      if (targetGroup.members.length >= Math.max(track.groupRules.minSize, 2) && targetGroup.status === 'forming') {
        targetGroup.status = 'complete';
      }
      await targetGroup.save();

      // The source group dissolves: its open applications go.
      await Application.deleteMany({ groupId: sourceGroup._id, status: { $in: ['pending'] } });
      await Group.findByIdAndDelete(sourceGroup._id);

      await audit({
        actor,
        action: 'join-request.merge.dissolve-source',
        entity: 'Group',
        entityId: sourceGroup._id,
        before: { groupCode: sourceGroup.groupCode, members: movedMembers.map(m => m.toString()) },
        after: { mergedInto: targetGroup._id.toString() },
        termId: request.termId,
      });

      await absorbIntoGroup(targetGroup, movedMembers, track, request, actor);
      break;
    }

    case 'faculty-pick': {
      const project = await Project.findById(request.targetProjectId);
      if (!project || project.status !== 'assigned' || !project.assignedTo) {
        throw new JoinRequestError('STATE_CHANGED', 'The project is no longer assigned');
      }
      const pickedUserId = request.targetUserId!;
      const currentGroup = await findCurrentGroup(pickedUserId, track._id);
      // Re-checked at execution time too — the request may have sat pending
      // long enough for the student to be accepted elsewhere in the interim.
      if (await isUserAssignedOnTrack(pickedUserId, track._id)) {
        throw new JoinRequestError('STATE_CHANGED', 'The student has since been accepted elsewhere');
      }

      let group = await Group.findById(project.assignedTo);
      if (!group) {
        // Solo-assigned project → form a group led by the current assignee.
        const groupCode = await generateGroupCode();
        group = await Group.create({
          groupId: `GRP-${groupCode}`,
          groupCode,
          leaderId: project.assignedTo,
          members: [project.assignedTo],
          termId: request.termId,
          trackId: track._id,
          status: 'approved',
          assignedProjectId: project._id,
          assignedFacultyId: project.facultyId,
        });
        await Enrollment.updateOne(
          { userId: project.assignedTo, trackId: track._id },
          { groupId: group._id, applicationPath: 'group' }
        );
        project.assignedTo = group._id;
        await project.save();
      }

      assertVacancy(group, track, 1);

      // Leaving a non-accepted group behind is allowed for a faculty pick.
      if (currentGroup) {
        currentGroup.members = currentGroup.members.filter(m => m.toString() !== pickedUserId.toString());
        if (currentGroup.leaderId.toString() === pickedUserId.toString() && currentGroup.members.length > 0) {
          currentGroup.leaderId = currentGroup.members[0];
        }
        if (currentGroup.members.length === 0) {
          await Application.deleteMany({ groupId: currentGroup._id, status: 'pending' });
          await Group.findByIdAndDelete(currentGroup._id);
        } else {
          if (currentGroup.members.length < Math.max(track.groupRules.minSize, 2)) {
            currentGroup.status = 'forming';
          }
          await currentGroup.save();
        }
      }

      group.members.push(new mongoose.Types.ObjectId(pickedUserId.toString()));
      await group.save();
      await absorbIntoGroup(group, [pickedUserId], track, request, actor);
      break;
    }
  }
}

/**
 * Post-join bookkeeping shared by every case: enrollments point at the group
 * (and its project/faculty when accepted), stale solo applications are removed,
 * everyone is notified, and the move is audited.
 */
async function absorbIntoGroup(
  group: IGroup,
  joinedUserIds: Array<mongoose.Types.ObjectId | string>,
  track: any,
  request: IJoinRequest,
  actor?: AuditActor
): Promise<void> {
  const update: any = { groupId: group._id, applicationPath: 'group' };
  if (group.assignedProjectId) update.projectId = group.assignedProjectId;
  if (group.assignedFacultyId) update.facultyId = group.assignedFacultyId;

  await Enrollment.updateMany(
    { userId: { $in: joinedUserIds }, trackId: track._id },
    { $set: update }
  );

  // Solo applications of joining members are superseded by the group's flow.
  const deleted = await Application.deleteMany({
    studentId: { $in: joinedUserIds },
    trackId: track._id,
    status: 'pending',
  });
  if (deleted.deletedCount) {
    logger.info(`Removed ${deleted.deletedCount} superseded solo applications on join`);
  }

  await audit({
    actor,
    action: `join-request.execute.${request.kind}`,
    entity: 'Group',
    entityId: group._id,
    after: {
      joined: joinedUserIds.map(u => u.toString()),
      memberCount: group.members.length,
      assignedProjectId: group.assignedProjectId?.toString(),
    },
    termId: request.termId,
  });

  const joinedUsers = await User.find({ _id: { $in: joinedUserIds } }).select('name');
  const joinedNames = joinedUsers.map(u => u.name).join(', ');
  for (const memberId of group.members) {
    if (joinedUserIds.some(j => j.toString() === memberId.toString())) continue;
    await sendNotification({
      userId: memberId,
      templateKey: 'group.member-joined',
      data: { memberName: joinedNames, groupName: group.groupName ?? group.groupCode },
    }).catch(() => undefined);
  }
}
