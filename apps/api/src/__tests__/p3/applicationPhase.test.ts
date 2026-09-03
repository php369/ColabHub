/**
 * Phase 3 verification (MASTER_PLAN): end-to-end service-level walkthrough of
 * the application-phase overhaul — split flow (choose/lock/restart), solo and
 * group applications under the track quota, reject → re-apply, accept →
 * cascade release (own + competing applications on the project), the D14
 * project-ID assignment at acceptance, the join/merge engine (team-up, merge
 * under cap, merge blocked over cap), extension request → approve → merge
 * succeeds, and audit + notification rows for each step.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { ProjectType } from '../../models/ProjectType';
import { Term } from '../../models/Term';
import { TermTrack, ITermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Group } from '../../models/Group';
import { Project } from '../../models/Project';
import { Application } from '../../models/Application';
import { AuditLog } from '../../models/AuditLog';
import { Notification } from '../../models/Notification';
import { JoinRequest } from '../../models/JoinRequest';
import { GroupSizeExtensionRequest } from '../../models/GroupSizeExtensionRequest';
import { MeetingRequest } from '../../models/MeetingRequest';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack, finalizeTrack } from '../../services/termPlanService';
import {
  choosePath,
  restartApplicationPhase,
  getPhaseState,
  ApplicationPhaseError,
} from '../../services/applicationPhaseService';
import {
  createApplications,
  acceptApplication,
  rejectApplication,
  revokeApplication,
  resolveBatchYear,
} from '../../services/applicationService';
import {
  createJoinRequest,
  decideJoinRequest,
} from '../../services/joinRequestService';
import {
  createExtensionRequest,
  decideExtensionRequest,
} from '../../services/extensionRequestService';
import {
  createMeetingRequest,
  respondMeetingRequest,
} from '../../services/meetingRequestService';
import { getMarketplace } from '../../services/marketplaceService';
import { createGroup, joinGroup } from '../../services/groupService';

let seq = 0;
const oid = () => new mongoose.Types.ObjectId();

async function makeStudent(name: string): Promise<any> {
  return User.create({
    name,
    email: `${name.toLowerCase().replace(/\s/g, '_')}${++seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`,
    role: 'student',
    studentId: `AP2022${String(seq).padStart(6, '0')}`,
    department: 'Computer Science',
    // Every group member needs their own CGPA on file to apply (semester 2+);
    // default it here so group-application tests don't need to set it per member.
    cgpa: 8.5,
  });
}

async function makeFaculty(name: string): Promise<any> {
  return User.create({
    name,
    email: `${name.toLowerCase().replace(/\s/g, '_')}${++seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`,
    role: 'faculty',
    facultyId: `2012${seq}`,
    department: 'Computer Science',
  });
}

async function enroll(user: any, track: ITermTrack): Promise<any> {
  return Enrollment.create({ userId: user._id, termId: track.termId, trackId: track._id });
}

async function makeProject(faculty: any, track: ITermTrack, title: string): Promise<any> {
  return Project.create({
    projectId: `LISTING-${++seq}`,
    title,
    brief: `Brief for ${title}`,
    termId: track.termId,
    trackId: track._id,
    projectTypeId: track.projectTypeId,
    department: 'Computer Science',
    facultyId: faculty._id,
    facultyName: faculty.name,
    facultyIdNumber: faculty.facultyId,
    status: 'published',
  });
}

function applicationInput(overrides: Record<string, any> = {}) {
  return {
    department: 'Computer Science',
    stream: 'Computer Science',
    specialization: 'AI',
    cgpa: 8.5,
    semester: 5,
    researchAreas: ['Machine Learning'],
    ...overrides,
  };
}

describe('P3 application phase overhaul', () => {
  let track: ITermTrack;
  let projectType: any;

  beforeAll(async () => {
    await connectDatabase();
    // Force the partial-unique {applicant, projectId} indexes to build before
    // the concurrency test relies on them (autoIndex is async and otherwise
    // races the first test).
    await Application.init();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      SystemConfig.deleteMany({}), User.deleteMany({}), ProjectType.deleteMany({}),
      Term.deleteMany({}), TermTrack.deleteMany({}), Enrollment.deleteMany({}),
      Group.deleteMany({}), Project.deleteMany({}), Application.deleteMany({}),
      AuditLog.deleteMany({}), Notification.deleteMany({}), JoinRequest.deleteMany({}),
      GroupSizeExtensionRequest.deleteMany({}), MeetingRequest.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({
      instituteId: process.env.TEST_INSTITUTE_ID,
      instituteName: 'Test University',
      allowedEmailDomains: ['srmap.edu.in'],
      allowlistEmails: [],
    });
    invalidateSystemConfigCache();

    projectType = await ProjectType.create({ code: 'UROP', label: 'UROP' });
    const term = await createTerm({
      academicYear: '2026-27',
      name: `Odd-${++seq}`,
      sequence: 1,
      startDate: new Date('2026-07-01'),
      endDate: new Date('2026-12-15'),
    });
    const draft = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: {
        components: [
          { key: 'cla-1', name: 'CLA-1', kind: 'internal', conductedMarks: 100, convertedWeight: 100, order: 1 },
        ],
        gradingMode: 'internal-only',
      } as any,
      groupRules: { allowSolo: true, minSize: 2, maxSize: 3, maxGroupsPerFaculty: 5, maxApplicationsPerStudent: 2 },
    });
    track = await finalizeTrack(draft._id.toString());
  });

  // -------------------------------------------------------------------------
  // Split flow (item 8)
  // -------------------------------------------------------------------------

  it('locks the solo/group path choice; restart clears it (audited hard delete)', async () => {
    const student = await makeStudent('Solo Sam');
    await enroll(student, track);

    const enrollment = await choosePath(student._id, track._id, 'solo');
    expect(enrollment.applicationPath).toBe('solo');

    await expect(choosePath(student._id, track._id, 'group'))
      .rejects.toMatchObject({ code: 'PATH_ALREADY_CHOSEN' });

    const faculty = await makeFaculty('Prof A');
    const project = await makeProject(faculty, track, 'P-A');
    await createApplications({
      studentId: student._id,
      trackId: track._id,
      selectedProjects: [project._id],
      ...applicationInput(),
    });

    const summary = await restartApplicationPhase(student._id, track._id);
    expect(summary.deletedApplications).toBe(1);

    const after = await Enrollment.findOne({ userId: student._id, trackId: track._id });
    expect(after!.applicationPath).toBeUndefined();
    expect(await Application.countDocuments({ studentId: student._id })).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'application-phase.restart' })).toBe(1);
  });

  it('leader restart dissolves the whole group, deletes its applications and notifies members', async () => {
    const leader = await makeStudent('Lead Lara');
    const member = await makeStudent('Member Max');
    await enroll(leader, track);
    await enroll(member, track);
    await choosePath(leader._id, track._id, 'group');
    await choosePath(member._id, track._id, 'group');

    const group = await createGroup({ leaderId: leader._id, trackId: track._id });
    await joinGroup(member._id, group.groupCode, track._id);

    const faculty = await makeFaculty('Prof B');
    const project = await makeProject(faculty, track, 'P-B');
    await createApplications({
      groupId: group._id,
      trackId: track._id,
      selectedProjects: [project._id],
      ...applicationInput(),
    });

    const summary = await restartApplicationPhase(leader._id, track._id);
    expect(summary.dissolvedGroup).toBe(true);
    expect(summary.deletedApplications).toBe(1);
    expect(await Group.countDocuments({})).toBe(0);

    const memberEnrollment = await Enrollment.findOne({ userId: member._id, trackId: track._id });
    expect(memberEnrollment!.groupId).toBeUndefined();
    expect(await Notification.countDocuments({ channel: 'in-app', userId: member._id, templateKey: 'group.dissolved' })).toBeGreaterThan(0);
    expect(await AuditLog.countDocuments({ action: 'application-phase.restart.dissolve-group' })).toBe(1);
  });

  it('restart is blocked once a project is assigned', async () => {
    const student = await makeStudent('Won Wendy');
    await enroll(student, track);
    await choosePath(student._id, track._id, 'solo');
    const faculty = await makeFaculty('Prof C');
    const project = await makeProject(faculty, track, 'P-C');
    const [app] = await createApplications({
      studentId: student._id,
      trackId: track._id,
      selectedProjects: [project._id],
      ...applicationInput(),
    });
    await acceptApplication(app._id, project._id, faculty._id);

    await expect(restartApplicationPhase(student._id, track._id))
      .rejects.toMatchObject({ code: 'ALREADY_ASSIGNED' });
  });

  // -------------------------------------------------------------------------
  // Quota + reject → re-apply (item 6)
  // -------------------------------------------------------------------------

  it('enforces the track quota on concurrent pending applications; rejection frees the slot', async () => {
    const student = await makeStudent('Quota Quinn');
    await enroll(student, track);
    await choosePath(student._id, track._id, 'solo');
    const faculty = await makeFaculty('Prof D');
    const p1 = await makeProject(faculty, track, 'P-1');
    const p2 = await makeProject(faculty, track, 'P-2');
    const p3 = await makeProject(faculty, track, 'P-3');

    await createApplications({
      studentId: student._id,
      trackId: track._id,
      selectedProjects: [p1._id, p2._id],
      ...applicationInput(),
    });

    // Quota is 2 — a third concurrent application must fail.
    await expect(createApplications({
      studentId: student._id,
      trackId: track._id,
      selectedProjects: [p3._id],
      ...applicationInput(),
    })).rejects.toThrow(/quota exceeded/i);

    // Faculty rejects one → slot regained → re-apply works (phase scenario).
    const appOnP1 = await Application.findOne({ studentId: student._id, projectId: p1._id });
    await rejectApplication(appOnP1!._id, faculty._id, 'Not a fit');
    expect(await Notification.countDocuments({ channel: 'in-app', userId: student._id, templateKey: 'application.rejected' })).toBe(1);

    const reapplied = await createApplications({
      studentId: student._id,
      trackId: track._id,
      selectedProjects: [p3._id],
      ...applicationInput(),
    });
    expect(reapplied).toHaveLength(1);
    expect(await AuditLog.countDocuments({ action: 'application.reject' })).toBe(1);
  });

  // -------------------------------------------------------------------------
  // Accept → cascade release + D14 project ID (items 6, 9)
  // -------------------------------------------------------------------------

  it('acceptance assigns the D14 project ID, releases own + competing applications and regains quota', async () => {
    const winner = await makeStudent('Winner Will');
    const rival = await makeStudent('Rival Rita');
    await enroll(winner, track);
    await enroll(rival, track);
    await choosePath(winner._id, track._id, 'solo');
    await choosePath(rival._id, track._id, 'solo');

    const faculty = await makeFaculty('Prof E');
    const contested = await makeProject(faculty, track, 'Contested');
    const other = await makeProject(faculty, track, 'Other');

    const [winnerApp] = await createApplications({
      studentId: winner._id, trackId: track._id, selectedProjects: [contested._id], ...applicationInput(),
    });
    await createApplications({
      studentId: winner._id, trackId: track._id, selectedProjects: [other._id], ...applicationInput(),
    });
    await createApplications({
      studentId: rival._id, trackId: track._id, selectedProjects: [contested._id], ...applicationInput(),
    });

    await acceptApplication(winnerApp._id, contested._id, faculty._id);

    // D14: official project ID replaces the interim listing ID.
    const project = await Project.findById(contested._id);
    expect(project!.projectId).toBe(`UROP_2022_${faculty.facultyId}_1`);
    expect(project!.status).toBe('assigned');

    // Winner's other application released (own-acceptance cascade).
    const winnerOther = await Application.findOne({ studentId: winner._id, projectId: other._id });
    expect(winnerOther!.status).toBe('released');

    // Rival's application on the contested project released + notified + audited.
    const rivalApp = await Application.findOne({ studentId: rival._id, projectId: contested._id });
    expect(rivalApp!.status).toBe('released');
    expect(rivalApp!.metadata.cascade).toBe('project-assigned');
    expect(await Notification.countDocuments({ channel: 'in-app', userId: rival._id, templateKey: 'application.released' })).toBe(1);
    expect(await Notification.countDocuments({ channel: 'in-app', userId: winner._id, templateKey: 'application.accepted' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'application.accept' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'application.release.cascade' })).toBe(1);

    // Rival regained quota: 0 pending of 2 → can apply to 2 projects again.
    const p4 = await makeProject(faculty, track, 'P-4');
    const reapplied = await createApplications({
      studentId: rival._id, trackId: track._id, selectedProjects: [p4._id, other._id], ...applicationInput(),
    });
    expect(reapplied).toHaveLength(2);

    // Enrollment reflects the assignment (P1 resolution path).
    const winnerEnrollment = await Enrollment.findOne({ userId: winner._id, trackId: track._id });
    expect(winnerEnrollment!.projectId!.toString()).toBe(contested._id.toString());
  });

  // -------------------------------------------------------------------------
  // Member-initiated revoke (item 4)
  // -------------------------------------------------------------------------

  it('any group member can revoke a pending group application; members are notified and the actor audited', async () => {
    const leader = await makeStudent('Lead Liam');
    const member = await makeStudent('Member Mia');
    await enroll(leader, track);
    await enroll(member, track);
    await choosePath(leader._id, track._id, 'group');
    await choosePath(member._id, track._id, 'group');
    const group = await createGroup({ leaderId: leader._id, trackId: track._id });
    await joinGroup(member._id, group.groupCode, track._id);

    const faculty = await makeFaculty('Prof F');
    const project = await makeProject(faculty, track, 'P-F');
    const [app] = await createApplications({
      groupId: group._id, trackId: track._id, selectedProjects: [project._id], ...applicationInput(),
    });

    // The NON-leader member revokes.
    const result = await revokeApplication(app._id, member._id);
    expect(result.success).toBe(true);
    expect(await Application.countDocuments({})).toBe(0);
    expect(await Notification.countDocuments({ channel: 'in-app', userId: leader._id, templateKey: 'application.revoked' })).toBe(1);

    const auditRow = await AuditLog.findOne({ action: 'application.revoke' });
    expect(auditRow).not.toBeNull();
    expect((auditRow!.actor as any).userId.toString()).toBe(member._id.toString());
  });

  // -------------------------------------------------------------------------
  // Concurrency backstop: partial-unique {applicant, projectId} on pending
  // -------------------------------------------------------------------------

  it('rejects a second pending application for the same (group, project) at the DB layer', async () => {
    const leader = await makeStudent('Race Leader');
    await enroll(leader, track);
    await choosePath(leader._id, track._id, 'group');
    const group = await createGroup({ leaderId: leader._id, trackId: track._id });
    const faculty = await makeFaculty('Prof Race');
    const project = await makeProject(faculty, track, 'P-Race');

    const base = {
      groupId: group._id, termId: track.termId, trackId: track._id, projectId: project._id,
      department: 'CS', stream: 'CS', semester: 5, status: 'pending' as const,
    };
    await Application.create(base);

    // Second identical pending row — the pre-check in createApplications would
    // catch this, so insert straight through the model to prove the index does.
    await expect(Application.create(base)).rejects.toMatchObject({ code: 11000 });

    // A non-pending row for the same pair is still allowed (re-application path).
    await expect(Application.create({ ...base, status: 'rejected' })).resolves.toBeDefined();

    // A different group applying to the same project is unaffected.
    const other = await makeStudent('Other Leader');
    await enroll(other, track);
    await choosePath(other._id, track._id, 'group');
    const otherGroup = await createGroup({ leaderId: other._id, trackId: track._id });
    await expect(
      Application.create({ ...base, groupId: otherGroup._id })
    ).resolves.toBeDefined();
  });

  it('rejects a second pending application for the same (solo student, project)', async () => {
    const student = await makeStudent('Solo Race');
    await enroll(student, track);
    await choosePath(student._id, track._id, 'solo');
    const faculty = await makeFaculty('Prof Solo Race');
    const project = await makeProject(faculty, track, 'P-Solo-Race');

    const base = {
      studentId: student._id, termId: track.termId, trackId: track._id, projectId: project._id,
      department: 'CS', stream: 'CS', semester: 5, status: 'pending' as const,
    };
    await Application.create(base);
    await expect(Application.create(base)).rejects.toMatchObject({ code: 11000 });

    // Different student, same project — fine (the $exists guard keeps the solo
    // and group partial filters from folding null keys together).
    const student2 = await makeStudent('Solo Race Two');
    await enroll(student2, track);
    await expect(
      Application.create({ ...base, studentId: student2._id })
    ).resolves.toBeDefined();
  });

  // -------------------------------------------------------------------------
  // Join/merge engine (item 6)
  // -------------------------------------------------------------------------

  it('team-up: solo + solo forms a group and flips both paths to group', async () => {
    const a = await makeStudent('Alpha');
    const b = await makeStudent('Beta');
    await enroll(a, track);
    await enroll(b, track);
    await choosePath(a._id, track._id, 'solo');
    await choosePath(b._id, track._id, 'solo');

    const request = await createJoinRequest({
      kind: 'team-up', initiatorId: a._id, trackId: track._id, targetUserId: b._id.toString(),
    });
    expect(await Notification.countDocuments({ channel: 'in-app', userId: b._id, templateKey: 'join-request.received' })).toBe(1);

    const decided = await decideJoinRequest(request._id, b._id, 'accepted');
    expect(decided.status).toBe('accepted');

    const group = await Group.findOne({ members: a._id });
    expect(group).not.toBeNull();
    expect(group!.members.map(String).sort()).toEqual([a._id.toString(), b._id.toString()].sort());
    expect(group!.leaderId.toString()).toBe(a._id.toString());

    for (const uid of [a._id, b._id]) {
      const e = await Enrollment.findOne({ userId: uid, trackId: track._id });
      expect(e!.applicationPath).toBe('group');
      expect(e!.groupId!.toString()).toBe(group!._id.toString());
    }
  });

  it('merge under cap succeeds; merge over cap is blocked with GROUP_FULL', async () => {
    // Track maxSize = 3. Target group of 2 + source of 1 → merge OK.
    const [l1, m1, l2, extra1, extra2] = await Promise.all(
      ['L-One', 'M-One', 'L-Two', 'Extra-1', 'Extra-2'].map(makeStudent)
    );
    for (const s of [l1, m1, l2, extra1, extra2]) await enroll(s, track);
    for (const s of [l1, m1, l2, extra1, extra2]) await choosePath(s._id, track._id, 'group');

    const target = await createGroup({ leaderId: l1._id, trackId: track._id });
    await joinGroup(m1._id, target.groupCode, track._id);
    const source = await createGroup({ leaderId: l2._id, trackId: track._id });

    const mergeReq = await createJoinRequest({
      kind: 'merge-group', initiatorId: l2._id, trackId: track._id, targetGroupId: target._id.toString(),
    });
    await decideJoinRequest(mergeReq._id, l1._id, 'accepted');

    const merged = await Group.findById(target._id);
    expect(merged!.members).toHaveLength(3);
    expect(await Group.findById(source._id)).toBeNull();

    // Now the target is at cap (3/3): another merge attempt must be blocked.
    const source2 = await createGroup({ leaderId: extra1._id, trackId: track._id });
    await joinGroup(extra2._id, source2.groupCode, track._id);
    await expect(createJoinRequest({
      kind: 'merge-group', initiatorId: extra1._id, trackId: track._id, targetGroupId: target._id.toString(),
    })).rejects.toMatchObject({ code: 'GROUP_FULL' });
  });

  it('extension request → approve raises the cap → previously blocked join succeeds (phase scenario)', async () => {
    const [l1, m1, m2, joiner] = await Promise.all(['XL-Lead', 'XL-M1', 'XL-M2', 'XL-Joiner'].map(makeStudent));
    for (const s of [l1, m1, m2, joiner]) await enroll(s, track);
    for (const s of [l1, m1, m2]) await choosePath(s._id, track._id, 'group');
    await choosePath(joiner._id, track._id, 'solo');

    const group = await createGroup({ leaderId: l1._id, trackId: track._id });
    await joinGroup(m1._id, group.groupCode, track._id);
    await joinGroup(m2._id, group.groupCode, track._id); // group at cap 3/3

    const faculty = await makeFaculty('Prof X');
    const project = await makeProject(faculty, track, 'P-X');
    const [app] = await createApplications({
      groupId: group._id, trackId: track._id, selectedProjects: [project._id], ...applicationInput(),
    });
    await acceptApplication(app._id, project._id, faculty._id);

    // Joining the accepted-but-full project is blocked.
    await expect(createJoinRequest({
      kind: 'join-group', initiatorId: joiner._id, trackId: track._id, targetGroupId: group._id.toString(),
    })).rejects.toMatchObject({ code: 'GROUP_FULL' });

    // Faculty requests an extension; coordinator approves; cap follows the new limit.
    const admin = await User.create({
      name: 'Coordinator', email: `coord${++seq}@srmap.edu.in`, googleId: `google-admin-${seq}`, role: 'admin', department: 'CSE',
    });
    const extension = await createExtensionRequest({
      facultyId: faculty._id, projectId: project._id, requestedMaxSize: 4, reason: 'Scope grew, need one more member',
    });
    await decideExtensionRequest(extension._id, admin._id, 'approved', 'Justified');
    expect((await Group.findById(group._id))!.maxSizeOverride).toBe(4);
    expect(await Notification.countDocuments({ channel: 'in-app', userId: faculty._id, templateKey: 'extension.decided' })).toBe(1);

    // The join now goes through — faculty consent only. Once a group's
    // project is accepted, who joins is the supervising faculty's call, not
    // the leader's (joinRequestService.ts's `join-group` case, `if
    // (targetGroup.assignedProjectId)` branch), so there's no separate
    // leader-consent step here.
    const joinReq = await createJoinRequest({
      kind: 'join-group', initiatorId: joiner._id, trackId: track._id, targetGroupId: group._id.toString(),
    });
    expect(joinReq.consents.map(c => c.role).sort()).toEqual(['faculty']);
    await decideJoinRequest(joinReq._id, faculty._id, 'accepted');

    const finalGroup = await Group.findById(group._id);
    expect(finalGroup!.members).toHaveLength(4);

    // The joiner's enrollment inherited the project/faculty and flipped to group path.
    const joinerEnrollment = await Enrollment.findOne({ userId: joiner._id, trackId: track._id });
    expect(joinerEnrollment!.projectId!.toString()).toBe(project._id.toString());
    expect(joinerEnrollment!.applicationPath).toBe('group');
    expect(await AuditLog.countDocuments({ action: 'extension-request.approved' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'join-request.execute.join-group' })).toBe(1);
  });

  it('faculty-pick into a solo-assigned project forms a group led by the assignee', async () => {
    const soloist = await makeStudent('Solo Star');
    const picked = await makeStudent('Picked Pat');
    await enroll(soloist, track);
    await enroll(picked, track);
    await choosePath(soloist._id, track._id, 'solo');
    await choosePath(picked._id, track._id, 'solo');

    const faculty = await makeFaculty('Prof P');
    const project = await makeProject(faculty, track, 'P-P');
    const [app] = await createApplications({
      studentId: soloist._id, trackId: track._id, selectedProjects: [project._id], ...applicationInput(),
    });
    await acceptApplication(app._id, project._id, faculty._id);

    const pick = await createJoinRequest({
      kind: 'faculty-pick', initiatorId: faculty._id, trackId: track._id,
      targetUserId: picked._id.toString(), targetProjectId: project._id.toString(),
    });
    // Both the picked student and the current assignee must consent.
    expect(pick.consents.map(c => c.role).sort()).toEqual(['target-leader', 'target-student']);
    await decideJoinRequest(pick._id, picked._id, 'accepted');
    await decideJoinRequest(pick._id, soloist._id, 'accepted');

    const group = await Group.findOne({ assignedProjectId: project._id });
    expect(group).not.toBeNull();
    expect(group!.leaderId.toString()).toBe(soloist._id.toString());
    expect(group!.members.map(String).sort()).toEqual([soloist._id, picked._id].map(String).sort());

    const reloaded = await Project.findById(project._id);
    expect(reloaded!.assignedTo!.toString()).toBe(group!._id.toString());
  });

  // -------------------------------------------------------------------------
  // Meeting requests (application-phase core)
  // -------------------------------------------------------------------------

  it('meeting request: student proposes slots, faculty confirms one, both sides notified + audited', async () => {
    const student = await makeStudent('Meet Mo');
    await enroll(student, track);
    const faculty = await makeFaculty('Prof M');

    const slot1 = new Date(Date.now() + 24 * 3600 * 1000);
    const slot2 = new Date(Date.now() + 48 * 3600 * 1000);
    const request = await createMeetingRequest({
      requesterId: student._id, trackId: track._id, facultyId: faculty._id.toString(),
      purpose: 'Discuss the proposal', proposedSlots: [{ start: slot1 }, { start: slot2 }],
    });
    expect(await Notification.countDocuments({ channel: 'in-app', userId: faculty._id, templateKey: 'meeting-request.received' })).toBe(1);

    const confirmed = await respondMeetingRequest({
      requestId: request._id, facultyId: faculty._id, action: 'confirmed', slotIndex: 1, note: 'See you then',
    });
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.confirmedSlotIndex).toBe(1);
    expect(await Notification.countDocuments({ channel: 'in-app', userId: student._id, templateKey: 'meeting-request.confirmed' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'meeting-request.confirmed' })).toBe(1);

    // Past slots are rejected.
    await expect(createMeetingRequest({
      requesterId: student._id, trackId: track._id, facultyId: faculty._id.toString(),
      proposedSlots: [{ start: new Date(Date.now() - 1000) }],
    })).rejects.toMatchObject({ code: 'SLOT_IN_PAST' });
  });

  // -------------------------------------------------------------------------
  // Marketplace (item 5) + phase state (UI shell)
  // -------------------------------------------------------------------------

  it('marketplace groups projects faculty-wise with live vacancy counts', async () => {
    const f1 = await makeFaculty('Prof One');
    const f2 = await makeFaculty('Prof Two');
    await makeProject(f1, track, 'Open project');
    const assignedProject = await makeProject(f2, track, 'Assigned project');

    const leader = await makeStudent('ML Lead');
    const member = await makeStudent('ML Member');
    await enroll(leader, track);
    await enroll(member, track);
    await choosePath(leader._id, track._id, 'group');
    await choosePath(member._id, track._id, 'group');
    const group = await createGroup({ leaderId: leader._id, trackId: track._id });
    await joinGroup(member._id, group.groupCode, track._id);
    const [app] = await createApplications({
      groupId: group._id, trackId: track._id, selectedProjects: [assignedProject._id], ...applicationInput(),
    });
    await acceptApplication(app._id, assignedProject._id, f2._id);

    const market = await getMarketplace(track._id);
    expect(market.facultyCount).toBe(2);
    const f2Entry = market.faculty.find((f: any) => f.faculty._id === f2._id.toString());
    expect(f2Entry.groupSlots).toMatchObject({ max: 5, accepted: 1, remaining: 4 });
    const assignedEntry = f2Entry.projects[0];
    expect(assignedEntry.vacancy).toMatchObject({ kind: 'assigned', memberCap: 3, memberCount: 2, memberVacancies: 1 });

    // availability=vacancy returns only the under-cap assigned project.
    const vacancyOnly = await getMarketplace(track._id, { availability: 'vacancy' });
    expect(vacancyOnly.projectCount).toBe(1);
    // availability=open returns only the unassigned listing.
    const openOnly = await getMarketplace(track._id, { availability: 'open' });
    expect(openOnly.projectCount).toBe(1);
    expect(openOnly.faculty[0].faculty._id).toBe(f1._id.toString());
  });

  it('phase state aggregates path, group, quota and applications for the UI shell', async () => {
    const student = await makeStudent('State Stu');
    await enroll(student, track);
    await choosePath(student._id, track._id, 'solo');
    const faculty = await makeFaculty('Prof S');
    const project = await makeProject(faculty, track, 'P-S');
    await createApplications({
      studentId: student._id, trackId: track._id, selectedProjects: [project._id], ...applicationInput(),
    });

    const state = await getPhaseState(student._id, track._id);
    expect(state.enrollment.applicationPath).toBe('solo');
    expect(state.group).toBeNull();
    expect(state.applications).toHaveLength(1);
    expect(state.quota).toEqual({ max: 2, pending: 1, remaining: 1 });
  });

  it('resolveBatchYear finds a 20xx year without assuming a registration format', () => {
    expect(resolveBatchYear({ studentId: 'AP2022110010012', email: 'x@srmap.edu.in' } as any)).toBe('2022');
    expect(resolveBatchYear({ studentId: 'NOYEAR', email: 'jane_2023@srmap.edu.in' } as any)).toBe('2023');
    expect(resolveBatchYear(null)).toBe(String(new Date().getFullYear()));
  });
});
