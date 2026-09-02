import mongoose from 'mongoose';
import { Enrollment, IEnrollment } from '../models/Enrollment';
import { Group } from '../models/Group';
import { Project, IProject } from '../models/Project';
import { Term } from '../models/Term';
import { TermTrack, ITermTrack } from '../models/TermTrack';
import { ProjectType } from '../models/ProjectType';
import { User, IUser } from '../models/User';
import { CarryForwardRequest, ICarryForwardRequest, ICarryForwardMemberSnapshot } from '../models/CarryForwardRequest';
import { ApplicationPhaseError, requireTrack } from './applicationPhaseService';
import { generateProjectId } from './projectIdService';
import { resolveBatchYear } from './applicationService';
import { generateGroupCode } from './groupService';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import { logger } from '../utils/logger';

/**
 * Carry-forward + project continuity (P7, D6/D7).
 *
 * A former member of a completed project (any past/archived term — D7, not
 * just adjacent ones) requests to continue it into an active-term track; the
 * requester becomes the new group's leader. The receiving faculty (defaulted
 * to the source project's supervisor) approves or declines. Approval
 * instantiates a brand-new Group + Project pre-linked to that faculty,
 * skipping the marketplace entirely — only title/description/lineage carry
 * over, never marks/submissions/external assignments (D6). Decline leaves the
 * requester's enrollment untouched, so the normal solo/group path-choice flow
 * applies by construction.
 *
 * "Completed project" has no dedicated status field anywhere in the schema
 * (Project.status never reaches 'archived' and Enrollment.status:'completed'
 * is never written by any service) — it is derived: an Enrollment with
 * projectId set, whose term has been archived.
 */

export class CarryForwardError extends ApplicationPhaseError {}

export interface EligibleSourceProject {
  sourceProjectId: string;
  sourceTermId: string;
  sourceTrackId: string;
  sourceGroupId?: string;
  project: { projectId: string; title: string; brief: string; department: string };
  term: { academicYear: string; name: string };
}

/** Every past (archived-term) project a student was part of — any past term, per D7. */
export async function listEligibleSourceProjects(userId: mongoose.Types.ObjectId): Promise<EligibleSourceProject[]> {
  const archivedTermIds = (await Term.find({ status: 'archived' }).select('_id')).map(t => t._id);
  if (archivedTermIds.length === 0) return [];

  const enrollments = await Enrollment.find({
    userId,
    projectId: { $exists: true },
    termId: { $in: archivedTermIds },
  })
    .populate('projectId', 'projectId title brief department status')
    .populate('termId', 'academicYear name');

  return enrollments
    .filter(e => e.projectId && (e.projectId as any).status === 'assigned')
    .map(e => {
      const project = e.projectId as any;
      const term = e.termId as any;
      return {
        sourceProjectId: project._id.toString(),
        sourceTermId: term._id.toString(),
        sourceTrackId: e.trackId.toString(),
        sourceGroupId: e.groupId?.toString(),
        project: { projectId: project.projectId, title: project.title, brief: project.brief, department: project.department },
        term: { academicYear: term.academicYear, name: term.name },
      };
    });
}

async function requireActiveEnrollment(
  userId: mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId
): Promise<IEnrollment> {
  const enrollment = await Enrollment.findOne({ userId, trackId, status: 'active' });
  if (!enrollment) {
    throw new CarryForwardError('NOT_ENROLLED', 'You are not enrolled in this track');
  }
  return enrollment;
}

/** eligible = still enrolled in the target (term, track), and not yet committed to a path/group/project. */
function isMemberStillEligible(enrollment: IEnrollment | null): { eligible: boolean; reason?: string } {
  if (!enrollment || enrollment.status !== 'active') {
    return { eligible: false, reason: 'not enrolled in the target term/track' };
  }
  if (enrollment.applicationPath || enrollment.groupId || enrollment.projectId) {
    return { eligible: false, reason: 'already committed to an application path elsewhere' };
  }
  return { eligible: true };
}

async function computeMemberSnapshot(
  originalMemberIds: mongoose.Types.ObjectId[],
  termId: mongoose.Types.ObjectId,
  trackId: mongoose.Types.ObjectId
): Promise<ICarryForwardMemberSnapshot[]> {
  const enrollments = await Enrollment.find({ userId: { $in: originalMemberIds }, termId, trackId });
  const byUser = new Map(enrollments.map(e => [e.userId.toString(), e]));
  return originalMemberIds.map(userId => {
    const { eligible, reason } = isMemberStillEligible(byUser.get(userId.toString()) ?? null);
    return { userId, eligible, reason };
  });
}

