/**
 * P9A.5 — faculty home rebuild (item 20). Verifies the new
 * `GET /users/faculty-dashboard` aggregate (`facultyDashboardService.ts`)
 * returns correct counts/lists across every category the rebuilt
 * FacultyDashboard.tsx action-queue surfaces, seeded with at least one
 * pending item in each: pending applications, pending MoM approvals,
 * grading progress (internal-only, per DOM component), panel duties,
 * upcoming meetings, pending reschedule requests, pending meeting requests,
 * and per-track supervised group/solo/project counts.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { ProjectType } from '../../models/ProjectType';
import { Term } from '../../models/Term';
import { TermTrack, ITermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Group } from '../../models/Group';
import { Project } from '../../models/Project';
import { Application } from '../../models/Application';
import { MeetingLog } from '../../models/MeetingLog';
import { RescheduleRequest } from '../../models/RescheduleRequest';
import { MeetingRequest } from '../../models/MeetingRequest';
import { StudentEvaluation } from '../../models/StudentEvaluation';
import { Panel } from '../../models/Panel';
import { PanelAssignment } from '../../models/PanelAssignment';
import { Window } from '../../models/Window';
import { AuditLog } from '../../models/AuditLog';
import { Notification } from '../../models/Notification';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack, finalizeTrack, activateTerm } from '../../services/termPlanService';
import { createGroup } from '../../services/groupService';
import { generateAccessToken } from '../../services/jwtService';

process.env.RESEND_API_KEY = '';

const DOM = {
  components: [
    { key: 'review-1', name: 'Review-1', kind: 'internal' as const, conductedMarks: 20, convertedWeight: 10, order: 1 },
    { key: 'panel-review', name: 'Panel Review', kind: 'external' as const, conductedMarks: 100, convertedWeight: 50, order: 2 },
  ],
  gradingMode: 'internal-external' as const,
  internalSplit: 50,
  externalSplit: 50,
};

let seq = 0;

async function makeStudent(): Promise<any> {
  return User.create({
    name: `Student ${++seq}`, email: `student${seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`, role: 'student',
    studentId: `AP2022${String(seq).padStart(6, '0')}`, department: 'Computer Science',
  });
}

async function makeFaculty(): Promise<any> {
  return User.create({
    name: `Faculty ${++seq}`, email: `faculty${seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`, role: 'faculty',
    facultyId: `2012${seq}`, department: 'Computer Science',
    designation: 'Assistant Professor', dateOfJoining: new Date('2020-01-01'),
  });
}

async function makeTrack(): Promise<ITermTrack> {
  const projectType = await ProjectType.create({ code: `PT${++seq}`, label: `Track ${seq}` });
  const term = await createTerm({
    academicYear: '2026-27', name: `Odd-${seq}`, sequence: 1,
    startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15'),
  });
  await activateTerm(term._id.toString());
  const draft = await addTrack(term._id.toString(), {
    projectTypeId: projectType._id.toString(),
    dom: DOM as any,
    groupRules: { allowSolo: true, minSize: 1, maxSize: 4, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 5 },
  });
  return finalizeTrack(draft._id.toString());
}

async function makeAssignedGroup(faculty: any, track: ITermTrack) {
  const leader = await makeStudent();
  await Enrollment.create({ userId: leader._id, termId: track.termId, trackId: track._id, status: 'active' });
  const group = await createGroup({ leaderId: leader._id, trackId: track._id });
  const project = await Project.create({
    projectId: `LISTING-${++seq}`, title: `Project ${seq}`, brief: 'Brief',
    termId: track.termId, trackId: track._id, projectTypeId: track.projectTypeId,
    department: 'Computer Science', facultyId: faculty._id, facultyName: faculty.name,
    facultyIdNumber: faculty.facultyId, status: 'assigned',
  });
  group.assignedProjectId = project._id;
  group.assignedFacultyId = faculty._id;
  group.status = 'approved';
  await group.save();
  return { leader, group, project };
}

function authHeader(user: any, role = 'faculty') {
  const token = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: role as any });
  return `Bearer ${token}`;
}

async function facultyDashboard(faculty: any) {
  const app = createApp();
  const res = await request(app)
    .get('/api/v1/users/faculty-dashboard')
    .set('Authorization', authHeader(faculty))
    .expect(200);
  return res.body.data;
}

describe('P9A.5 — faculty dashboard aggregate', () => {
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
      Group.deleteMany({}), Project.deleteMany({}), Application.deleteMany({}),
      MeetingLog.deleteMany({}), RescheduleRequest.deleteMany({}), MeetingRequest.deleteMany({}),
      StudentEvaluation.deleteMany({}), Panel.deleteMany({}), PanelAssignment.deleteMany({}),
      Window.deleteMany({}), AuditLog.deleteMany({}), Notification.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({
      instituteId: process.env.TEST_INSTITUTE_ID,
      instituteName: 'Test University', allowedEmailDomains: ['srmap.edu.in'], allowlistEmails: [],
    });
    invalidateSystemConfigCache();
  });

  it('rejects a student caller', async () => {
    const student = await makeStudent();
    const app = createApp();
    await request(app)
      .get('/api/v1/users/faculty-dashboard')
      .set('Authorization', authHeader(student, 'student'))
      .expect(403);
  });

  it('returns all active finalized tracks even when the faculty has no projects yet', async () => {
    const faculty = await makeFaculty();
    const track = await makeTrack();
    const data = await facultyDashboard(faculty);
    expect(data.tracks).toHaveLength(1);
    expect(data.tracks[0].trackId).toBe(String(track._id));
    expect(data.tracks[0].projectCount).toBe(0);
    expect(data.tracks[0].supervisedGroupCount).toBe(0);
    expect(data.tracks[0].dom.components).toHaveLength(2);
  });

  it('reports zero-state correctly for a faculty with no supervision yet', async () => {
    const faculty = await makeFaculty();
    const data = await facultyDashboard(faculty);
    expect(data.tracks).toEqual([]);
    expect(data.pendingApplications.total).toBe(0);
    expect(data.pendingMomApprovals.total).toBe(0);
    expect(data.meetings.upcomingCount).toBe(0);
    expect(data.panelDuties.assignmentCount).toBe(0);
  });

  it('application/submission/assessment windows are system-wide on active tracks, like proposal windows', async () => {
    const faculty = await makeFaculty();
    const trackA = await makeTrack(); // faculty has a project here
    const trackB = await makeTrack(); // faculty has no project here
    const { project } = await makeAssignedGroup(faculty, trackA);
    void project;

    const now = Date.now();
    await Window.create({
      windowType: 'proposal', termId: trackA.termId, trackId: trackA._id,
      startDate: new Date(now - 86400000), endDate: new Date(now + 86400000), createdBy: faculty._id,
    });
    await Window.create({
      windowType: 'proposal', termId: trackB.termId, trackId: trackB._id,
      startDate: new Date(now - 86400000), endDate: new Date(now + 86400000), createdBy: faculty._id,
    });
    await Window.create({
      windowType: 'application', termId: trackA.termId, trackId: trackA._id,
      startDate: new Date(now - 86400000), endDate: new Date(now + 86400000), createdBy: faculty._id,
    });
    await Window.create({
      windowType: 'submission', termId: trackA.termId, trackId: trackA._id, componentKey: 'review-1',
      startDate: new Date(now - 86400000), endDate: new Date(now + 86400000), createdBy: faculty._id,
    });
    await Window.create({
      windowType: 'assessment', termId: trackA.termId, trackId: trackA._id, componentKey: 'review-1',
      startDate: new Date(now - 86400000), endDate: new Date(now + 86400000), createdBy: faculty._id,
    });
    // Surfaces on trackB too — faculty sees all active tracks on Home.
    await Window.create({
      windowType: 'application', termId: trackB.termId, trackId: trackB._id,
      startDate: new Date(now - 86400000), endDate: new Date(now + 86400000), createdBy: faculty._id,
    });

    const data = await facultyDashboard(faculty);

    expect(data.proposalWindows.map((w: any) => w.trackId).sort()).toEqual(
      [String(trackA._id), String(trackB._id)].sort()
    );

    expect(data.applicationWindows).toHaveLength(2);
    expect(data.applicationWindows.map((w: any) => w.trackId).sort()).toEqual(
      [String(trackA._id), String(trackB._id)].sort()
    );
    expect(data.applicationWindows.find((w: any) => w.trackId === String(trackA._id))?.state).toBe('open');

    expect(data.submissionWindows).toHaveLength(1);
    expect(data.submissionWindows[0].componentKey).toBe('review-1');
    expect(data.submissionWindows[0].componentName).toBe('Review-1');

    expect(data.assessmentWindows).toHaveLength(1);
    expect(data.assessmentWindows[0].componentKey).toBe('review-1');
  });

  it('counts a pending application on the faculty\'s own project, scoped by track', async () => {
    const faculty = await makeFaculty();
    const track = await makeTrack();
    const applicant = await makeStudent();
    const project = await Project.create({
      projectId: `LISTING-${++seq}`, title: 'Open Project', brief: 'Brief',
      termId: track.termId, trackId: track._id, projectTypeId: track.projectTypeId,
      department: 'Computer Science', facultyId: faculty._id, facultyName: faculty.name,
      facultyIdNumber: faculty.facultyId, status: 'published',
    });
    await Application.create({
      studentId: applicant._id, termId: track.termId, trackId: track._id, projectId: project._id,
      department: 'Computer Science', stream: 'B.Tech', semester: 5, status: 'pending',
    });

    const data = await facultyDashboard(faculty);
    expect(data.pendingApplications.total).toBe(1);
    expect(data.pendingApplications.byTrack).toEqual([{ trackId: String(track._id), count: 1 }]);
  });

  it('supervised group/solo/project counts, grading progress (internal-only, excludes external), and total per DOM component', async () => {
    const faculty = await makeFaculty();
    const track = await makeTrack();
    const { group, project } = await makeAssignedGroup(faculty, track); // 1 member (leader)

    // Solo-assigned student on the same track/faculty.
    const soloStudent = await makeStudent();
    const soloProject = await Project.create({
      projectId: `LISTING-${++seq}`, title: 'Solo Project', brief: 'Brief',
      termId: track.termId, trackId: track._id, projectTypeId: track.projectTypeId,
      department: 'Computer Science', facultyId: faculty._id, facultyName: faculty.name,
      facultyIdNumber: faculty.facultyId, status: 'assigned',
    });
    await Enrollment.create({
      userId: soloStudent._id, termId: track.termId, trackId: track._id, status: 'active',
      applicationPath: 'solo', projectId: soloProject._id, facultyId: faculty._id,
    });

    // Grade the group's one internal component for the group leader only — solo student ungraded.
    await StudentEvaluation.create({
      studentId: group.leaderId, projectId: project._id, facultyId: faculty._id,
      termId: track.termId, trackId: track._id,
      components: [{ componentKey: 'review-1', kind: 'internal', conduct: 15, convert: 7.5 }],
    });

    const data = await facultyDashboard(faculty);
    const t = data.tracks.find((x: any) => x.trackId === String(track._id));
    expect(t.supervisedGroupCount).toBe(1);
    expect(t.supervisedSoloCount).toBe(1);
    expect(t.projectCount).toBe(2);

    // Only the internal component appears — external ("panel-review") is panel-graded (P6), excluded.
    expect(data.gradingProgress).toHaveLength(1);
    expect(data.gradingProgress[0].componentKey).toBe('review-1');
    expect(data.gradingProgress[0].graded).toBe(1); // group leader
    expect(data.gradingProgress[0].total).toBe(2); // leader + solo student
  });

  it('pending MoM approvals and upcoming meetings, with recent/upcoming lists populated', async () => {
    const faculty = await makeFaculty();
    const track = await makeTrack();
    const { group, project } = await makeAssignedGroup(faculty, track);

    await MeetingLog.create({
      type: 'supervisor', groupId: group._id, projectId: project._id, termId: track.termId, trackId: track._id,
      facultyId: faculty._id, createdBy: group.leaderId,
      attendees: [{ studentId: group.leaderId, present: true }],
      mode: 'online', meetingDate: new Date(Date.now() - 86400000), startedAt: new Date(Date.now() - 86400000),
      endedAt: new Date(Date.now() - 86400000 + 1800000), status: 'mom-submitted', momPdfUrl: 'https://x/mom.pdf',
    });
    await MeetingLog.create({
      type: 'supervisor', groupId: group._id, projectId: project._id, termId: track.termId, trackId: track._id,
      facultyId: faculty._id, createdBy: group.leaderId,
      attendees: [{ studentId: group.leaderId, present: true }],
      mode: 'online', meetingDate: new Date(Date.now() + 86400000), startedAt: new Date(Date.now() + 86400000),
      status: 'scheduled',
    });

    const data = await facultyDashboard(faculty);
    expect(data.pendingMomApprovals.total).toBe(1);
    expect(data.pendingMomApprovals.recent).toHaveLength(1);
    expect(data.pendingMomApprovals.recent[0].projectTitle).toBe(project.title);
    expect(data.meetings.upcomingCount).toBe(1);
    expect(data.meetings.upcoming[0].projectTitle).toBe(project.title);
  });

  it('pending reschedule requests resolve via the meeting -> facultyId join (no direct facultyId on RescheduleRequest)', async () => {
    const faculty = await makeFaculty();
    const track = await makeTrack();
    const { group, project } = await makeAssignedGroup(faculty, track);
    const meeting = await MeetingLog.create({
      type: 'supervisor', groupId: group._id, projectId: project._id, termId: track.termId, trackId: track._id,
      facultyId: faculty._id, createdBy: group.leaderId,
      attendees: [{ studentId: group.leaderId, present: true }],
      mode: 'online', meetingDate: new Date(Date.now() + 86400000), startedAt: new Date(Date.now() + 86400000),
      status: 'scheduled',
    });
    await RescheduleRequest.create({
      meetingId: meeting._id, termId: track.termId, trackId: track._id, requestedBy: group.leaderId,
      reason: 'Clashing exam', proposedSlot: { start: new Date(Date.now() + 2 * 86400000) }, status: 'pending',
    });

    const data = await facultyDashboard(faculty);
    expect(data.pendingRescheduleCount).toBe(1);
  });

  it('pending meeting requests count', async () => {
    const faculty = await makeFaculty();
    const track = await makeTrack();
    const { group, project } = await makeAssignedGroup(faculty, track);
    await MeetingRequest.create({
      requesterId: group.leaderId, facultyId: faculty._id, groupId: group._id, projectId: project._id,
      termId: track.termId, trackId: track._id, status: 'pending',
      proposedSlots: [{ start: new Date(Date.now() + 86400000), end: new Date(Date.now() + 86400000 + 1800000) }],
    });

    const data = await facultyDashboard(faculty);
    expect(data.pendingMeetingRequestCount).toBe(1);
  });

  it('panel duties: assignment count, next date, and published panel count for a faculty panelist', async () => {
    const faculty = await makeFaculty();
    const p2 = await makeFaculty();
    const p3 = await makeFaculty();
    const supervisor = await makeFaculty();
    const track = await makeTrack();
    const { project } = await makeAssignedGroup(supervisor, track);

    const panel = await Panel.create({
      termId: track.termId, trackId: track._id, panelNumber: 1,
      members: [{ facultyId: faculty._id, seat: 1 }, { facultyId: p2._id, seat: 2 }, { facultyId: p3._id, seat: 3 }],
      status: 'published',
    });
    const student = await makeStudent();
    await PanelAssignment.create({
      panelId: panel._id, termId: track.termId, trackId: track._id, projectId: project._id,
      studentIds: [student._id], supervisorFacultyId: supervisor._id,
      date: new Date(Date.now() + 3 * 86400000), slot: 'forenoon', order: 1,
    });

    const data = await facultyDashboard(faculty);
    expect(data.panelDuties.assignmentCount).toBe(1);
    expect(data.panelDuties.publishedPanelCount).toBe(1);
    expect(data.panelDuties.nextDate).not.toBeNull();
  });

  it('a coordinator (isCoordinator flag -> effective role "coordinator") can access the same endpoint', async () => {
    const coordinator = await makeFaculty();
    coordinator.isCoordinator = true;
    await coordinator.save();
    const app = createApp();
    await request(app)
      .get('/api/v1/users/faculty-dashboard')
      .set('Authorization', authHeader(coordinator, 'coordinator'))
      .expect(200);
  });
});
