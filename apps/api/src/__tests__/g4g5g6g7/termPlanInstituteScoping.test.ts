/**
 * G4 route-level coverage (docs/plan/GENERALIZATION_PLAN.md):
 *  - Two institutes can each have a term named identically without collision
 *    (proves G1's compound index end-to-end through the real route, not just
 *    a direct model call).
 *  - GET /terms?instituteId=A never returns institute B's terms.
 *  - GET /terms/:id 404s for a non-admin whose own institute doesn't own the
 *    term (a gap found while implementing G4 — the route had no ownership
 *    check at all before this phase).
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { Term } from '../../models/Term';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

describe('G4 — Term Plan institute scoping', () => {
  const app = createApp();
  let instituteA: mongoose.Types.ObjectId;
  let instituteB: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  let domainA: string;

  beforeEach(async () => {
    domainA = `g4-member-a-${Date.now()}.example`;
    const [a, b] = await Institute.create([
      { name: 'G4 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'G4 Test University B', status: 'active', emailDomains: [`g4b-${Date.now()}.example`], timezone: 'Asia/Kolkata' },
    ]);
    instituteA = a._id;
    instituteB = b._id;
    await SystemConfig.create({ instituteId: instituteA, instituteName: a.name, allowedEmailDomains: [domainA] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
  });

  afterEach(async () => {
    await Term.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await SystemConfig.deleteOne({ instituteId: instituteA });
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
  });

  async function adminToken(): Promise<string> {
    const admin = await User.create({
      name: 'G4 Test Admin', email: `g4-admin-${Date.now()}@srmap.edu.in`,
      googleId: `g-g4-admin-${Date.now()}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  async function memberToken(role: 'student' | 'faculty', instituteId: mongoose.Types.ObjectId, domain: string): Promise<string> {
    const user = await User.create({
      name: `G4 Test ${role}`, email: `g4-${role}-${Date.now()}@${domain}`,
      googleId: `g-g4-${role}-${Date.now()}`, role, instituteId,
    });
    return generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: role as any });
  }

  it('lets two institutes share an identical term name without collision', async () => {
    const token = await adminToken();
    const payload = {
      academicYear: '2026-27', name: 'Odd Semester', sequence: 1,
      startDate: '2026-08-01', endDate: '2026-12-31',
    };

    const resA = await request(app).post('/api/v1/terms').set('Authorization', `Bearer ${token}`)
      .send({ ...payload, instituteId: instituteA.toString() });
    const resB = await request(app).post('/api/v1/terms').set('Authorization', `Bearer ${token}`)
      .send({ ...payload, instituteId: instituteB.toString() });

    expect(resA.status).toBe(201);
    expect(resB.status).toBe(201);
    expect(resA.body.data.instituteId).toBe(instituteA.toString());
    expect(resB.body.data.instituteId).toBe(instituteB.toString());
  });

  it('scopes GET /terms?instituteId= to only that institute', async () => {
    const token = await adminToken();
    await Term.create({
      instituteId: instituteA, academicYear: '2026-27', name: 'Term A', sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), status: 'draft',
    });
    await Term.create({
      instituteId: instituteB, academicYear: '2026-27', name: 'Term B', sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), status: 'draft',
    });

    const res = await request(app).get('/api/v1/terms').query({ instituteId: instituteA.toString() })
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const names = res.body.data.map((t: any) => t.name);
    expect(names).toContain('Term A');
    expect(names).not.toContain('Term B');
  });

  it('404s GET /terms/:id for a non-admin whose institute does not own the term', async () => {
    const term = await Term.create({
      instituteId: instituteB, academicYear: '2026-27', name: 'Term Only B', sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), status: 'draft',
    });
    const token = await memberToken('student', instituteA, domainA);

    const res = await request(app).get(`/api/v1/terms/${term._id}`).set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});
