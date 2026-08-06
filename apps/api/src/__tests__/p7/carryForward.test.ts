/**
 * Phase 7 verification (MASTER_PLAN, D6/D7): carry-forward + project continuity.
 *
 * Runs the phase's own verification scenario: archive term A with a completed
 * project -> in active term B, a leader carries it forward -> faculty approves
 * -> group+project live in B with a lineage link, zero marks/submissions
 * copied; decline leaves the requester free for the normal application flow;
 * audit rows exist for every step (request/approve/decline/cancel). Also
 * covers every edge case called out in the phase objective and flagged during
 * plan review: solo-sourced projects, non-leader requesters, duplicate
 * requests on the same source project, a requester who commits elsewhere
 * before the faculty decides, faculty quota, a faculty who has left the role,
 * project-type sequencing, and an over-cap eligible roster.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { ProjectType } from '../../models/ProjectType';
import { Term, ITerm } from '../../models/Term';
import { TermTrack, ITermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Group } from '../../models/Group';
import { Project } from '../../models/Project';
import { AuditLog } from '../../models/AuditLog';
import { Notification } from '../../models/Notification';
import { CarryForwardRequest } from '../../models/CarryForwardRequest';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack, finalizeTrack, activateTerm, archiveTerm } from '../../services/termPlanService';
import {
  listEligibleSourceProjects,
  createCarryForwardRequest,
  decideCarryForwardRequest,
  cancelCarryForwardRequest,
  getMyPendingCarryForward,
  CarryForwardError,
  getProjectLineageRaw,
  toLineageNodes,
} from '../../services/carryForwardService';

process.env.RESEND_API_KEY = '';

const DEPT = 'Computer Science';
let seq = 0;

async function makeUser(role: 'student' | 'faculty', overrides: Record<string, unknown> = {}): Promise<any> {
  seq++;
  const base: Record<string, unknown> = {
    name: `${role} ${seq}`,
    email: `${role}_${seq}@srmap.edu.in`,
    googleId: `google-${role}-${seq}-${Date.now()}`,
    role,
    department: DEPT,
  };
  if (role === 'student') base.studentId = `AP2022${String(seq).padStart(6, '0')}`;
  if (role === 'faculty') base.facultyId = `EMP${String(seq).padStart(5, '0')}`;
  return User.create({ ...base, ...overrides });
}

async function makeCompletedGroupProject(
  track: ITermTrack, faculty: any, members: any[], leader: any
): Promise<{ project: any; group: any }> {
  seq++;
  const project = await Project.create({
    projectId: `PRJ-${seq}`,
    title: `Project ${seq}`,
    brief: 'Brief',
    description: 'Full description',
    termId: track.termId,
    trackId: track._id,
    projectTypeId: track.projectTypeId,
    department: DEPT,
    facultyId: faculty._id,
    facultyName: faculty.name,
    facultyIdNumber: faculty.facultyId,
    status: 'assigned',
  });
  const group = await Group.create({
    groupId: `GRP-${seq}`,
    groupCode: `G${String(seq).padStart(5, '0')}`.slice(0, 6),
    leaderId: leader._id,
    members: members.map(m => m._id),
    termId: track.termId,
    trackId: track._id,
    status: 'approved',
    assignedProjectId: project._id,
    assignedFacultyId: faculty._id,
  });
  project.assignedTo = group._id;
  await project.save();
  for (const m of members) {
    await Enrollment.create({
      userId: m._id,
      termId: track.termId,
      trackId: track._id,
      status: 'active',
      groupId: group._id,
      projectId: project._id,
      facultyId: faculty._id,
    });
  }
  return { project, group };
}

async function makeCompletedSoloProject(track: ITermTrack, faculty: any, student: any): Promise<{ project: any }> {
  seq++;
  const project = await Project.create({
    projectId: `PRJ-${seq}`,
    title: `Solo Project ${seq}`,
    brief: 'Brief',
    description: 'Full description',
    termId: track.termId,
    trackId: track._id,
    projectTypeId: track.projectTypeId,
    department: DEPT,
    facultyId: faculty._id,
    facultyName: faculty.name,
    facultyIdNumber: faculty.facultyId,
    status: 'assigned',
    assignedTo: student._id,
  });
  await Enrollment.create({
    userId: student._id,
    termId: track.termId,
    trackId: track._id,
    status: 'active',
    projectId: project._id,
    facultyId: faculty._id,
  });
  return { project };
}

async function enrollFresh(users: any[], term: ITerm, track: ITermTrack): Promise<void> {
  for (const u of users) {
    await Enrollment.create({ userId: u._id, termId: term._id, trackId: track._id, status: 'active' });
  }
}

describe('P7 carry-forward + project continuity', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      SystemConfig.deleteMany({}), User.deleteMany({}), ProjectType.deleteMany({}),
      Term.deleteMany({}), TermTrack.deleteMany({}), Enrollment.deleteMany({}),
      Group.deleteMany({}), Project.deleteMany({}), AuditLog.deleteMany({}),
      Notification.deleteMany({}), CarryForwardRequest.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({
      instituteId: process.env.TEST_INSTITUTE_ID,
      instituteName: 'Test University',
      allowedEmailDomains: ['srmap.edu.in'],
      allowlistEmails: [],
    });
    invalidateSystemConfigCache();
  });

  /** Term A (archived, source of completed projects) + Term B (active, carry-forward target). */
  async function seedWorld() {
    const idpType = await ProjectType.create({ code: 'IDP', label: 'IDP', order: 1 });
    const uropType = await ProjectType.create({ code: 'UROP', label: 'UROP', order: 2 });

    const termA = await createTerm({
      academicYear: '2024-25', name: `Odd-A-${++seq}`, sequence: 1,
      startDate: new Date('2024-07-01'), endDate: new Date('2024-12-15'),
    });
    const draftTrackA = await addTrack(termA._id.toString(), {
      projectTypeId: idpType._id.toString(),
      dom: { components: [{ key: 'r1', name: 'R1', kind: 'internal', conductedMarks: 50, convertedWeight: 50, order: 1 }], gradingMode: 'internal-only' } as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 4, maxGroupsPerFaculty: 50, maxApplicationsPerStudent: 2 },
    });
    const trackA = await finalizeTrack(draftTrackA._id.toString());
    await activateTerm(termA._id.toString());

    const termB = await createTerm({
      academicYear: '2026-27', name: `Odd-B-${++seq}`, sequence: 1,
      startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15'),
    });
    const draftTrackB = await addTrack(termB._id.toString(), {
      projectTypeId: uropType._id.toString(),
      dom: { components: [{ key: 'r1', name: 'R1', kind: 'internal', conductedMarks: 50, convertedWeight: 50, order: 1 }], gradingMode: 'internal-only' } as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 2 },
    });
    const trackB = await finalizeTrack(draftTrackB._id.toString());
    await activateTerm(termB._id.toString());

    const faculty = await makeUser('faculty');
    const studentA = await makeUser('student'); // group leader in term A
    const studentB = await makeUser('student'); // group member in term A
    const studentC = await makeUser('student'); // solo project in term A

    const { project: groupProject, group } = await makeCompletedGroupProject(trackA, faculty, [studentA, studentB], studentA);
    const { project: soloProject } = await makeCompletedSoloProject(trackA, faculty, studentC);

    // Archive term A now that its projects are "completed".
    await archiveTerm(termA._id.toString());

    // Fresh, uncommitted enrollments for term B (the target).
    await enrollFresh([studentA, studentB, studentC], termB, trackB);

    return { idpType, uropType, termA, trackA, termB, trackB, faculty, studentA, studentB, studentC, groupProject, soloProject, group };
  }

  // -------------------------------------------------------------------------
  // Full verification-criteria arc
  // -------------------------------------------------------------------------

  it('carries a completed group project from an archived term into an active term on approval, with a lineage link and zero marks/submissions copied', async () => {
    const w = await seedWorld();

    const eligible = await listEligibleSourceProjects(w.studentA._id);
    expect(eligible.map(e => e.sourceProjectId)).toContain(w.groupProject._id.toString());

    const request = await createCarryForwardRequest({
      requestedById: w.studentA._id,
      sourceProjectId: w.groupProject._id,
      trackId: w.trackB._id,
    });
    expect(request.status).toBe('pending');
    expect(request.facultyId.toString()).toBe(w.faculty._id.toString());

    const result = await decideCarryForwardRequest(request._id, w.faculty._id, 'approved');
    expect(result.request.status).toBe('approved');
    expect(result.projectId).toBeDefined();
    expect(result.groupId).toBeDefined();

    const newProject = await Project.findById(result.projectId);
    expect(newProject!.title).toBe(w.groupProject.title);
    expect(newProject!.parentProjectId?.toString()).toBe(w.groupProject._id.toString());
    expect(newProject!.status).toBe('assigned');
    expect(newProject!.termId.toString()).toBe(w.termB._id.toString());

    const newGroup = await Group.findById(result.groupId);
    expect(newGroup!.leaderId.toString()).toBe(w.studentA._id.toString());
    expect(newGroup!.members.map((m: any) => m.toString()).sort()).toEqual(
      [w.studentA._id.toString(), w.studentB._id.toString()].sort()
    );
    expect(newGroup!.assignedFacultyId?.toString()).toBe(w.faculty._id.toString());

    const enrA = await Enrollment.findOne({ userId: w.studentA._id, termId: w.termB._id, trackId: w.trackB._id });
    expect(enrA!.groupId?.toString()).toBe(newGroup!._id.toString());
    expect(enrA!.projectId?.toString()).toBe(newProject!._id.toString());
    expect(enrA!.applicationPath).toBe('group');

    // No marks/submissions/panel collections exist for the new project — nothing carried but title/desc/lineage.
    const { StudentEvaluation } = await import('../../models/StudentEvaluation');
    const { Submission } = await import('../../models/Submission');
    expect(await StudentEvaluation.countDocuments({ projectId: newProject!._id })).toBe(0);
    expect(await Submission.countDocuments({ projectId: newProject!._id })).toBe(0);

    // Lineage: old project -> new project, visible from either end.
    const fromNew = await getProjectLineageRaw(newProject!._id);
    expect(fromNew.map(p => p._id.toString())).toEqual([w.groupProject._id.toString(), newProject!._id.toString()]);
    const fromOld = await getProjectLineageRaw(w.groupProject._id);
    expect(fromOld.map(p => p._id.toString())).toEqual([w.groupProject._id.toString(), newProject!._id.toString()]);
    const nodes = toLineageNodes(fromOld, w.groupProject._id.toString());
    expect(nodes.find(n => n.isCurrent)!._id).toBe(w.groupProject._id.toString());

    expect(await AuditLog.countDocuments({ action: 'carry-forward.request' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'carry-forward.approve' })).toBe(1);
    expect(await Notification.countDocuments({ templateKey: 'carry-forward.received' })).toBeGreaterThan(0);
    expect(await Notification.countDocuments({ templateKey: 'carry-forward.approved' })).toBeGreaterThan(0);
  });

  it('carries a completed SOLO project forward (Enrollment-based derivation, not Group-based)', async () => {
    const w = await seedWorld();

    const eligible = await listEligibleSourceProjects(w.studentC._id);
    expect(eligible.map(e => e.sourceProjectId)).toContain(w.soloProject._id.toString());
    expect(eligible.find(e => e.sourceProjectId === w.soloProject._id.toString())!.sourceGroupId).toBeUndefined();

    const request = await createCarryForwardRequest({
      requestedById: w.studentC._id,
      sourceProjectId: w.soloProject._id,
      trackId: w.trackB._id,
    });
    const result = await decideCarryForwardRequest(request._id, w.faculty._id, 'approved');
    const newGroup = await Group.findById(result.groupId);
    expect(newGroup!.members).toHaveLength(1);
    expect(newGroup!.leaderId.toString()).toBe(w.studentC._id.toString());
  });

  it('lets a non-leader former member request (and lead) the carry-forward — the original leader may have graduated', async () => {
    const w = await seedWorld();

    const request = await createCarryForwardRequest({
      requestedById: w.studentB._id, // not the original leader
      sourceProjectId: w.groupProject._id,
      trackId: w.trackB._id,
    });
    const result = await decideCarryForwardRequest(request._id, w.faculty._id, 'approved');
    const newGroup = await Group.findById(result.groupId);
    expect(newGroup!.leaderId.toString()).toBe(w.studentB._id.toString());
  });

  it('rejects a second request carrying the same source project into the same track (duplicate guard)', async () => {
    const w = await seedWorld();
    await createCarryForwardRequest({ requestedById: w.studentA._id, sourceProjectId: w.groupProject._id, trackId: w.trackB._id });

    await expect(createCarryForwardRequest({
      requestedById: w.studentB._id, sourceProjectId: w.groupProject._id, trackId: w.trackB._id,
    })).rejects.toMatchObject({ code: 'DUPLICATE_REQUEST' });
  });

  it('rejects a second pending request from the same requester on the same track', async () => {
    const w = await seedWorld();
    await createCarryForwardRequest({ requestedById: w.studentA._id, sourceProjectId: w.groupProject._id, trackId: w.trackB._id });

    await expect(createCarryForwardRequest({
      requestedById: w.studentA._id, sourceProjectId: w.soloProject._id, trackId: w.trackB._id,
    })).rejects.toMatchObject({ code: 'PENDING_REQUEST_EXISTS' });
  });

  it('declines cleanly: requester enrollment stays uncommitted, so the normal application flow applies', async () => {
    const w = await seedWorld();
    const request = await createCarryForwardRequest({ requestedById: w.studentC._id, sourceProjectId: w.soloProject._id, trackId: w.trackB._id });

    const result = await decideCarryForwardRequest(request._id, w.faculty._id, 'declined', 'No capacity this term');
    expect(result.request.status).toBe('declined');
    expect(result.request.decisionReason).toBe('No capacity this term');
    expect(result.groupId).toBeUndefined();

    const enrollment = await Enrollment.findOne({ userId: w.studentC._id, termId: w.termB._id, trackId: w.trackB._id });
    expect(enrollment!.applicationPath).toBeUndefined();
    expect(enrollment!.groupId).toBeUndefined();
    expect(enrollment!.projectId).toBeUndefined();

    expect(await AuditLog.countDocuments({ action: 'carry-forward.decline' })).toBe(1);
    expect(await Notification.countDocuments({ templateKey: 'carry-forward.declined' })).toBeGreaterThan(0);
  });

  it('cancels a pending request (requester-initiated) and audits it', async () => {
    const w = await seedWorld();
    const request = await createCarryForwardRequest({ requestedById: w.studentC._id, sourceProjectId: w.soloProject._id, trackId: w.trackB._id });

    const cancelled = await cancelCarryForwardRequest(request._id, w.studentC._id);
    expect(cancelled.status).toBe('cancelled');
    expect(await getMyPendingCarryForward(w.studentC._id, w.trackB._id)).toBeNull();
    expect(await AuditLog.countDocuments({ action: 'carry-forward.cancel' })).toBe(1);

    // Someone else cannot cancel your request.
    const request2 = await createCarryForwardRequest({ requestedById: w.studentA._id, sourceProjectId: w.groupProject._id, trackId: w.trackB._id });
    await expect(cancelCarryForwardRequest(request2._id, w.studentB._id)).rejects.toMatchObject({ code: 'NOT_YOUR_REQUEST' });
  });

  it('rejects approval once the requester has committed to a path elsewhere (REQUESTER_NO_LONGER_ELIGIBLE)', async () => {
    const w = await seedWorld();
    const request = await createCarryForwardRequest({ requestedById: w.studentC._id, sourceProjectId: w.soloProject._id, trackId: w.trackB._id });

    // Requester chooses solo directly on the target track while the request is pending.
    await Enrollment.updateOne(
      { userId: w.studentC._id, termId: w.termB._id, trackId: w.trackB._id },
      { applicationPath: 'solo', pathChosenAt: new Date() }
    );

    await expect(decideCarryForwardRequest(request._id, w.faculty._id, 'approved'))
      .rejects.toMatchObject({ code: 'REQUESTER_NO_LONGER_ELIGIBLE' });
  });

  it('rejects approval once the receiving faculty has no remaining capacity (FACULTY_QUOTA_FULL)', async () => {
    const w = await seedWorld();
    await TermTrack.updateOne({ _id: w.trackB._id }, { 'groupRules.maxGroupsPerFaculty': 0 });
    const request = await createCarryForwardRequest({ requestedById: w.studentC._id, sourceProjectId: w.soloProject._id, trackId: w.trackB._id });

    await expect(decideCarryForwardRequest(request._id, w.faculty._id, 'approved'))
      .rejects.toMatchObject({ code: 'FACULTY_QUOTA_FULL' });
  });

  it('rejects when the receiving faculty is no longer active (FACULTY_LEFT)', async () => {
    const w = await seedWorld();
    await User.updateOne({ _id: w.faculty._id }, { role: 'admin' });

    await expect(createCarryForwardRequest({
      requestedById: w.studentC._id, sourceProjectId: w.soloProject._id, trackId: w.trackB._id,
    })).rejects.toMatchObject({ code: 'FACULTY_LEFT' });
  });

  it('rejects a project-type sequence that does not logically follow (PROJECT_TYPE_SEQUENCE_INVALID)', async () => {
    const w = await seedWorld();

    // A UROP-track (order 2) completed project in a second archived term...
    const termA2 = await createTerm({
      academicYear: '2025-26', name: `Odd-A2-${++seq}`, sequence: 1,
      startDate: new Date('2025-07-01'), endDate: new Date('2025-12-15'),
    });
    const draftUropSource = await addTrack(termA2._id.toString(), {
      projectTypeId: w.uropType._id.toString(),
      dom: { components: [{ key: 'r1', name: 'R1', kind: 'internal', conductedMarks: 50, convertedWeight: 50, order: 1 }], gradingMode: 'internal-only' } as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 4, maxGroupsPerFaculty: 50, maxApplicationsPerStudent: 2 },
    });
    const uropSourceTrack = await finalizeTrack(draftUropSource._id.toString());
    await activateTerm(termA2._id.toString());
    const { project: uropProject } = await makeCompletedSoloProject(uropSourceTrack, w.faculty, w.studentC);
    await archiveTerm(termA2._id.toString());

    // ...carried "back" into a fresh IDP-track (order 1) in term B violates the configured succession.
    const draftBackTrack = await addTrack(w.termB._id.toString(), {
      projectTypeId: w.idpType._id.toString(),
      dom: { components: [{ key: 'r1', name: 'R1', kind: 'internal', conductedMarks: 50, convertedWeight: 50, order: 1 }], gradingMode: 'internal-only' } as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 2 },
    });
    const backTrack = await finalizeTrack(draftBackTrack._id.toString());
    await Enrollment.create({ userId: w.studentC._id, termId: w.termB._id, trackId: backTrack._id, status: 'active' });

    await expect(createCarryForwardRequest({
      requestedById: w.studentC._id, sourceProjectId: uropProject._id, trackId: backTrack._id,
    })).rejects.toMatchObject({ code: 'PROJECT_TYPE_SEQUENCE_INVALID' });
  });

  it('rejects approval when the eligible roster exceeds the target track member cap (GROUP_TOO_LARGE)', async () => {
    const w = await seedWorld();
    await TermTrack.updateOne({ _id: w.trackB._id }, { 'groupRules.maxSize': 1 }); // group has 2 eligible members

    const request = await createCarryForwardRequest({ requestedById: w.studentA._id, sourceProjectId: w.groupProject._id, trackId: w.trackB._id });
    await expect(decideCarryForwardRequest(request._id, w.faculty._id, 'approved'))
      .rejects.toMatchObject({ code: 'GROUP_TOO_LARGE' });
  });

  it('rejects carrying forward a project whose term is not yet archived (PROJECT_NOT_COMPLETED)', async () => {
    const w = await seedWorld();
    // A student with a project already in term B itself — that term is active, not archived,
    // so it isn't "completed" yet even though the student has a projectId.
    const studentF = await makeUser('student');
    const { project: liveProject } = await makeCompletedSoloProject(w.trackB, w.faculty, studentF);

    await expect(createCarryForwardRequest({
      requestedById: studentF._id, sourceProjectId: liveProject._id, trackId: w.trackB._id,
    })).rejects.toMatchObject({ code: 'PROJECT_NOT_COMPLETED' });
  });

  it('drops ineligible original members and notifies them, carrying only the still-eligible ones', async () => {
    const w = await seedWorld();
    // studentB (an original member) commits to a different path on the target track before the decision.
    await Enrollment.updateOne(
      { userId: w.studentB._id, termId: w.termB._id, trackId: w.trackB._id },
      { applicationPath: 'solo', pathChosenAt: new Date() }
    );

    const request = await createCarryForwardRequest({ requestedById: w.studentA._id, sourceProjectId: w.groupProject._id, trackId: w.trackB._id });
    const result = await decideCarryForwardRequest(request._id, w.faculty._id, 'approved');

    const newGroup = await Group.findById(result.groupId);
    expect(newGroup!.members.map((m: any) => m.toString())).toEqual([w.studentA._id.toString()]);
    expect(await Notification.countDocuments({ templateKey: 'carry-forward.member-dropped' })).toBeGreaterThan(0);
  });
});