/** Faculty must still exist and still hold the faculty role — the only signal this schema has for "left". */
async function requireActiveFaculty(facultyId: mongoose.Types.ObjectId): Promise<IUser> {
  const faculty = await User.findById(facultyId);
  if (!faculty || faculty.role !== 'faculty') {
    throw new CarryForwardError('FACULTY_LEFT', 'The receiving faculty is no longer active — contact your coordinator');
  }
  return faculty;
}

async function assertFacultyQuota(trackId: mongoose.Types.ObjectId, facultyId: mongoose.Types.ObjectId, track: ITermTrack): Promise<void> {
  const count = await Project.countDocuments({ trackId, facultyId, status: 'assigned' });
  if (count >= track.groupRules.maxGroupsPerFaculty) {
    throw new CarryForwardError('FACULTY_QUOTA_FULL', 'The receiving faculty has no remaining capacity on this track');
  }
}

/** D6/D7 project-type "logically follows" check — permissive when either type has no configured order. */
async function assertProjectTypeSequence(sourceTrack: ITermTrack, targetTrack: ITermTrack): Promise<void> {
  const [sourceType, targetType] = await Promise.all([
    ProjectType.findById(sourceTrack.projectTypeId).select('order'),
    ProjectType.findById(targetTrack.projectTypeId).select('order'),
  ]);
  if (sourceType?.order == null || targetType?.order == null) return;
  if (targetType.order < sourceType.order) {
    throw new CarryForwardError(
      'PROJECT_TYPE_SEQUENCE_INVALID',
      'The target track\'s project type does not logically follow the source project\'s type'
    );
  }
}

export interface CreateCarryForwardInput {
  requestedById: mongoose.Types.ObjectId;
  sourceProjectId: string | mongoose.Types.ObjectId;
  trackId: string | mongoose.Types.ObjectId;
}

export async function createCarryForwardRequest(
  input: CreateCarryForwardInput,
  actor?: AuditActor
): Promise<ICarryForwardRequest> {
  const { requestedById, sourceProjectId } = input;
  const targetTrack = await requireTrack(input.trackId);
  const targetTermId = targetTrack.termId;

  const requesterEnrollment = await requireActiveEnrollment(requestedById, targetTrack._id);
  if (requesterEnrollment.applicationPath) {
    throw new CarryForwardError(
      'PATH_ALREADY_CHOSEN',
      'You already chose an application path on this track. Restart your application to change it.'
    );
  }
  if (requesterEnrollment.groupId) {
    throw new CarryForwardError('ALREADY_IN_GROUP', 'You are already in a group on this track');
  }

  const existingOwnPending = await CarryForwardRequest.findOne({
    requestedById,
    trackId: targetTrack._id,
    status: 'pending',
  });
  if (existingOwnPending) {
    throw new CarryForwardError('PENDING_REQUEST_EXISTS', 'You already have a pending carry-forward request for this track');
  }

  const sourceProject = await Project.findById(sourceProjectId);
  if (!sourceProject) {
    throw new CarryForwardError('PROJECT_NOT_FOUND', 'Source project not found');
  }

  const sourceEnrollment = await Enrollment.findOne({ userId: requestedById, projectId: sourceProject._id });
  if (!sourceEnrollment) {
    throw new CarryForwardError('NOT_A_MEMBER', 'You were not part of this project');
  }
  const sourceTerm = await Term.findById(sourceEnrollment.termId);
  if (!sourceTerm || sourceTerm.status !== 'archived') {
    throw new CarryForwardError('PROJECT_NOT_COMPLETED', 'Only projects from a past (archived) term can be carried forward');
  }
  const sourceTrack = await TermTrack.findById(sourceEnrollment.trackId);
  if (!sourceTrack) {
    throw new CarryForwardError('TRACK_NOT_FOUND', 'Source track not found');
  }

  await assertProjectTypeSequence(sourceTrack, targetTrack);

  const duplicate = await CarryForwardRequest.findOne({
    sourceProjectId: sourceProject._id,
    trackId: targetTrack._id,
    status: { $in: ['pending', 'approved'] },
  });
  if (duplicate) {
    throw new CarryForwardError(
      'DUPLICATE_REQUEST',
      'This project is already being carried forward into this track by another former member'
    );
  }

  const facultyId = sourceProject.facultyId as mongoose.Types.ObjectId;
  const faculty = await requireActiveFaculty(facultyId);

  // Original roster: the source group's members, or just the requester when solo.
  const originalMemberIds = sourceEnrollment.groupId
    ? ((await Group.findById(sourceEnrollment.groupId).select('members'))?.members ?? [requestedById])
    : [requestedById];
  const memberSnapshot = await computeMemberSnapshot(originalMemberIds, targetTermId, targetTrack._id);

  const request = await CarryForwardRequest.create({
    sourceProjectId: sourceProject._id,
    sourceTermId: sourceEnrollment.termId,
    sourceTrackId: sourceEnrollment.trackId,
    sourceGroupId: sourceEnrollment.groupId,
    requestedById,
    termId: targetTermId,
    trackId: targetTrack._id,
    facultyId,
    status: 'pending',
    memberSnapshot,
  });

  await audit({
    actor: actor ?? { userId: requestedById },
    action: 'carry-forward.request',
    entity: 'CarryForwardRequest',
    entityId: request._id,
    after: { sourceProjectId: sourceProject._id.toString(), trackId: targetTrack._id.toString(), facultyId: facultyId.toString() },
    termId: targetTermId,
  });

  const requester = await User.findById(requestedById).select('name');
  const targetType = await ProjectType.findById(targetTrack.projectTypeId).select('label code');
  const termLabelDoc = await Term.findById(targetTermId).select('academicYear name');
  const termLabel = termLabelDoc ? `${termLabelDoc.academicYear} ${termLabelDoc.name}` : '';

  await sendNotification({
    userId: facultyId,
    templateKey: 'carry-forward.received',
    data: {
      requesterName: requester?.name ?? 'A student',
      projectTitle: sourceProject.title,
      targetTypeLabel: targetType?.label ?? targetType?.code ?? 'new',
      termLabel,
    },
  }).catch(() => undefined);

  const otherMembers = memberSnapshot.filter(m => m.userId.toString() !== requestedById.toString());
  await Promise.all(otherMembers.map(m => sendNotification({
    userId: m.userId,
    templateKey: 'carry-forward.member-notified',
    data: { requesterName: requester?.name ?? 'A former teammate', projectTitle: sourceProject.title, termLabel, facultyName: faculty.name },
  }).catch(() => undefined)));

  logger.info(`Carry-forward request ${request._id} created by ${requestedById} for project ${sourceProject._id} → track ${targetTrack._id}`);
  return request;
}

