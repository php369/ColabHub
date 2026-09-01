/**
 * ProjectType is institute-scoped (models/ProjectType.ts) — each institute-admin
 * owns their institute's list, `code` unique per institute, not globally. This
 * covers the reported bug (institute-admin hitting "Insufficient permissions" on
 * Create Project Type) and the cross-tenant guards that come with the change.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { Term } from '../../models/Term';
import { TermTrack } from '../../models/TermTrack';
import { ProjectType } from '../../models/ProjectType';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

describe('ProjectType — per-institute ownership', () => {
  const app = createApp();
  let instituteA: mongoose.Types.ObjectId;
  let instituteB: mongoose.Types.ObjectId;
  let domainA: string;
  let domainB: string;
  let uid = 0;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    domainA = `pt-a-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
    domainB = `pt-b-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
    const [a, b] = await Institute.create([
      { name: 'PT University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'PT University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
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
    const termIds = await Term.find({ instituteId: { $in: [instituteA, instituteB] } }).distinct('_id');
    await TermTrack.deleteMany({ termId: { $in: termIds } });
    await Term.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await ProjectType.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await User.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await SystemConfig.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);
  });

  async function realUserToken(role: 'institute-admin', instituteId: mongoose.Types.ObjectId, domain: string) {
    uid += 1;
    const name = `PT ${role}`;
    const email = `pt-${role}-${uid}@${domain}`;
    const user = await User.create({ name, email, googleId: `g-pt-${role}-${uid}`, role, instituteId });
    return generateAccessToken({ userId: user._id.toString(), email, name, role: role as any });
  }

  async function adminToken() {
    uid += 1;
    const name = 'PT Global Admin';
    const email = `pt-admin-${uid}@srmap.edu.in`;
    const admin = await User.create({ name, email, googleId: `g-pt-admin-${uid}`, role: 'admin' });
    return generateAccessToken({ userId: admin._id.toString(), email, name, role: 'admin' as any });
  }

  it('lets an institute-admin create a project type (the reported 403 is gone)', async () => {
    const token = await realUserToken('institute-admin', instituteA, domainA);

    const res = await request(app)
      .post('/api/v1/terms/project-types')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'capstone', label: 'Capstone Project', order: 3 });

    expect(res.status).toBe(201);
    expect(res.body.data.code).toBe('CAPSTONE');
    expect(res.body.data.instituteId).toBe(instituteA.toString());
  });

  it('scopes the created type to the caller\'s institute even if the body names another tenant', async () => {
    const token = await realUserToken('institute-admin', instituteA, domainA);

    const res = await request(app)
      .post('/api/v1/terms/project-types')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'IDP', label: 'IDP', instituteId: instituteB.toString() });

    expect(res.status).toBe(201);
    expect(res.body.data.instituteId).toBe(instituteA.toString());
  });

  it('allows two institutes to define the same code independently', async () => {
    const tokenA = await realUserToken('institute-admin', instituteA, domainA);
    const tokenB = await realUserToken('institute-admin', instituteB, domainB);

    const resA = await request(app).post('/api/v1/terms/project-types')
      .set('Authorization', `Bearer ${tokenA}`).send({ code: 'CAPSTONE', label: 'Capstone A' });
    const resB = await request(app).post('/api/v1/terms/project-types')
      .set('Authorization', `Bearer ${tokenB}`).send({ code: 'CAPSTONE', label: 'Capstone B' });

    expect(resA.status).toBe(201);
    expect(resB.status).toBe(201);
    expect(resA.body.data._id).not.toBe(resB.body.data._id);
  });

  it('409s a duplicate code within the same institute', async () => {
    const token = await realUserToken('institute-admin', instituteA, domainA);
    await request(app).post('/api/v1/terms/project-types')
      .set('Authorization', `Bearer ${token}`).send({ code: 'IDP', label: 'IDP' });

    const dup = await request(app).post('/api/v1/terms/project-types')
      .set('Authorization', `Bearer ${token}`).send({ code: 'idp', label: 'IDP again' });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('PROJECT_TYPE_EXISTS');
  });

  it('GET only returns the caller institute\'s types', async () => {
    await ProjectType.create({ instituteId: instituteA, code: 'AONLY', label: 'A only' });
    await ProjectType.create({ instituteId: instituteB, code: 'BONLY', label: 'B only' });
    const token = await realUserToken('institute-admin', instituteA, domainA);

    const res = await request(app).get('/api/v1/terms/project-types').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const codes = res.body.data.map((t: any) => t.code);
    expect(codes).toContain('AONLY');
    expect(codes).not.toContain('BONLY');
  });

  it('404s an institute-admin patching another institute\'s type', async () => {
    const typeB = await ProjectType.create({ instituteId: instituteB, code: 'BTYPE', label: 'B type' });
    const token = await realUserToken('institute-admin', instituteA, domainA);

    const res = await request(app)
      .patch(`/api/v1/terms/project-types/${typeB._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'hijacked' });

    expect(res.status).toBe(404);
    const reloaded = await ProjectType.findById(typeB._id);
    expect(reloaded!.label).toBe('B type');
  });

  it('refuses to attach another institute\'s project type to a term', async () => {
    const typeB = await ProjectType.create({ instituteId: instituteB, code: 'BTYPE', label: 'B type' });
    const token = await realUserToken('institute-admin', instituteA, domainA);

    const termRes = await request(app).post('/api/v1/terms').set('Authorization', `Bearer ${token}`).send({
      academicYear: '2026-27', name: 'PT Term', sequence: 1,
      startDate: '2026-08-01', endDate: '2026-12-31',
    });
    expect(termRes.status).toBe(201);

    const trackRes = await request(app)
      .post(`/api/v1/terms/${termRes.body.data._id}/tracks`)
      .set('Authorization', `Bearer ${token}`)
      .send({ projectTypeId: typeB._id.toString() });

    expect(trackRes.status).toBe(400);
    expect(trackRes.body.error.code).toBe('PROJECT_TYPE_INVALID');
  });

  it('lets a global admin target a specific tenant by body / query instituteId', async () => {
    const token = await adminToken();

    const created = await request(app).post('/api/v1/terms/project-types')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'ADMINMADE', label: 'Admin made', instituteId: instituteB.toString() });
    expect(created.status).toBe(201);
    expect(created.body.data.instituteId).toBe(instituteB.toString());

    const listB = await request(app).get('/api/v1/terms/project-types')
      .query({ instituteId: instituteB.toString() })
      .set('Authorization', `Bearer ${token}`);
    expect(listB.body.data.map((t: any) => t.code)).toContain('ADMINMADE');

    const listA = await request(app).get('/api/v1/terms/project-types')
      .query({ instituteId: instituteA.toString() })
      .set('Authorization', `Bearer ${token}`);
    expect(listA.body.data.map((t: any) => t.code)).not.toContain('ADMINMADE');
  });

  it('400s a global admin creating a type with no instituteId while multiple institutes exist', async () => {
    const token = await adminToken();

    const res = await request(app).post('/api/v1/terms/project-types')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'NOWHERE', label: 'Nowhere' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INSTITUTE_REQUIRED');
  });
});
