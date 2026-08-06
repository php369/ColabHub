/**
 * P9A.4 — student home rebuild (item 19). Verifies the rebuilt
 * `/users/dashboard-data` aggregate (`studentDashboardService.ts`) at each
 * lifecycle stage the rebuilt StudentDashboard.tsx renders differently for:
 * pre-formation, group-formed-not-assigned, fully assigned (group + faculty
 * + project), solo-assigned, and the multi-track case that was a live bug in
 * the pre-P9A.4 shape (a student in two tracks always saw the first
 * enrollment's group, regardless of which track it actually belonged to).
 * Also covers the windows timeline classification (open/upcoming/closed)
 * and that `effectiveMaxSize` reflects the group's own maxSizeOverride
 * rather than the track's default — the phase's own "no hardcoded 4"
 * criterion, proven against a custom maxSize.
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
  ],
  gradingMode: 'internal-only' as const,
};

let seq = 0;

async function makeStudent(): Promise<any> {
  return User.create({
    name: `Student ${++seq}`,
    email: `student${seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`,
    role: 'student',
    studentId: `AP2022${String(seq).padStart(6, '0')}`,
    department: 'Computer Science',
  });
}

async function makeFaculty(cabinLocation?: string): Promise<any> {
  return User.create({
    name: `Faculty ${++seq}`,
    email: `faculty${seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`,
    role: 'faculty',
    facultyId: `2012${seq}`,
    department: 'Computer Science',
    cabinLocation,
  });
}

async function makeTrack(maxSize = 4): Promise<ITermTrack> {
  const projectType = await ProjectType.create({ code: `PT${++seq}`, label: `Track ${seq}` });
  const term = await createTerm({
    academicYear: '2026-27',
    name: `Odd-${seq}`,
    sequence: 1,
    startDate: new Date('2026-07-01'),
    endDate: new Date('2026-12-15'),
  });
  await activateTerm(term._id.toString());
  const draft = await addTrack(term._id.toString(), {
    projectTypeId: projectType._id.toString(),
    dom: DOM as any,
    groupRules: { allowSolo: true, minSize: 1, maxSize, maxGroupsPerFaculty: 5, maxApplicationsPerStudent: 2 },
  });
  return finalizeTrack(draft._id.toString());
}

async function dashboardData(userId: mongoose.Types.ObjectId) {
  const app = createApp();
  const token = generateAccessToken({ userId: userId.toString(), email: 'x@srmap.edu.in', name: 'x', role: 'student' as any });
  const res = await request(app).get('/api/v1/users/dashboard-data').set('Authorization', `Bearer ${token}`).expect(200);
  return res.body.data;
}

describe('P9A.4 — student dashboard aggregate', () => {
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
      Window.deleteMany({}), AuditLog.deleteMany({}), Notification.deleteMany({}),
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

  it('pre-formation: enrolled with no path chosen shows a null group and no faculty/project', async () => {
    const track = await makeTrack();
    const student = await makeStudent();
    await Enrollment.create({ userId: student._id, termId: track.termId, trackId: track._id, status: 'active' });

    const data = await dashboardData(student._id);
    expect(data.tracks).toHaveLength(1);
    expect(data.tracks[0].applicationPath).toBeUndefined();
    expect(data.tracks[0].group).toBeNull();
    expect(data.tracks[0].faculty).toBeNull();
    expect(data.tracks[0].project).toBeNull();
  });

  it('group formed, not yet assigned: group card populated, faculty/project still null', async () => {
    const track = await makeTrack();
    const leader = await makeStudent();
    await Enrollment.create({ userId: leader._id, termId: track.termId, trackId: track._id, status: 'active', applicationPath: 'group', pathChosenAt: new Date() });
    await createGroup({ leaderId: leader._id, trackId: track._id, groupName: 'Team Alpha' });

    const data = await dashboardData(leader._id);
    const t = data.tracks[0];
    expect(t.group).not.toBeNull();
    expect(t.group.groupName).toBe('Team Alpha');
    expect(t.group.status).toBe('forming');
    expect(t.faculty).toBeNull();
    expect(t.project).toBeNull();
  });

  it('effectiveMaxSize reflects maxSizeOverride, not the track default (no hardcoded capacity)', async () => {
    const track = await makeTrack(3); // track default maxSize = 3
    const leader = await makeStudent();
    await Enrollment.create({ userId: leader._id, termId: track.termId, trackId: track._id, status: 'active' });
    const group = await createGroup({ leaderId: leader._id, trackId: track._id });
    group.maxSizeOverride = 6; // approved extension request (P3)
    await group.save();

    const data = await dashboardData(leader._id);
    expect(data.tracks[0].group.effectiveMaxSize).toBe(6);
  });

  it('fully assigned group: group + faculty (with cabinLocation) + project (D14 projectId) all populated', async () => {
    const track = await makeTrack();
    const leader = await makeStudent();
    const faculty = await makeFaculty('B-204');
    await Enrollment.create({ userId: leader._id, termId: track.termId, trackId: track._id, status: 'active' });
    const group = await createGroup({ leaderId: leader._id, trackId: track._id });
    const project = await Project.create({
      projectId: 'UROP_2022_20125_1',
      title: 'Assigned Project', brief: 'Brief',
      termId: track.termId, trackId: track._id, projectTypeId: track.projectTypeId,
      department: 'Computer Science', facultyId: faculty._id, facultyName: faculty.name,
      facultyIdNumber: faculty.facultyId, status: 'assigned',
    });
    group.assignedProjectId = project._id;
    group.assignedFacultyId = faculty._id;
    group.status = 'approved';
    await group.save();

    const data = await dashboardData(leader._id);
    const t = data.tracks[0];
    expect(t.faculty.cabinLocation).toBe('B-204');
    expect(t.project.projectId).toBe('UROP_2022_20125_1');
  });

  it('solo-assigned: faculty/project resolve from the Enrollment directly (no Group)', async () => {
    const track = await makeTrack();
    const student = await makeStudent();
    const faculty = await makeFaculty('A-101');
    const project = await Project.create({
      projectId: 'IDP_2022_1_1',
      title: 'Solo Project', brief: 'Brief',
      termId: track.termId, trackId: track._id, projectTypeId: track.projectTypeId,
      department: 'Computer Science', facultyId: faculty._id, facultyName: faculty.name,
      facultyIdNumber: faculty.facultyId, status: 'assigned',
    });
    await Enrollment.create({
      userId: student._id, termId: track.termId, trackId: track._id, status: 'active',
      applicationPath: 'solo', pathChosenAt: new Date(),
      projectId: project._id, facultyId: faculty._id,
    });

    const data = await dashboardData(student._id);
    const t = data.tracks[0];
    expect(t.group).toBeNull();
    expect(t.faculty.name).toBe(faculty.name);
    expect(t.project.title).toBe('Solo Project');
  });

  it('multi-track: each track shows its own group, not the first enrollment found (the pre-9A.4 bug)', async () => {
    const trackA = await makeTrack();
    const trackB = await makeTrack();
    const student = await makeStudent();

    // Enrolled in both; only trackB has a group.
    await Enrollment.create({ userId: student._id, termId: trackA.termId, trackId: trackA._id, status: 'active' });
    await Enrollment.create({ userId: student._id, termId: trackB.termId, trackId: trackB._id, status: 'active' });
    await createGroup({ leaderId: student._id, trackId: trackB._id, groupName: 'Only On B' });

    const data = await dashboardData(student._id);
    expect(data.tracks).toHaveLength(2);
    const a = data.tracks.find((t: any) => t.trackId === String(trackA._id));
    const b = data.tracks.find((t: any) => t.trackId === String(trackB._id));
    expect(a.group).toBeNull();
    expect(b.group.groupName).toBe('Only On B');
  });

  it('windows classify into open/upcoming/closed against `now`, labeled with the DOM component name — no isActive write', async () => {
    const track = await makeTrack();
    const student = await makeStudent();
    await Enrollment.create({ userId: student._id, termId: track.termId, trackId: track._id, status: 'active' });

    const now = Date.now();
    const openWindow = await Window.create({
      windowType: 'submission', termId: track.termId, trackId: track._id, componentKey: 'review-1',
      startDate: new Date(now - 86400000), endDate: new Date(now + 86400000), createdBy: student._id,
    });
    const upcomingWindow = await Window.create({
      windowType: 'application', termId: track.termId, trackId: track._id,
      startDate: new Date(now + 86400000), endDate: new Date(now + 2 * 86400000), createdBy: student._id,
    });
    const proposalWindow = await Window.create({
      windowType: 'proposal', termId: track.termId, trackId: track._id,
      startDate: new Date(now - 3 * 86400000), endDate: new Date(now - 2 * 86400000), createdBy: student._id,
    });
    // isActive is computed at save time by the model's own pre-save hook — capture it,
    // then assert this endpoint doesn't overwrite it (read-only, unlike windowService).
    const isActiveAtSeed = openWindow.isActive;

    const data = await dashboardData(student._id);
    const windows = data.tracks[0].windows;
    const byType = (t: string) => windows.find((w: any) => w.windowType === t);
    expect(byType('submission').state).toBe('open');
    expect(byType('submission').componentName).toBe('Review-1');
    expect(byType('application').state).toBe('upcoming');
    // 'proposal' windows govern faculty creating projects, not students — the
    // dashboard timeline excludes them entirely (QA-gate fix).
    expect(byType('proposal')).toBeUndefined();

    const reloaded = await Window.findById(openWindow._id);
    expect(reloaded!.isActive).toBe(isActiveAtSeed);
    void upcomingWindow; void proposalWindow;
  });
});