export async function getMyPendingCarryForward(
  userId: mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId
): Promise<ICarryForwardRequest | null> {
  return CarryForwardRequest.findOne({ requestedById: userId, trackId, status: 'pending' })
    .populate('sourceProjectId', 'projectId title brief')
    .populate('facultyId', 'name email');
}

export async function cancelCarryForwardRequest(
  requestId: string | mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId,
  actor?: AuditActor
): Promise<ICarryForwardRequest> {
  const request = await CarryForwardRequest.findById(requestId);
  if (!request) throw new CarryForwardError('REQUEST_NOT_FOUND', 'Request not found');
  if (request.requestedById.toString() !== userId.toString()) {
    throw new CarryForwardError('NOT_YOUR_REQUEST', 'This is not your request');
  }
  if (request.status !== 'pending') {
    throw new CarryForwardError('REQUEST_RESOLVED', 'This request has already been decided');
  }

  request.status = 'cancelled';
  request.decidedAt = new Date();
  await request.save();

  await audit({
    actor: actor ?? { userId },
    action: 'carry-forward.cancel',
    entity: 'CarryForwardRequest',
    entityId: request._id,
    before: { status: 'pending' },
    after: { status: 'cancelled' },
    termId: request.termId,
  });

  return request;
}

export async function listIncomingCarryForwardRequests(
  facultyId: mongoose.Types.ObjectId,
  status?: string
): Promise<ICarryForwardRequest[]> {
  const query: any = { facultyId };
  if (status) query.status = status;
  return CarryForwardRequest.find(query)
    .populate('sourceProjectId', 'projectId title brief department')
    .populate('requestedById', 'name email studentId')
    .populate('memberSnapshot.userId', 'name email studentId')
    .populate('trackId', 'projectTypeId')
    .sort({ createdAt: -1 });
}

export interface DecideCarryForwardResult {
  request: ICarryForwardRequest;
  groupId?: mongoose.Types.ObjectId;
  projectId?: mongoose.Types.ObjectId;
}

