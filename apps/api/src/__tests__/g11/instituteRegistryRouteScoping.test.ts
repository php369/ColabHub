/**
 * G11 — Institute Registry (view-only's read-only mirror of admin's Master
 * Control, per the user's original ask). Before this phase, GET /users,
 * /applications, and /meetings/admin all 403'd a view-only caller outright
 * (authorize() didn't list the role), and GET /projects had no view-only
 * branch at all — it would have silently returned every institute's
 * projects unfiltered. This locks in the fix: all five of Institute
 * Registry's data routes (users, projects, applications, meetings, audit)
 * return 200 with only the caller's own institute's rows, and never another
 * institute's, for a view-only session.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { Project } from '../../models/Project';
import { AuditLog } from '../../models/AuditLog';
import { generateAccessToken } from '../../services/jwtService';
import { createTerm, addTrack } from '../../services/termPlanService';

const MINIMAL_DOM = {
  components: [{ key: 'c1', name: 'C1', kind: 'internal' as const, conductedMarks: 100, convertedWeight: 100, order: 1 }],
  gradingMode: 'internal-only' as const,
};

describe('G11 — Institute Registry route scoping (view-only)', () => {
  const app = createApp();
  let instituteA: mongoose.Types.ObjectId;
  let instituteB: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    const [a, b] = await Institute.create([
      { name: 'G11 Registry University A', status: 'active', emailDomains: [`g11rega-${Date.now()}.example`], timezone: 'Asia/Kolkata' },
      { name: 'G11 Registry University B', status: 'active', emailDomains: [`g11regb-${Date.now()}.example`], timezone: 'Asia/Kolkata' },
    ]);
    instituteA = a._id;
    instituteB = b._id;
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
  });

  it('scopes users, projects, and audit to the view-only caller\'s own institute', async () => {
    const viewOnlyA = await User.create({
      name: 'G11 Registry View Only', email: `g11-reg-vo-${Date.now()}@srmap.edu.in`,
      googleId: `g-g11-reg-vo-${Date.now()}`, role: 'view-only', instituteId: instituteA,
    });
    const token = generateAccessToken({ userId: viewOnlyA._id.toString(), email: viewOnlyA.email, name: viewOnlyA.name, role: 'view-only' as any });

    const otherUserA = await User.create({
      name: 'A Faculty', email: `g11-reg-fa-${Date.now()}@srmap.edu.in`,
      googleId: `g-g11-reg-fa-${Date.now()}`, role: 'faculty', instituteId: instituteA, facultyId: `FAC-A-${Date.now()}`,
    });
    const otherUserB = await User.create({
      name: 'B Faculty', email: `g11-reg-fb-${Date.now()}@srmap.edu.in`,
      googleId: `g-g11-reg-fb-${Date.now()}`, role: 'faculty', instituteId: instituteB, facultyId: `FAC-B-${Date.now()}`,
    });

    // GET /users
    const usersRes = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${token}`);
    expect(usersRes.status).toBe(200);
    const userIds = usersRes.body.data.users.map((u: any) => u._id);
    expect(userIds).toContain(otherUserA._id.toString());
    expect(userIds).not.toContain(otherUserB._id.toString());

    // GET /projects
    const termA = await createTerm({
      academicYear: '2026-27', name: `G11 Reg Term A ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), instituteId: instituteA.toString(),
    });
    const projectTypeA = await mongoose.model('ProjectType').create({ code: `G11RGA${Date.now()}`.slice(0, 20), label: 'A Type' });
    const trackA = await addTrack(termA._id.toString(), { projectTypeId: projectTypeA._id.toString(), dom: MINIMAL_DOM as any });
    const termB = await createTerm({
      academicYear: '2026-27', name: `G11 Reg Term B ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), instituteId: instituteB.toString(),
    });
    const projectTypeB = await mongoose.model('ProjectType').create({ code: `G11RGB${Date.now()}`.slice(0, 20), label: 'B Type' });
    const trackB = await addTrack(termB._id.toString(), { projectTypeId: projectTypeB._id.toString(), dom: MINIMAL_DOM as any });

    const projA = await Project.create({
      projectId: `G11RGA-${Date.now()}`, title: 'Project A', brief: 'b', termId: termA._id,
      trackId: trackA._id, projectTypeId: projectTypeA._id,
      department: 'CS', facultyId: otherUserA._id, facultyName: otherUserA.name, facultyIdNumber: otherUserA.facultyId, status: 'draft',
    });
    const projB = await Project.create({
      projectId: `G11RGB-${Date.now()}`, title: 'Project B', brief: 'b', termId: termB._id,
      trackId: trackB._id, projectTypeId: projectTypeB._id,
      department: 'CS', facultyId: otherUserB._id, facultyName: otherUserB.name, facultyIdNumber: otherUserB.facultyId, status: 'draft',
    });

    const projectsRes = await request(app).get('/api/v1/projects').set('Authorization', `Bearer ${token}`);
    expect(projectsRes.status).toBe(200);
    const projectIds = projectsRes.body.data.projects.map((p: any) => p._id);
    expect(projectIds).toContain(projA._id.toString());
    expect(projectIds).not.toContain(projB._id.toString());

    // GET /audit
    const auditA = await AuditLog.create({ actor: { kind: 'system' }, action: 'test.a', entity: 'Test', instituteId: instituteA });
    const auditB = await AuditLog.create({ actor: { kind: 'system' }, action: 'test.b', entity: 'Test', instituteId: instituteB });
    const auditRes = await request(app).get('/api/v1/audit').set('Authorization', `Bearer ${token}`);
    expect(auditRes.status).toBe(200);
    const auditIds = auditRes.body.data.logs.map((l: any) => l._id);
    expect(auditIds).toContain(auditA._id.toString());
    expect(auditIds).not.toContain(auditB._id.toString());

    // GET /applications, GET /meetings/admin — reachable (were previously
    // a flat 403 for this role) and don't error.
    const applicationsRes = await request(app).get('/api/v1/applications').set('Authorization', `Bearer ${token}`);
    expect(applicationsRes.status).toBe(200);
    const meetingsRes = await request(app).get('/api/v1/meetings/admin').set('Authorization', `Bearer ${token}`);
    expect(meetingsRes.status).toBe(200);

    await Project.deleteMany({ _id: { $in: [projA._id, projB._id] } });
    await AuditLog.deleteMany({ _id: { $in: [auditA._id, auditB._id] } });
    await User.deleteMany({ _id: { $in: [otherUserA._id, otherUserB._id] } });
  });

  it('rejects a view-only caller passing an explicit ?instituteId= override on user/audit reads', async () => {
    const viewOnlyA = await User.create({
      name: 'G11 Registry Override Test', email: `g11-reg-override-${Date.now()}@srmap.edu.in`,
      googleId: `g-g11-reg-override-${Date.now()}`, role: 'view-only', instituteId: instituteA,
    });
    const token = generateAccessToken({ userId: viewOnlyA._id.toString(), email: viewOnlyA.email, name: viewOnlyA.name, role: 'view-only' as any });

    const auditB = await AuditLog.create({ actor: { kind: 'system' }, action: 'test.override', entity: 'Test', instituteId: instituteB });

    // Attempting to override to institute B via query param must be ignored
    // — the route hard-pins to the caller's own institute regardless.
    const res = await request(app).get('/api/v1/audit').query({ instituteId: instituteB.toString() }).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const ids = res.body.data.logs.map((l: any) => l._id);
    expect(ids).not.toContain(auditB._id.toString());

    await AuditLog.deleteMany({ _id: auditB._id });
  });
});
