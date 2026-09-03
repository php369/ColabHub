import mongoose from 'mongoose';
import { Enrollment, IEnrollment } from '../models/Enrollment';
import { Group } from '../models/Group';
import { Application } from '../models/Application';
import { JoinRequest } from '../models/JoinRequest';
import { MeetingRequest } from '../models/MeetingRequest';
import { TermTrack, ITermTrack } from '../models/TermTrack';
import { User } from '../models/User';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import { logger } from '../utils/logger';

/**
 * Application-phase state machine (P3 item 8 — the split flow).
 *
 * choose solo/group → (group) formation → meetings + applications unlock.
 * The choice is locked on the student's Enrollment; the only ways out are the
 * join/merge engine (sanctioned transitions) or restartApplicationPhase, which
 * hard-deletes the student's progress behind a strong client-side warning.
 */

export class ApplicationPhaseError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'ApplicationPhaseError';
  }
}

async function requireActiveEnrollment(
  userId: mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId
): Promise<IEnrollment> {
  const enrollment = await Enrollment.findOne({ userId, trackId, status: 'active' });
  if (!enrollment) {
    throw new ApplicationPhaseError('NOT_ENROLLED', 'You are not enrolled in this track');
  }
  return enrollment;
}

export async function requireTrack(trackId: string | mongoose.Types.ObjectId): Promise<ITermTrack> {
  const track = await TermTrack.findById(trackId);
  if (!track) throw new ApplicationPhaseError('TRACK_NOT_FOUND', 'Track not found');
  if (track.status === 'archived') {
    throw new ApplicationPhaseError('TRACK_ARCHIVED', 'This track has been archived');
  }
  return track;
}

/** Effective member cap for a group: extension override beats the track rule. */
export function effectiveMaxSize(group: { maxSizeOverride?: number }, track: ITermTrack): number {
  return group.maxSizeOverride ?? track.groupRules.maxSize;
}

/**
 * Count of a student's pending 'join-group' requests on a track. The only
 * place these are created (Marketplace's "Request to join") targets a group
 * whose project is already assigned, so in practice every one of these is an
 * open bid for a project seat — the same as a pending Application — and
 * counts toward the same per-student quota. Only a groupless student can have
 * one (join-group requires no current group).
 */
export async function pendingJoinGroupCount(
  userId: mongoose.Types.ObjectId | string,
  trackId: string | mongoose.Types.ObjectId
): Promise<number> {
  return JoinRequest.countDocuments({ kind: 'join-group', initiatorId: userId, trackId, status: 'pending' });
}

/**
 * Is this user currently assigned to a project on this track — the
 * authoritative "already spoken for" check, regardless of which application
 * or join-request got them there. `Enrollment.projectId` is set on every
 * acceptance path (solo acceptApplication, group acceptApplication,
 * join-engine absorbIntoGroup, carry-forward approval) so it alone would
 * normally be enough — but a solo-accepted student has no Group document at
 * all (acceptApplication's solo branch never creates one), so a caller that
 * only checked Group.assignedProjectId would miss them entirely. Checking
 * both closes that gap without assuming either path is exhaustive.
 */
export async function isUserAssignedOnTrack(
  userId: mongoose.Types.ObjectId | string,
  trackId: string | mongoose.Types.ObjectId
): Promise<boolean> {
  const enrollment = await Enrollment.findOne({ userId, trackId, status: 'active' }).select('projectId');
  if (enrollment?.projectId) return true;
  const group = await Group.findOne({ members: userId, trackId }).select('assignedProjectId');
  return !!group?.assignedProjectId;
}

/**
 * Choosing the solo path voids every team-up-style invitation currently on the
 * student's table: an accept afterwards would silently re-flip their just-locked
 * path back to 'group' (absorbIntoGroup sets applicationPath: 'group' on every
 * joined member). Incoming team-up / group invitations they'd need to consent to
 * are declined; their own outgoing team-up requests are cancelled. Group-path
 * choosers are untouched — those requests stay live and visible in formation.
 *
 * Mirrors restartApplicationPhase: bulk-resolve, then a best-effort notify pass.
 * The `status: 'pending'` filter makes it race-safe against a concurrent accept
 * without per-request bookkeeping. Returns the counts for the caller's audit.
 */