export async function decideCarryForwardRequest(
  requestId: string | mongoose.Types.ObjectId,
  facultyId: mongoose.Types.ObjectId,
  decision: 'approved' | 'declined',
  decisionReason?: string,
  actor?: AuditActor
): Promise<DecideCarryForwardResult> {
  const request = await CarryForwardRequest.findById(requestId);
  if (!request) throw new CarryForwardError('REQUEST_NOT_FOUND', 'Request not found');
  if (request.facultyId.toString() !== facultyId.toString()) {
    throw new CarryForwardError('NOT_YOUR_REQUEST', 'This request was not sent to you');
  }
  if (request.status !== 'pending') {
    throw new CarryForwardError('REQUEST_RESOLVED', 'This request has already been decided');
  }

  const sourceProject = await Project.findById(request.sourceProjectId);
  if (!sourceProject) throw new CarryForwardError('PROJECT_NOT_FOUND', 'Source project not found');

  if (decision === 'declined') {
    request.status = 'declined';
    request.decisionReason = decisionReason;
    request.decidedAt = new Date();
    request.decidedBy = facultyId;
    await request.save();

    await audit({
      actor: actor ?? { userId: facultyId },
      action: 'carry-forward.decline',
      entity: 'CarryForwardRequest',
      entityId: request._id,
      before: { status: 'pending' },
      after: { status: 'declined', decisionReason },
      termId: request.termId,
    });

    const faculty = await User.findById(facultyId).select('name');
    await sendNotification({
      userId: request.requestedById,
      templateKey: 'carry-forward.declined',
      data: { projectTitle: sourceProject.title, facultyName: faculty?.name ?? 'Your faculty', reason: decisionReason },
    }).catch(() => undefined);

    return { request };
  }

  // ── Approve ──────────────────────────────────────────────────────────────
  const track = await requireTrack(request.trackId);
  const faculty = await requireActiveFaculty(facultyId);
  await assertFacultyQuota(request.trackId, facultyId, track);

  const originalMemberIds = request.memberSnapshot.map(m => m.userId);
  const freshSnapshot = await computeMemberSnapshot(originalMemberIds, request.termId, request.trackId);
  const requesterEntry = freshSnapshot.find(m => m.userId.toString() === request.requestedById.toString());
  if (!requesterEntry?.eligible) {
    throw new CarryForwardError('REQUESTER_NO_LONGER_ELIGIBLE', 'The requester is no longer eligible to receive this project — they may have already chosen a path elsewhere');
  }

  const eligibleMemberIds = freshSnapshot.filter(m => m.eligible).map(m => m.userId);
  if (eligibleMemberIds.length > track.groupRules.maxSize) {
    throw new CarryForwardError('GROUP_TOO_LARGE', `Only ${track.groupRules.maxSize} members are allowed on this track; ${eligibleMemberIds.length} are still eligible`);
  }

  const leadUser = await User.findById(request.requestedById).select('studentId email');
  const facultyIdNumber = faculty.facultyId ?? faculty._id.toString();
  const officialProjectId = await generateProjectId(track, {
    batchYear: resolveBatchYear(leadUser),
    facultyIdNumber,
  });

  // Department follows the receiving faculty (same rule as a fresh proposal),
  // not the source project — a project picked up by a different-department
  // faculty is filed under that faculty's department.
  const carriedDepartment = faculty.department === 'Other' && faculty.departmentOther
    ? faculty.departmentOther
    : (faculty.department || sourceProject.department);

  const newProject = await Project.create({
    projectId: officialProjectId,
    title: sourceProject.title,
    brief: sourceProject.brief,
    description: sourceProject.description,
    termId: request.termId,
    trackId: request.trackId,
    projectTypeId: track.projectTypeId,
    department: carriedDepartment,
    facultyId,
    facultyName: faculty.name,
    facultyIdNumber,
    capacity: track.groupRules.maxSize,
    status: 'assigned',
    isFrozen: false,
    parentProjectId: sourceProject._id,
  });

  const groupCode = await generateGroupCode();
  const maxGroupNumber = await Group.findOne({ trackId: request.trackId, groupNumber: { $exists: true } })
    .sort({ groupNumber: -1 })
    .select('groupNumber');
  const nextGroupNumber = maxGroupNumber ? (maxGroupNumber.groupNumber! + 1) : 1;

  const newGroup = await Group.create({
    groupId: `GRP-${groupCode}`,
    groupCode,
    leaderId: request.requestedById,
    members: eligibleMemberIds,
    termId: request.termId,
    trackId: request.trackId,
    status: 'approved',
    assignedProjectId: newProject._id,
    assignedFacultyId: facultyId,
    groupNumber: nextGroupNumber,
  });

  newProject.assignedTo = newGroup._id;
  await newProject.save();

  await Enrollment.updateMany(
    { userId: { $in: eligibleMemberIds }, termId: request.termId, trackId: request.trackId },
    { groupId: newGroup._id, projectId: newProject._id, facultyId, applicationPath: 'group' }
  );

  request.status = 'approved';
  request.decisionReason = decisionReason;
  request.decidedAt = new Date();
  request.decidedBy = facultyId;
  request.resultingGroupId = newGroup._id;
  request.resultingProjectId = newProject._id;
  await request.save();

  await audit({
    actor: actor ?? { userId: facultyId },
    action: 'carry-forward.approve',
    entity: 'CarryForwardRequest',
    entityId: request._id,
    before: { status: 'pending' },
    after: {
      status: 'approved',
      resultingProjectId: newProject._id.toString(),
      resultingGroupId: newGroup._id.toString(),
      officialProjectId,
      carriedMembers: eligibleMemberIds.map(id => id.toString()),
    },
    termId: request.termId,
  });

  await Promise.all(eligibleMemberIds.map(userId => sendNotification({
    userId,
    templateKey: 'carry-forward.approved',
    data: { projectTitle: newProject.title, facultyName: faculty.name, projectCode: officialProjectId },
  }).catch(() => undefined)));

  const droppedMembers = freshSnapshot.filter(m => !m.eligible);
  const termLabelDoc = await Term.findById(request.termId).select('academicYear name');
  const termLabel = termLabelDoc ? `${termLabelDoc.academicYear} ${termLabelDoc.name}` : '';
  await Promise.all(droppedMembers.map(m => sendNotification({
    userId: m.userId,
    templateKey: 'carry-forward.member-dropped',
    data: { projectTitle: newProject.title, termLabel, reason: m.reason ?? 'not eligible' },
  }).catch(() => undefined)));

  logger.info(`Carry-forward request ${request._id} approved → project ${newProject._id}, group ${newGroup._id}`);
  return { request, groupId: newGroup._id, projectId: newProject._id };
}

