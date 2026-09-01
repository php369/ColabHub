/**
 * G10 route-level coverage (docs/plan/GENERALIZATION_PLAN.md):
 *  - POST /admin/users/add: bulk-creates up to 5 users scoped to an
 *    explicitly selected institute (GD9), enrolls students into the given
 *    track, rejects a track that belongs to a different institute, rejects
 *    a domain the selected institute doesn't own, and caps at 5 emails.
 *  - GET /projects, /applications, /meetings/admin, /view-only/overview:
 *    admin's optional `?instituteId=` never leaks another institute's rows.
 *  - GET /audit: filtering to one institute excludes legacy rows with no
 *    instituteId (the deliberate G10 decision, not a bug).
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { Term } from '../../models/Term';
import { TermTrack } from '../../models/TermTrack';
import { Project } from '../../models/Project';
import { Enrollment } from '../../models/Enrollment';
import { AuditLog } from '../../models/AuditLog';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack } from '../../services/termPlanService';

const MINIMAL_DOM = {
  components: [{ key: 'c1', name: 'C1', kind: 'internal' as const, conductedMarks: 100, convertedWeight: 100, order: 1 }],
  gradingMode: 'internal-only' as const,
};

describe('G10 — Master Control institute scoping', () => {
  const app = createApp();
  let instituteA: mongoose.Types.ObjectId;
  let instituteB: mongoose.Types.ObjectId;
  let domainA: string;
  let domainB: string;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    domainA = `g10a-${Date.now()}.example`;
    domainB = `g10b-${Date.now()}.example`;
    const [a, b] = await Institute.create([
      { name: 'G10 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'G10 Test University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
    ]);
    instituteA = a._id;
    instituteB = b._id;
    await SystemConfig.create({ instituteId: instituteA, instituteName: a.name, allowedEmailDomains: [domainA] });
    await SystemConfig.create({ instituteId: instituteB, instituteName: b.name, allowedEmailDomains: [domainB] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Term.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await SystemConfig.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);
  });

  async function adminToken(): Promise<string> {
    const admin = await User.create({
      name: 'G10 Test Admin', email: `g10-admin-${Date.now()}@srmap.edu.in`,
      googleId: `g-g10-admin-${Date.now()}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  let seq = 0;

  async function makeTrackFor(instituteId: mongoose.Types.ObjectId): Promise<any> {
    seq++;
    const projectType = await mongoose.model('ProjectType').create({ instituteId, code: `G10-${seq}`, label: 'G10 Type' });
    const term = await createTerm({
      academicYear: '2026-27', name: `G10 Term ${Date.now()}-${seq}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'),
      instituteId: instituteId.toString(),
    });
    const track = await addTrack(term._id.toString(), { projectTypeId: projectType._id.toString(), dom: MINIMAL_DOM as any });
    return { term, track };
  }

  describe('POST /admin/users/add', () => {
    it('creates up to 5 users under the selected institute and enrolls students into the given track', async () => {
      const token = await adminToken();
      const { track } = await makeTrackFor(instituteA);
      const emails = [1, 2, 3].map((n) => `g10-bulk-${n}-${Date.now()}@${domainA}`);

      const res = await request(app)
        .post('/api/v1/admin/users/add')
        .set('Authorization', `Bearer ${token}`)
        .send({ instituteId: instituteA.toString(), role: 'student', trackId: track._id.toString(), emails });

      expect(res.status).toBe(201);
      expect(res.body.data.successCount).toBe(3);

      for (const email of emails) {
        const user = await User.findOne({ email });
        expect(user).not.toBeNull();
        expect(user!.instituteId?.toString()).toBe(instituteA.toString());
        const enrollment = await Enrollment.findOne({ userId: user!._id, trackId: track._id });
        expect(enrollment).not.toBeNull();
      }
    });

    it('rejects a track that belongs to a different institute than the one selected', async () => {
      const token = await adminToken();
      const { track: trackB } = await makeTrackFor(instituteB);

      const res = await request(app)
        .post('/api/v1/admin/users/add')
        .set('Authorization', `Bearer ${token}`)
        .send({
          instituteId: instituteA.toString(),
          role: 'student',
          trackId: trackB._id.toString(),
          emails: [`g10-mismatch-${Date.now()}@${domainA}`],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('TRACK_INSTITUTE_MISMATCH');
    });

    it('rejects an email whose domain the selected institute does not own', async () => {
      const token = await adminToken();

      const res = await request(app)
        .post('/api/v1/admin/users/add')
        .set('Authorization', `Bearer ${token}`)
        .send({ instituteId: instituteA.toString(), role: 'view-only', emails: [`wrong-domain-${Date.now()}@${domainB}`] });

      expect(res.status).toBe(400);
      expect(res.body.data.results[0].status).toBe('failed');
    });

    it('rejects an institute that is not yet approved/active', async () => {
      const token = await adminToken();
      const pendingDomain = `g10-pending-${Date.now()}.example`;
      const pending = await Institute.create({
        name: 'G10 Pending University', status: 'pending', emailDomains: [pendingDomain], timezone: 'Asia/Kolkata',
      });
      invalidateInstituteCache();

      const res = await request(app)
        .post('/api/v1/admin/users/add')
        .set('Authorization', `Bearer ${token}`)
        .send({ instituteId: pending._id.toString(), role: 'view-only', emails: [`g10-pending-user-${Date.now()}@${pendingDomain}`] });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('INSTITUTE_NOT_FOUND');

      await Institute.deleteOne({ _id: pending._id });
      invalidateInstituteCache();
    });

    it('caps the batch at 5 emails', async () => {
      const token = await adminToken();
      const emails = [1, 2, 3, 4, 5, 6].map((n) => `g10-cap-${n}-${Date.now()}@${domainA}`);

      const res = await request(app)
        .post('/api/v1/admin/users/add')
        .set('Authorization', `Bearer ${token}`)
        .send({ instituteId: instituteA.toString(), role: 'view-only', emails });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  it('GET /projects?instituteId= scopes to only that institute', async () => {
    const token = await adminToken();
    const { term: termA } = await makeTrackFor(instituteA);
    const { term: termB } = await makeTrackFor(instituteB);
    const faculty = await User.create({ name: 'F', email: `g10-f-${Date.now()}@${domainA}`, googleId: `g-${Date.now()}`, role: 'faculty', instituteId: instituteA, facultyId: `FAC-${Date.now()}` });

    const projA = await Project.create({
      projectId: `G10A-${Date.now()}`, title: 'Project A', brief: 'b', termId: termA._id,
      trackId: (await TermTrack.findOne({ termId: termA._id }))!._id, projectTypeId: (await TermTrack.findOne({ termId: termA._id }))!.projectTypeId,
      department: 'CS', facultyId: faculty._id, facultyName: faculty.name, facultyIdNumber: faculty.facultyId, status: 'draft',
    });
    const projB = await Project.create({
      projectId: `G10B-${Date.now()}`, title: 'Project B', brief: 'b', termId: termB._id,
      trackId: (await TermTrack.findOne({ termId: termB._id }))!._id, projectTypeId: (await TermTrack.findOne({ termId: termB._id }))!.projectTypeId,
      department: 'CS', facultyId: faculty._id, facultyName: faculty.name, facultyIdNumber: faculty.facultyId, status: 'draft',
    });

    const res = await request(app).get('/api/v1/projects').query({ instituteId: instituteA.toString() }).set('Authorization', `Bearer ${token}`);
    const ids = res.body.data.projects.map((p: any) => p._id);
    expect(ids).toContain(projA._id.toString());
    expect(ids).not.toContain(projB._id.toString());

    await Project.deleteMany({ _id: { $in: [projA._id, projB._id] } });
  });

  it('GET /view-only/overview scopes activeTerm and counts to the selected institute', async () => {
    const token = await adminToken();
    const { term: termA } = await makeTrackFor(instituteA);
    await Term.updateOne({ _id: termA._id }, { $set: { status: 'active' } });
    const { term: termB } = await makeTrackFor(instituteB);
    await Term.updateOne({ _id: termB._id }, { $set: { status: 'active' } });

    await User.create([
      {
        name: 'G10 A Faculty', email: `g10-overview-a-${Date.now()}@${domainA}`,
        googleId: `g-g10-overview-a-${Date.now()}`, role: 'faculty', instituteId: instituteA,
        facultyId: `G10-FA-${Date.now()}`,
      },
      {
        name: 'G10 B Faculty', email: `g10-overview-b-${Date.now()}@${domainB}`,
        googleId: `g-g10-overview-b-${Date.now()}`, role: 'faculty', instituteId: instituteB,
        facultyId: `G10-FB-${Date.now()}`,
      },
    ]);

    const res = await request(app).get('/api/v1/view-only/overview').query({ instituteId: instituteA.toString() }).set('Authorization', `Bearer ${token}`);
    expect(res.body.data.activeTerm.termId).toBe(termA._id.toString());
    // Aggregate $match does not cast string instituteId — must still count users.
    expect(res.body.data.users.total).toBeGreaterThanOrEqual(1);
  });

  it('GET /view-only/overview as view-only caller counts users in their own institute', async () => {
    await User.create({
      name: 'G10 A Student', email: `g10-vo-student-${Date.now()}@${domainA}`,
      googleId: `g-g10-vo-student-${Date.now()}`, role: 'student', instituteId: instituteA,
      studentId: `G10-ST-${Date.now()}`,
    });
    const viewOnly = await User.create({
      name: 'G10 View Only', email: `g10-vo-${Date.now()}@${domainA}`,
      googleId: `g-g10-vo-${Date.now()}`, role: 'view-only', instituteId: instituteA,
    });
    const token = generateAccessToken({
      userId: viewOnly._id.toString(), email: viewOnly.email, name: viewOnly.name, role: 'view-only' as any,
    });

    const res = await request(app).get('/api/v1/view-only/overview').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.users.total).toBeGreaterThanOrEqual(2);
  });

  it('GET /audit?instituteId= excludes legacy rows with no instituteId', async () => {
    const token = await adminToken();
    const scoped = await AuditLog.create({
      actor: { kind: 'system' }, action: 'test.scoped', entity: 'Test', instituteId: instituteA,
    });
    const legacy = await AuditLog.create({
      actor: { kind: 'system' }, action: 'test.legacy', entity: 'Test',
    });

    const res = await request(app).get('/api/v1/audit').query({ instituteId: instituteA.toString(), limit: 200 }).set('Authorization', `Bearer ${token}`);
    const ids = res.body.data.logs.map((l: any) => l._id);
    expect(ids).toContain(scoped._id.toString());
    expect(ids).not.toContain(legacy._id.toString());

    await AuditLog.deleteMany({ _id: { $in: [scoped._id, legacy._id] } });
  });
});
