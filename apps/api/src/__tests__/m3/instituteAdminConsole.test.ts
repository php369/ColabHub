/**
 * M3 — institute-admin dashboard, nav, and scoped user-management UI
 * (docs/plan/MONETIZATION_PLAN.md). Covers:
 *  - Cross-institute isolation on every route this phase newly opened to
 *    institute-admin (users, projects — a real pre-existing unscoped
 *    fallthrough this phase closed — applications, audit/export.csv; plus a
 *    light reachability smoke check on meetings/admin and
 *    view-only/overview, whose scoping ternary was already proven correct
 *    for admin/view-only by M1 and is unchanged here, only the allow-list
 *    widened).
 *  - PATCH /admin/users/:userId/role and DELETE /admin/users/:userId: tenant
 *    pin, institute-admin-role changes routed exclusively through the
 *    transfer flow (never a plain set/unset via this route), the global
 *    admin's existing behavior (including the non-blocking warning)
 *    untouched.
 *  - POST /admin/users/add: a body-supplied instituteId from an
 *    institute-admin caller is ignored, not trusted.
 *  - Billing: PATCH /billing/details validation parity with the M2
 *    onboarding form, and the recurringCycleAmounts recompute this phase
 *    owns per M4's deferral note. POST /billing/checkout widened to
 *    institute-admin, still blocked once a subscription is active.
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
import { Application } from '../../models/Application';
import { ProjectType } from '../../models/ProjectType';
import { AuditLog } from '../../models/AuditLog';
import { PaymentRecord } from '../../models/PaymentRecord';
import { PlatformBillingConfig } from '../../models/PlatformBillingConfig';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { addTrack } from '../../services/termPlanService';

jest.mock('../../services/paymentGateway/razorpayGateway', () => ({
  // Spread the real module (isRazorpayBillable, RAZORPAY_MIN_AMOUNT_PAISE,
  // UNLIMITED_PROMO_HOLD_SECONDS, ...) — checkoutService.ts imports those directly, not through
  // getRazorpayGateway(), so a wholesale-replaced mock silently loses them (m4/checkoutService.test.ts's
  // mock is the reference pattern this now matches).
  ...jest.requireActual('../../services/paymentGateway/razorpayGateway'),
  getRazorpayGateway: () => ({
    mode: 'razorpay',
    createPlan: jest.fn(async () => ({ id: `plan_mock_${Math.random().toString(36).slice(2)}` })),
    createSubscription: jest.fn(async (params: any) => ({
      id: `sub_mock_${Math.random().toString(36).slice(2)}`,
      status: 'created',
      shortUrl: null,
      chargeAt: params.startAt,
      startAt: params.startAt,
      paidCount: 0,
      remainingCount: params.totalCount,
    })),
    fetchSubscription: jest.fn(),
    cancelSubscription: jest.fn(),
    verifyWebhookSignature: jest.fn(),
  }),
}));

describe('M3 — institute-admin scoped console', () => {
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
    domainA = `m3a-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
    domainB = `m3b-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
    const [a, b] = await Institute.create([
      { name: 'M3 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'M3 Test University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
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
    await Application.deleteMany({ termId: { $in: termIds } });
    await Project.deleteMany({ termId: { $in: termIds } });
    await TermTrack.deleteMany({ termId: { $in: termIds } });
    await Term.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await User.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await ProjectType.deleteMany({ code: /^M3/ });
    await AuditLog.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await SystemConfig.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);
  });

  let uidCounter = 0;
  async function makeUser(
    role: 'student' | 'faculty' | 'institute-admin' | 'view-only',
    instituteId: mongoose.Types.ObjectId,
    domain: string
  ): Promise<{ user: InstanceType<typeof User>; token: string }> {
    uidCounter += 1;
    const email = `m3-${role}-${Date.now()}-${uidCounter}@${domain}`;
    const user = await User.create({
      name: `M3 ${role}`, email, googleId: `g-m3-${Date.now()}-${uidCounter}`, role, instituteId,
    });
    const token = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: role as any });
    return { user, token };
  }

  async function adminToken(): Promise<string> {
    const admin = await User.create({
      name: 'M3 Global Admin', email: `m3-admin-${Date.now()}-${uidCounter++}@srmap.edu.in`,
      googleId: `g-m3-admin-${Date.now()}-${uidCounter}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  /** One Term/Track/Project/Application, all denormalized to `instituteId`, for cross-institute list checks. */
  async function makeProjectFixture(instituteId: mongoose.Types.ObjectId, tag: string, domain: string) {
    uidCounter += 1;
    const projectType = await ProjectType.create({ instituteId, code: `M3${tag}${uidCounter}`.slice(0, 20), label: 'M3 Type' });
    const term = await Term.create({
      instituteId, academicYear: '2026-27', name: `M3 Term ${tag}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), status: 'active',
    });
    const track = await addTrack(term._id.toString(), { projectTypeId: projectType._id.toString() });
    const faculty = await User.create({
      name: `M3 Faculty ${tag}`, email: `m3-fac-${tag}-${Date.now()}-${++uidCounter}@${domain}`,
      googleId: `g-m3-fac-${Date.now()}-${uidCounter}`, role: 'faculty', instituteId, facultyId: `EMP-${tag}-${uidCounter}`,
    });
    const project = await Project.create({
      projectId: `M3-PRJ-${tag}-${++uidCounter}`, title: `M3 Project ${tag}`, brief: 'Brief', description: 'Full description',
      termId: term._id, trackId: track._id, projectTypeId: track.projectTypeId, department: 'CS',
      facultyId: faculty._id, facultyName: faculty.name, facultyIdNumber: faculty.facultyId, status: 'published',
    });
    const student = await User.create({
      name: `M3 Student ${tag}`, email: `m3-stu-${tag}-${Date.now()}-${++uidCounter}@${domain}`,
      googleId: `g-m3-stu-${Date.now()}-${uidCounter}`, role: 'student', instituteId, studentId: `STU-${tag}-${uidCounter}`,
    });
    const application = await Application.create({
      studentId: student._id, termId: term._id, trackId: track._id, projectId: project._id,
      department: 'CS', stream: 'CSE', semester: 5, status: 'pending',
    });
    return { term, track, project, application, faculty, student };
  }

  // ── Cross-institute isolation ───────────────────────────────────────────

  describe('cross-institute isolation', () => {
    it('scopes GET /users to the institute-admin\'s own institute, ignoring a foreign ?instituteId= override', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      await makeUser('faculty', instituteA, domainA);
      await makeUser('faculty', instituteB, domainB);

      const res = await request(app).get('/api/v1/users').query({ instituteId: instituteB.toString() }).set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      const ids = res.body.data.users.map((u: any) => u.instituteId?.toString?.() ?? u.instituteId);
      expect(ids.every((id: string) => id === instituteA.toString())).toBe(true);
      expect(res.body.data.users.length).toBe(2); // the institute-admin actor + 1 faculty
    });

    // GD8: a global-admin account carries no instituteId, so it can never
    // match GET /users's `{ instituteId: scopeInstituteId }` query for an
    // institute-admin caller — verifying that directly (not just inferring
    // it from the query shape), since Master Control's row-level "Manage
    // Role"/"Delete" actions being institute-admin-scoped only matters if
    // the global-admin row was never rendered in the first place.
    it('never surfaces a global-admin account to an institute-admin\'s GET /users, and PATCH role on it 404s directly', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const globalAdmin = await User.create({
        name: 'M3 Global Admin (target)', email: `m3-admin-target-${Date.now()}@srmap.edu.in`,
        googleId: `g-m3-admin-target-${Date.now()}`, role: 'admin',
      });

      const listRes = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${token}`);
      expect(listRes.status).toBe(200);
      const ids = listRes.body.data.users.map((u: any) => u._id?.toString?.() ?? u._id);
      expect(ids).not.toContain(globalAdmin._id.toString());

      const roleRes = await request(app).patch(`/api/v1/admin/users/${globalAdmin._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'faculty' });
      expect(roleRes.status).toBe(404);
      expect((await User.findById(globalAdmin._id))!.role).toBe('admin');
    });

    it('scopes GET /projects to the institute-admin\'s own institute (previously an unscoped fallthrough — a real cross-tenant leak this phase closed)', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const fixtureA = await makeProjectFixture(instituteA, 'A', domainA);
      await makeProjectFixture(instituteB, 'B', domainB);

      const res = await request(app).get('/api/v1/projects').query({ instituteId: instituteB.toString() }).set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      const projects = Array.isArray(res.body.data) ? res.body.data : res.body.data.projects;
      const ids = projects.map((p: any) => p._id?.toString?.() ?? p._id);
      expect(ids).toContain(fixtureA.project._id.toString());
      expect(projects.length).toBe(1);
    });

    it('scopes GET /applications to the institute-admin\'s own institute', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const fixtureA = await makeProjectFixture(instituteA, 'AA', domainA);
      await makeProjectFixture(instituteB, 'BB', domainB);

      const res = await request(app).get('/api/v1/applications').set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      const ids = res.body.data.map((a: any) => a._id?.toString?.() ?? a._id);
      expect(ids).toEqual([fixtureA.application._id.toString()]);
    });

    it('scopes GET /audit and /audit/export.csv to the institute-admin\'s own institute, ignoring a foreign ?instituteId= override', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      await AuditLog.create({ action: 'm3.test-a', entity: 'Test', instituteId: instituteA, actor: { kind: 'system' } });
      await AuditLog.create({ action: 'm3.test-b', entity: 'Test', instituteId: instituteB, actor: { kind: 'system' } });

      const res = await request(app).get('/api/v1/audit').query({ instituteId: instituteB.toString() }).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.logs ?? res.body.data.items ?? res.body.data).toBeDefined();
      const logs = res.body.data.logs ?? res.body.data.items ?? res.body.data;
      expect(logs.every((l: any) => l.action !== 'm3.test-b')).toBe(true);
      expect(logs.some((l: any) => l.action === 'm3.test-a')).toBe(true);

      const csvRes = await request(app).get('/api/v1/audit/export.csv').query({ instituteId: instituteB.toString() }).set('Authorization', `Bearer ${token}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.text).toContain('m3.test-a');
      expect(csvRes.text).not.toContain('m3.test-b');
    });

    it('allows institute-admin onto /audit/facets (global label list — nothing institute-specific to leak)', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const res = await request(app).get('/api/v1/audit/facets').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
    });

    it('reaches GET /meetings/admin and GET /view-only/overview (allow-list widening only — scoping ternary unchanged from M1-proven admin/view-only behavior)', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);

      const meetingsRes = await request(app).get('/api/v1/meetings/admin').set('Authorization', `Bearer ${token}`);
      expect(meetingsRes.status).toBe(200);

      const overviewRes = await request(app).get('/api/v1/view-only/overview').set('Authorization', `Bearer ${token}`);
      expect(overviewRes.status).toBe(200);
    });
  });

  // ── PATCH /admin/users/:userId/role ─────────────────────────────────────

  describe('PATCH /admin/users/:userId/role', () => {
    it('lets an institute-admin promote a student to faculty within their own institute', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const { user: student } = await makeUser('student', instituteA, domainA);

      const res = await request(app)
        .patch(`/api/v1/admin/users/${student._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'faculty' });

      expect(res.status).toBe(200);
      const reloaded = await User.findById(student._id);
      expect(reloaded!.role).toBe('faculty');
    });

    it('404s a cross-institute target', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const { user: studentB } = await makeUser('student', instituteB, domainB);

      const res = await request(app)
        .patch(`/api/v1/admin/users/${studentB._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'faculty' });

      expect(res.status).toBe(404);
      expect((await User.findById(studentB._id))!.role).toBe('student');
    });

    it('rejects an institute-admin trying to assign the institute-admin role via this route (must use the transfer flow)', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const { user: faculty } = await makeUser('faculty', instituteA, domainA);

      const res = await request(app)
        .patch(`/api/v1/admin/users/${faculty._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'institute-admin' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('USE_TRANSFER_FLOW');
    });

    it('rejects an institute-admin trying to demote another institute-admin via this route', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const { user: otherAdmin } = await makeUser('institute-admin', instituteA, domainA);

      const res = await request(app)
        .patch(`/api/v1/admin/users/${otherAdmin._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'faculty' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('USE_TRANSFER_FLOW');
    });

    it('leaves the global-admin path (any institute, any role, non-blocking warning) unchanged', async () => {
      const token = await adminToken();
      const { user: faculty } = await makeUser('faculty', instituteA, domainA);

      const res = await request(app)
        .patch(`/api/v1/admin/users/${faculty._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'institute-admin' });

      expect(res.status).toBe(200);
      expect(res.body.data.warning).toBeUndefined(); // first institute-admin — no warning yet
    });

    it('rejects an institute-admin trying to grant the global admin role', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const { user: faculty } = await makeUser('faculty', instituteA, domainA);

      const res = await request(app)
        .patch(`/api/v1/admin/users/${faculty._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'admin' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ADMIN_ROLE_FORBIDDEN');
      expect((await User.findById(faculty._id))!.role).toBe('faculty');
    });
  });

  // ── DELETE /admin/users/:userId ─────────────────────────────────────────

  describe('DELETE /admin/users/:userId', () => {
    it('lets an institute-admin delete a user within their own institute', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const { user: student } = await makeUser('student', instituteA, domainA);

      const res = await request(app).delete(`/api/v1/admin/users/${student._id}`).set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(await User.findById(student._id)).toBeNull();
    });

    it('404s a cross-institute target', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const { user: studentB } = await makeUser('student', instituteB, domainB);

      const res = await request(app).delete(`/api/v1/admin/users/${studentB._id}`).set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(await User.findById(studentB._id)).not.toBeNull();
    });

    it('blocks deleting an institute-admin outright (must transfer first)', async () => {
      const token = await adminToken();
      const { user: instAdmin } = await makeUser('institute-admin', instituteA, domainA);

      const res = await request(app).delete(`/api/v1/admin/users/${instAdmin._id}`).set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(await User.findById(instAdmin._id)).not.toBeNull();
    });
  });

  // ── POST /admin/users/add ───────────────────────────────────────────────

  describe('POST /admin/users/add', () => {
    it('ignores a body-supplied instituteId from an institute-admin caller, pinning to their own institute', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const newEmail = `m3-newstudent-${Date.now()}@${domainA}`;
      const track = (await makeProjectFixture(instituteA, 'ADD', domainA)).track;

      const res = await request(app)
        .post('/api/v1/admin/users/add')
        .set('Authorization', `Bearer ${token}`)
        .send({ instituteId: instituteB.toString(), role: 'student', trackId: track._id.toString(), emails: [newEmail] });

      expect(res.status).toBe(201);
      const created = await User.findOne({ email: newEmail });
      expect(created).not.toBeNull();
      expect(created!.instituteId!.toString()).toBe(instituteA.toString());
      expect(created!.instituteId!.toString()).not.toBe(instituteB.toString());
    });
  });

  // ── Billing ──────────────────────────────────────────────────────────────

  describe('billing', () => {
    const billingInstituteIds: mongoose.Types.ObjectId[] = [];

    afterEach(async () => {
      await SystemConfig.deleteMany({ instituteId: { $in: billingInstituteIds } });
      await User.deleteMany({ instituteId: { $in: billingInstituteIds } });
      await Institute.deleteMany({ _id: { $in: billingInstituteIds } });
      billingInstituteIds.length = 0;
      invalidateInstituteCache();
    });

    async function makeBillingReadyInstitute() {
      const domain = `m3-billing-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
      const institute = await Institute.create({
        name: 'M3 Billing Test University', status: 'active', emailDomains: [domain], timezone: 'Asia/Kolkata',
        plan: 'standard', billToUniversity: false,
        payerAddress: { line1: '1 Test Rd', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
        pointOfContact: { name: 'POC', email: `poc-${Date.now()}@example.com`, phone: '9876543210' },
      });
      billingInstituteIds.push(institute._id);
      await SystemConfig.create({ instituteId: institute._id, instituteName: institute.name, allowedEmailDomains: [domain] });
      invalidateInstituteCache();
      invalidateSystemConfigCache(institute._id);
      const { token } = await makeUser('institute-admin', institute._id, domain);
      return { institute, token };
    }

    it('PATCH /billing/details rejects a GSTIN whose embedded state does not match the billing address', async () => {
      const { token } = await makeBillingReadyInstitute();
      const res = await request(app)
        .patch('/api/v1/billing/details')
        .set('Authorization', `Bearer ${token}`)
        .send({
          billToUniversity: true, legalName: 'Test University', gstin: '27AAAAA0000A1Z5',
          billingAddress: { line1: '1 Campus Rd', city: 'Chennai', state: 'Tamil Nadu', pin: '600001' },
        });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('GSTIN_STATE_MISMATCH');
    });

    it('PATCH /billing/details updates the payer address and recomputes recurringCycleAmounts once a subscription exists', async () => {
      const { institute, token } = await makeBillingReadyInstitute();
      // Simulate an already-live subscription with a stale (same-state) frozen cycle-2 split.
      institute.razorpaySubscriptionId = 'sub_mock_existing';
      institute.recurringCycleAmounts = { subtotal: 4_000_000, cgst: 360_000, sgst: 360_000, igst: 0, total: 4_720_000 };
      await institute.save();
      invalidateInstituteCache();

      const res = await request(app)
        .patch('/api/v1/billing/details')
        .set('Authorization', `Bearer ${token}`)
        .send({
          billToUniversity: false,
          payerAddress: { line1: '2 New Rd', city: 'Chennai', state: 'Tamil Nadu', pin: '600001' },
        });

      expect(res.status).toBe(200);
      // Provider state (config.PROVIDER_ADDRESS_STATE) is not Tamil Nadu in test env → IGST, not CGST/SGST.
      expect(res.body.data.recurringCycleAmounts.cgst).toBe(0);
      expect(res.body.data.recurringCycleAmounts.sgst).toBe(0);
      expect(res.body.data.recurringCycleAmounts.igst).toBeGreaterThan(0);
    });

    it('POST /billing/checkout lets an institute-admin open checkout for their own institute, still blocked once already subscribed', async () => {
      const { institute, token } = await makeBillingReadyInstitute();

      const res = await request(app).post('/api/v1/billing/checkout').set('Authorization', `Bearer ${token}`).send({});
      expect(res.status).toBe(201);
      expect(res.body.data.razorpaySubscriptionId).toBeDefined();

      await Institute.findByIdAndUpdate(institute._id, { billingStatus: 'active' });
      invalidateInstituteCache();
      const retry = await request(app).post('/api/v1/billing/checkout').set('Authorization', `Bearer ${token}`).send({});
      expect(retry.status).toBe(400);
      expect(retry.body.error.code).toBe('ALREADY_SUBSCRIBED');

      await PaymentRecord.deleteMany({ instituteId: institute._id });
      await PlatformBillingConfig.deleteMany({ _id: 'singleton' });
    });
  });
});