// ---------------------------------------------------------------------------
// Project lineage (visible on project views — chain walked at read time)
// ---------------------------------------------------------------------------

const LINEAGE_MAX_HOPS = 10;

/** Raw, populated project docs for the full lineage chain (root-first), for authorization checks. */
export async function getProjectLineageRaw(projectId: string | mongoose.Types.ObjectId): Promise<IProject[]> {
  const populateOpts = [
    { path: 'termId', select: 'academicYear name' },
    { path: 'trackId', populate: { path: 'projectTypeId', select: 'code label' } },
  ];

  const current = await Project.findById(projectId).populate(populateOpts as any);
  if (!current) return [];

  const visited = new Set<string>([current._id.toString()]);
  const ancestors: IProject[] = [];
  let cursor: IProject = current;
  let hops = 0;
  while (cursor.parentProjectId && hops < LINEAGE_MAX_HOPS && !visited.has(cursor.parentProjectId.toString())) {
    const parent = await Project.findById(cursor.parentProjectId).populate(populateOpts as any);
    if (!parent) break;
    visited.add(parent._id.toString());
    ancestors.unshift(parent);
    cursor = parent;
    hops++;
  }

  const descendants: IProject[] = [];
  let frontier = [current._id];
  hops = 0;
  while (hops < LINEAGE_MAX_HOPS && frontier.length > 0) {
    const children = await Project.find({ parentProjectId: { $in: frontier } }).populate(populateOpts as any);
    const fresh = children.filter(c => !visited.has(c._id.toString()));
    if (fresh.length === 0) break;
    fresh.forEach(c => visited.add(c._id.toString()));
    descendants.push(...fresh);
    frontier = fresh.map(c => c._id);
    hops++;
  }

  return [...ancestors, current, ...descendants];
}

export interface LineageNode {
  _id: string;
  projectId: string;
  title: string;
  termLabel: string;
  trackLabel: string;
  isCurrent: boolean;
}

export function toLineageNodes(chain: IProject[], currentId: string): LineageNode[] {
  return chain.map(p => {
    const term: any = p.termId;
    const track: any = p.trackId;
    const projectType: any = track && typeof track === 'object' ? track.projectTypeId : undefined;
    return {
      _id: p._id.toString(),
      projectId: p.projectId,
      title: p.title,
      termLabel: term && typeof term === 'object' ? `${term.academicYear} ${term.name}` : '',
      trackLabel: projectType && typeof projectType === 'object' ? (projectType.label || projectType.code) : '',
      isCurrent: p._id.toString() === currentId,
    };
  });
}
