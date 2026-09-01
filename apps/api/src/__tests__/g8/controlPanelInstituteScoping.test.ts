/**
 * G8 route-level coverage (docs/plan/GENERALIZATION_PLAN.md):
 *  - GET /users: a coordinator (isCoordinator flag, not a real 'coordinator'
 *    role — the pre-existing dead-code check this phase fixed) sees only
 *    their own institute's users; admin sees both.
 *  - GET /control/windows: a coordinator never sees another institute's
 *    windows, even with no filters at all.
 *  - GET /panels/tracks/:trackId: 404s for a coordinator whose institute
 *    doesn't own the track, even though the track really exists (proves the
 *    "even via direct API manipulation of route params" verification
 *    criterion, not just the UI path).
 *  - GET /application-phase/extension-requests: a coordinator never sees
 *    another institute's group-size extension requests.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { Term } from '../../models/Term';
import { TermTrack } from '../../models/TermTrack';
import { Window } from '../../models/Window';
import { ProjectType } from '../../models/ProjectType';
import { GroupSizeExtensionRequest } from '../../models/GroupSizeExtensionRequest';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack } from '../../services/termPlanService';

const MINIMAL_DOM = {
  components: [{ key: 'c1', name: 'C1', kind: 'internal' as const, conductedMarks: 100, convertedWeight: 100, order: 1 }],
  gradingMode: 'internal-only' as const,
};

describe('G8 — Control Panel institute scoping', () => {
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
    domainA = `g8a-${Date.now()}.example`;
    domainB = `g8b-${Date.now()}.example`;
    const [a, b] = await Institute.create([
      { name: 'G8 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'G8 Test University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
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
      name: 'G8 Test Admin', email: `g8-admin-${Date.now()}@srmap.edu.in`,
      googleId: `g-g8-admin-${Date.now()}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  async function coordinatorToken(instituteId: mongoose.Types.ObjectId, domain: string): Promise<any> {
    const user = await User.create({
      name: 'G8 Test Coordinator', email: `g8-coord-${Date.now()}@${domain}`,
      googleId: `g-g8-coord-${Date.now()}`, role: 'faculty', isCoordinator: true, instituteId,
    });
    const token = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: 'faculty' as any });
    return { user, token };
  }

  async function makeTrackFor(instituteId: mongoose.Types.ObjectId): Promise<any> {
    const projectType = await ProjectType.create({ instituteId, code: `G8-${Date.now()}`, label: 'G8 Type' });
    const term = await createTerm({
      academicYear: '2026-27', name: `G8 Term ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'),
      instituteId: instituteId.toString(),
    });
    const track = await addTrack(term._id.toString(), { projectTypeId: projectType._id.toString(), dom: MINIMAL_DOM as any });
    return { term, track };
  }

  it('GET /users: coordinator sees only their own institute; admin sees both', async () => {
    const { user: coordA, token: coordAToken } = await coordinatorToken(instituteA, domainA);
    const { user: coordB } = await coordinatorToken(instituteB, domainB);

    const res = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${coordAToken}`);
    expect(res.status).toBe(200);
    const emails = res.body.data.users.map((u: any) => u.email);
    expect(emails).toContain(coordA.email);
    expect(emails).not.toContain(coordB.email);

    const adminRes = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${await adminToken()}`);
    const adminEmails = adminRes.body.data.users.map((u: any) => u.email);
    expect(adminEmails).toContain(coordA.email);
    expect(adminEmails).toContain(coordB.email);
  });

  it('GET /control/windows: a coordinator never sees another institute\'s windows', async () => {
    const { token: coordAToken } = await coordinatorToken(instituteA, domainA);
    const { track: trackA } = await makeTrackFor(instituteA);
    const { track: trackB } = await makeTrackFor(instituteB);

    const windowA = await Window.create({
      windowType: 'proposal', termId: trackA.termId, trackId: trackA._id,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-08-10'), createdBy: new mongoose.Types.ObjectId(),
    });
    const windowB = await Window.create({
      windowType: 'proposal', termId: trackB.termId, trackId: trackB._id,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-08-10'), createdBy: new mongoose.Types.ObjectId(),
    });

    const res = await request(app).get('/api/v1/control/windows').set('Authorization', `Bearer ${coordAToken}`);
    expect(res.status).toBe(200);
    const ids = res.body.data.map((w: any) => w._id);
    expect(ids).toContain(windowA._id.toString());
    expect(ids).not.toContain(windowB._id.toString());

    await Window.deleteMany({ _id: { $in: [windowA._id, windowB._id] } });
  });

  it('GET /panels/tracks/:trackId 404s for a coordinator whose institute does not own the track', async () => {
    const { token: coordAToken } = await coordinatorToken(instituteA, domainA);
    const { track: trackB } = await makeTrackFor(instituteB);

    const res = await request(app)
      .get(`/api/v1/panels/tracks/${trackB._id}`)
      .set('Authorization', `Bearer ${coordAToken}`);

    expect(res.status).toBe(404);
  });

  it('GET /application-phase/extension-requests: a coordinator never sees another institute\'s requests', async () => {
    const { token: coordAToken, user: coordA } = await coordinatorToken(instituteA, domainA);
    const { term: termA, track: trackA } = await makeTrackFor(instituteA);
    const { term: termB, track: trackB } = await makeTrackFor(instituteB);

    const reqA = await GroupSizeExtensionRequest.create({
      termId: termA._id, trackId: trackA._id, groupId: new mongoose.Types.ObjectId(),
      projectId: new mongoose.Types.ObjectId(), facultyId: coordA._id,
      currentMaxSize: 4, requestedMaxSize: 5, reason: 'Need one more member for scope',
    });
    const reqB = await GroupSizeExtensionRequest.create({
      termId: termB._id, trackId: trackB._id, groupId: new mongoose.Types.ObjectId(),
      projectId: new mongoose.Types.ObjectId(), facultyId: new mongoose.Types.ObjectId(),
      currentMaxSize: 4, requestedMaxSize: 5, reason: 'Need one more member for scope',
    });

    const res = await request(app)
      .get('/api/v1/application-phase/extension-requests')
      .set('Authorization', `Bearer ${coordAToken}`);

    expect(res.status).toBe(200);
    const ids = res.body.data.map((r: any) => r._id);
    expect(ids).toContain(reqA._id.toString());
    expect(ids).not.toContain(reqB._id.toString());

    await GroupSizeExtensionRequest.deleteMany({ _id: { $in: [reqA._id, reqB._id] } });
  });
});