async function voidTeamUpInvitesOnSoloChoice(
  userId: mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId
): Promise<{ declinedIds: string[]; cancelledIds: string[] }> {
  const KIND_LABEL: Record<string, string> = {
    'team-up': 'team-up request',
    'invite-student': 'group invitation',
  };

  // Incoming: a still-pending consent of mine on a team-up / group invitation.
  const incoming = await JoinRequest.find({
    trackId,
    status: 'pending',
    kind: { $in: ['team-up', 'invite-student'] },
    consents: { $elemMatch: { userId, status: 'pending' } },
  });
  // Outgoing: team-up requests I initiated (invite-student needs a group, which
  // a path-choosing student can't have, so only team-up is possible here).
  const outgoing = await JoinRequest.find({
    trackId,
    status: 'pending',
    kind: 'team-up',
    initiatorId: userId,
  });

  const now = new Date();
  for (const req of incoming) {
    const mine = req.consents.find(
      c => c.userId.toString() === userId.toString() && c.status === 'pending'
    );
    if (mine) {
      mine.status = 'declined';
      mine.decidedAt = now;
    }
    req.status = 'declined';
    req.resolvedAt = now;
    await req.save();
  }
  if (outgoing.length) {
    await JoinRequest.updateMany(
      { _id: { $in: outgoing.map(r => r._id) }, status: 'pending' },
      { status: 'cancelled', resolvedAt: now }
    );
  }

  const me = await User.findById(userId).select('name');
  for (const req of incoming) {
    await sendNotification({
      userId: req.initiatorId,
      templateKey: 'join-request.declined',
      data: { kindLabel: KIND_LABEL[req.kind] ?? 'request', deciderName: me?.name },
    }).catch(() => undefined);
  }
  for (const req of outgoing) {
    for (const c of req.consents) {
      await sendNotification({
        userId: c.userId,
        templateKey: 'join-request.declined',
        data: { kindLabel: KIND_LABEL[req.kind] ?? 'request', deciderName: me?.name },
      }).catch(() => undefined);
    }
  }

  return {
    declinedIds: incoming.map(r => r._id.toString()),
    cancelledIds: outgoing.map(r => r._id.toString()),
  };
}

/**
 * Lock in the solo/group choice for a student's enrollment on a track.
 * Re-choosing is rejected — the escape hatch is restartApplicationPhase.
 */
export async function choosePath(
  userId: mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId,
  path: 'solo' | 'group',
  actor?: AuditActor
): Promise<IEnrollment> {
  const track = await requireTrack(trackId);
  const enrollment = await requireActiveEnrollment(userId, trackId);

  if (enrollment.applicationPath) {
    throw new ApplicationPhaseError(
      'PATH_ALREADY_CHOSEN',
      `You already chose the ${enrollment.applicationPath} path. Restart your application to change it.`
    );
  }
  if (path === 'solo' && !track.groupRules.allowSolo) {
    throw new ApplicationPhaseError('SOLO_NOT_ALLOWED', 'Solo applications are not allowed on this track');
  }

  enrollment.applicationPath = path;
  enrollment.pathChosenAt = new Date();
  await enrollment.save();

  // Save the locked choice first — that arms the PATH_ALREADY_CHOSEN guard
  // before we open the window where a concurrent accept could race us.
  const voided = path === 'solo'
    ? await voidTeamUpInvitesOnSoloChoice(userId, trackId)
    : undefined;

  await audit({
    actor: actor ?? { userId },
    action: 'application-phase.choose-path',
    entity: 'Enrollment',
    entityId: enrollment._id,
    after: {
      applicationPath: path,
      ...(voided && (voided.declinedIds.length || voided.cancelledIds.length)
        ? { voidedInvites: voided }
        : {}),
    },
    termId: enrollment.termId,
  });

  return enrollment;
}

export interface RestartSummary {
  deletedApplications: number;
  leftGroup: boolean;
  dissolvedGroup: boolean;
  cancelledJoinRequests: number;
  cancelledMeetingRequests: number;
}

/**
 * "Restart application" — hard-deletes the student's application-phase progress
 * on a track (item 8). Blocked once a project has been assigned. If the student
 * leads a group, the whole group is dissolved and every member is notified.
 */
