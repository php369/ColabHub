/**
 * G5 route-level coverage (docs/plan/GENERALIZATION_PLAN.md):
 *  - Uploading a faculty/view-only roster for institute A with A's own
 *    domain succeeds and provisions the user under instituteA.
 *  - The same domain uploaded under instituteB's instituteId is rejected —
 *    proves the explicit selection is now authoritative, not a per-row
 *    domain-match guess (the pre-G5 behavior, which could silently route a
 *    row to whichever institute happened to own that domain).
 *  - A crafted student upload pairing a real termId with a mismatched
 *    instituteId is rejected server-side.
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

describe('G5 — Eligibility Upload institute scoping', () => {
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
    domainA = `g5a-${Date.now()}.example`;
    domainB = `g5b-${Date.now()}.example`;
    const [a, b] = await Institute.create([
      { name: 'G5 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'G5 Test University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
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
      name: 'G5 Test Admin', email: `g5-admin-${Date.now()}@srmap.edu.in`,
      googleId: `g-g5-admin-${Date.now()}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  it('provisions a faculty roster under the explicitly selected institute', async () => {
    const token = await adminToken();
    const email = `g5-faculty-${Date.now()}@${domainA}`;

    const res = await request(app).post('/api/v1/eligibility/faculty/upload')
      .set('Authorization', `Bearer ${token}`)
      .send({ csvData: `email\n${email}`, instituteId: instituteA.toString() });

    expect(res.status).toBe(200);
    expect(res.body.data.success).toBe(1);

    const user = await User.findOne({ email });
    expect(user).not.toBeNull();
    expect(user!.instituteId?.toString()).toBe(instituteA.toString());
  });

  it('rejects a roster row whose domain does not match the selected institute (not silently routed elsewhere)', async () => {
    const token = await adminToken();
    const email = `g5-faculty-${Date.now()}@${domainA}`;

    // domainA's email uploaded under instituteB — should fail, not get
    // silently created under instituteA (the pre-G5 domain-guess behavior).
    const res = await request(app).post('/api/v1/eligibility/faculty/upload')
      .set('Authorization', `Bearer ${token}`)
      .send({ csvData: `email\n${email}`, instituteId: instituteB.toString() });

    expect(res.status).toBe(200);
    expect(res.body.data.success).toBe(0);
    expect(res.body.data.failed).toBe(1);

    const user = await User.findOne({ email });
    expect(user).toBeNull();
  });

  it('rejects a student upload whose instituteId does not match the term', async () => {
    const token = await adminToken();
    const term = await Term.create({
      instituteId: instituteA, academicYear: '2026-27', name: 'G5 Term', sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), status: 'draft',
    });

    const res = await request(app).post('/api/v1/eligibility/upload')
      .set('Authorization', `Bearer ${token}`)
      .send({
        csvData: `email\ng5-student@${domainA}`,
        termId: term._id.toString(),
        trackId: new mongoose.Types.ObjectId().toString(),
        instituteId: instituteB.toString(),
      });

    expect(res.status).toBe(400);
  });
});
