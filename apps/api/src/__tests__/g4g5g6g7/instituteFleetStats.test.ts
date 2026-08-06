/**
 * G6 route-level coverage (docs/plan/GENERALIZATION_PLAN.md):
 *  - With 2+ seeded institutes, GET /institutes/admin/fleet-stats returns
 *    distinguishable per-institute figures, not a single merged number.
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

describe('G6 — Institute fleet stats', () => {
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
  let domainB: string;

  beforeEach(async () => {
    domainA = `g6a-${Date.now()}.example`;
    domainB = `g6b-${Date.now()}.example`;
    const [a, b] = await Institute.create([
      { name: 'G6 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'G6 Test University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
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
      name: 'G6 Test Admin', email: `g6-admin-${Date.now()}@srmap.edu.in`,
      googleId: `g-g6-admin-${Date.now()}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  it('reports distinguishable per-institute figures', async () => {
    const token = await adminToken();

    await User.create([
      { name: 'A1', email: `g6-a1-${Date.now()}@${domainA}`, googleId: `g-a1-${Date.now()}`, role: 'student', instituteId: instituteA },
      { name: 'A2', email: `g6-a2-${Date.now()}@${domainA}`, googleId: `g-a2-${Date.now()}`, role: 'student', instituteId: instituteA },
    ]);
    await User.create([
      { name: 'B1', email: `g6-b1-${Date.now()}@${domainB}`, googleId: `g-b1-${Date.now()}`, role: 'student', instituteId: instituteB },
    ]);
    await Term.create({
      instituteId: instituteA, academicYear: '2026-27', name: 'G6 Active Term', sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), status: 'active',
    });

    const res = await request(app).get('/api/v1/institutes/admin/fleet-stats').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const stats: any[] = res.body.data.stats;
    const statA = stats.find((s) => s.instituteId === instituteA.toString());
    const statB = stats.find((s) => s.instituteId === instituteB.toString());

    expect(statA.userCount).toBe(2);
    expect(statA.activeTermCount).toBe(1);
    expect(statB.userCount).toBe(1);
    expect(statB.activeTermCount).toBe(0);
  });
});