export async function restartApplicationPhase(
  userId: mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId,
  actor?: AuditActor
): Promise<RestartSummary> {
  await requireTrack(trackId);
  const enrollment = await requireActiveEnrollment(userId, trackId);

  if (enrollment.projectId) {
    throw new ApplicationPhaseError(
      'ALREADY_ASSIGNED',
      'Your application was already accepted — the application phase cannot be restarted'
    );
  }

  const summary: RestartSummary = {
    deletedApplications: 0,
    leftGroup: false,
    dissolvedGroup: false,
    cancelledJoinRequests: 0,
    cancelledMeetingRequests: 0,
  };

  const group = await Group.findOne({ members: userId, trackId, status: { $ne: 'frozen' } });
  const isLeader = group && group.leaderId.toString() === userId.toString();

  if (group && isLeader) {
    // Leader restart dissolves the group: delete its applications and the
    // group itself; detach every member's enrollment.
    const groupApps = await Application.deleteMany({ groupId: group._id });
    summary.deletedApplications += groupApps.deletedCount ?? 0;
    await Enrollment.updateMany({ groupId: group._id }, { $unset: { groupId: 1 } });

    const memberIds = group.members.filter(m => m.toString() !== userId.toString());
    await Group.findByIdAndDelete(group._id);
    summary.dissolvedGroup = true;

    await audit({
      actor: actor ?? { userId },
      action: 'application-phase.restart.dissolve-group',
      entity: 'Group',
      entityId: group._id,
      before: { groupCode: group.groupCode, members: group.members.map(m => m.toString()) },
      termId: enrollment.termId,
    });

    for (const memberId of memberIds) {
      await sendNotification({
        userId: memberId,
        templateKey: 'group.dissolved',
        data: { groupName: group.groupName ?? group.groupCode, actorName: actor?.email ?? 'the group leader' },
      }).catch(() => undefined);
    }
  } else if (group) {
    // Member restart: leave the group; the group and its applications live on.
    group.members = group.members.filter(m => m.toString() !== userId.toString());
    const track = await TermTrack.findById(group.trackId);
    if (track && group.members.length < Math.max(track.groupRules.minSize, 2)) {
      group.status = 'forming';
    }
    await group.save();
    summary.leftGroup = true;
  }

  // Solo applications are always the student's own progress — hard-delete them.
  const soloApps = await Application.deleteMany({ studentId: userId, trackId, status: { $ne: 'approved' } });
  summary.deletedApplications += soloApps.deletedCount ?? 0;

  // Cancel the student's open join and meeting requests on this track.
  const joinRes = await JoinRequest.updateMany(
    { initiatorId: userId, trackId, status: 'pending' },
    { status: 'cancelled', resolvedAt: new Date() }
  );
  summary.cancelledJoinRequests = joinRes.modifiedCount ?? 0;

  const meetingRes = await MeetingRequest.updateMany(
    { requesterId: userId, trackId, status: 'pending' },
    { status: 'cancelled', respondedAt: new Date() }
  );
  summary.cancelledMeetingRequests = meetingRes.modifiedCount ?? 0;

  const previousPath = enrollment.applicationPath;
  enrollment.applicationPath = undefined;
  enrollment.pathChosenAt = undefined;
  enrollment.groupId = undefined;
  await enrollment.save();

  await audit({
    actor: actor ?? { userId },
    action: 'application-phase.restart',
    entity: 'Enrollment',
    entityId: enrollment._id,
    before: { applicationPath: previousPath },
    after: { ...summary },
    termId: enrollment.termId,
  });

  logger.info(`Application phase restarted for user ${userId} on track ${trackId}`, summary);
  return summary;
}

/**
 * Aggregate phase state for the student UI shell: path choice, group, quota
 * usage and applications — everything the split-flow front end needs at once.
 */
export async function getPhaseState(
  userId: mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId
) {
  const track = await requireTrack(trackId);
  const enrollment = await requireActiveEnrollment(userId, trackId);

  const group = await Group.findOne({ members: userId, trackId })
    .populate('leaderId', 'name email studentId')
    .populate('members', 'name email studentId department cgpa')
    .populate('assignedFacultyId', 'name email facultyId cabinLocation')
    .populate('assignedProjectId', 'projectId title brief facultyName');

  const applicationQuery: any = group
    ? { $or: [{ groupId: group._id }, { studentId: userId, trackId }] }
    : { studentId: userId, trackId };
  const applications = await Application.find(applicationQuery)
    .populate('projectId', 'projectId title brief facultyName department status')
    .sort({ createdAt: -1 });

  // A pending join-group request only exists for a groupless student (the
  // request itself requires no current group), so it's only ever relevant here.
  const pendingJoinRequests = group ? 0 : await pendingJoinGroupCount(userId, track._id);
  const pendingCount = applications.filter(a => a.status === 'pending').length + pendingJoinRequests;

  return {
    enrollment,
    track: {
      _id: track._id,
      groupRules: track.groupRules,
      status: track.status,
    },
    group,
    applications,
    quota: {
      max: track.groupRules.maxApplicationsPerStudent,
      pending: pendingCount,
      remaining: Math.max(track.groupRules.maxApplicationsPerStudent - pendingCount, 0),
    },
  };
}
