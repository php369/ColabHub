/**
 * G7 route-level coverage (docs/plan/GENERALIZATION_PLAN.md):
 *  - New feedback is stamped with the submitter's instituteId.
 *  - A coordinator is auto-scoped to their own institute's feedback — this
 *    was a real cross-tenant leak before this phase (GET /feedback ran
 *    Feedback.find() with no scoping at all for any role that passed the
 *    admin/coordinator gate).
 *  - Admin still sees every institute's feedback (client-side filter, no
 *    server-side narrowing) — filtering by institute is the frontend's job.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { Feedback } from '../../models/Feedback';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

describe('G7 — Feedback institute scoping', () => {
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
    domainA = `g7a-${Date.now()}.example`;
    domainB = `g7b-${Date.now()}.example`;
    const [a, b] = await Institute.create([
      { name: 'G7 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'G7 Test University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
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
    await Feedback.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await SystemConfig.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);
  });

  async function facultyCoordinatorToken(instituteId: mongoose.Types.ObjectId, domain: string): Promise<string> {
    const user = await User.create({
      name: 'G7 Coordinator', email: `g7-coord-${Date.now()}@${domain}`,
      googleId: `g-g7-coord-${Date.now()}`, role: 'faculty', isCoordinator: true, instituteId,
    });
    return generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: 'coordinator' as any });
  }

  async function adminToken(): Promise<string> {
    const admin = await User.create({
      name: 'G7 Test Admin', email: `g7-admin-${Date.now()}@srmap.edu.in`,
      googleId: `g-g7-admin-${Date.now()}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  it('stamps new feedback with the submitter institute', async () => {
    const token = await facultyCoordinatorToken(instituteA, domainA);

    const res = await request(app).post('/api/v1/feedback')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'G7 test', description: 'Testing institute stamping', type: 'General Feedback',
        context: { url: 'https://x', browser: 'chrome', os: 'win', viewport: '1920x1080' },
      });

    expect(res.status).toBe(201);
    const doc = await Feedback.findOne({ feedbackId: res.body.data.feedbackId });
    expect(doc!.instituteId?.toString()).toBe(instituteA.toString());
  });

  it('auto-scopes a coordinator to their own institute — never sees another institute\'s feedback', async () => {
    await Feedback.create({
      feedbackId: `FB-TESTA-${Date.now()}`, title: 'A only', description: 'x', type: 'Bug Report',
      context: { url: 'x', browser: 'x', os: 'x', viewport: 'x' }, instituteId: instituteA,
    });
    await Feedback.create({
      feedbackId: `FB-TESTB-${Date.now()}`, title: 'B only', description: 'x', type: 'Bug Report',
      context: { url: 'x', browser: 'x', os: 'x', viewport: 'x' }, instituteId: instituteB,
    });

    const token = await facultyCoordinatorToken(instituteA, domainA);
    const res = await request(app).get('/api/v1/feedback').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const titles = res.body.data.map((f: any) => f.title);
    expect(titles).toContain('A only');
    expect(titles).not.toContain('B only');
  });

  it('admin sees feedback across every institute', async () => {
    await Feedback.create({
      feedbackId: `FB-TESTA2-${Date.now()}`, title: 'A2', description: 'x', type: 'Bug Report',
      context: { url: 'x', browser: 'x', os: 'x', viewport: 'x' }, instituteId: instituteA,
    });
    await Feedback.create({
      feedbackId: `FB-TESTB2-${Date.now()}`, title: 'B2', description: 'x', type: 'Bug Report',
      context: { url: 'x', browser: 'x', os: 'x', viewport: 'x' }, instituteId: instituteB,
    });

    const token = await adminToken();
    const res = await request(app).get('/api/v1/feedback').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const titles = res.body.data.map((f: any) => f.title);
    expect(titles).toContain('A2');
    expect(titles).toContain('B2');
  });
});
