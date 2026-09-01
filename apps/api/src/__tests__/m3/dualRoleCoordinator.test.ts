/**
 * MD14 — dual-role institute-admin + coordinator (docs/plan/MONETIZATION_PLAN.md).
 * Covers:
 *  - The RBAC-layer fallbacks added for a dual-role user: `rbacGuard` and
 *    `facultyGuard` now honor `isCoordinator` on an `institute-admin` base
 *    role, the same way `authorize()` already did — and a *plain*
 *    institute-admin (no flag) is still rejected by both, proving this isn't
 *    a blanket institute-admin bypass.
 *  - The two new endpoints: `PATCH /admin/users/:userId/coordinator-flag`
 *    (global admin) and `PATCH /institutes/me/coordinator-flag` (self-service).
 *  - `updateUserRole`'s preserve/reset rules: the flag survives a plain role
 *    edit that keeps the base role at faculty/institute-admin, and resets
 *    only when moving to a role that can't carry it.
 *  - `transferInstituteAdmin` no longer resets `isCoordinator` on either
 *    side (per explicit product decision): the demoted actor lands as a
 *    plain coordinator, not bare faculty, and a target who was already a
 *    faculty-coordinator is dual-role the instant they become institute-admin.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { ProjectType } from '../../models/ProjectType';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

describe('MD14 — dual-role institute-admin + coordinator', () => {
  const app = createApp();
  let instituteId: mongoose.Types.ObjectId;
  let domain: string;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    domain = `md14-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
    const institute = await Institute.create({
      name: 'MD14 Test University', status: 'active', emailDomains: [domain], timezone: 'Asia/Kolkata',
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [domain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId });
    await ProjectType.deleteMany({ code: /^MD14/ });
    await SystemConfig.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
  });

  let uidCounter = 0;
  async function makeUser(
    role: 'student' | 'faculty' | 'institute-admin' | 'view-only',
    opts: { isCoordinator?: boolean } = {}
  ): Promise<{ user: InstanceType<typeof User>; token: string }> {
    uidCounter += 1;
    const email = `md14-${role}-${Date.now()}-${uidCounter}@${domain}`;
    const user = await User.create({
      name: `MD14 ${role}`, email, googleId: `g-md14-${Date.now()}-${uidCounter}`, role, instituteId,
      isCoordinator: !!opts.isCoordinator,
    });
    const token = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: role as any });
    return { user, token };
  }

  async function adminToken(): Promise<string> {
    uidCounter += 1;
    const admin = await User.create({
      name: 'MD14 Global Admin', email: `md14-admin-${Date.now()}-${uidCounter}@srmap.edu.in`,
      googleId: `g-md14-admin-${Date.now()}-${uidCounter}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  // ── RBAC fallbacks: rbacGuard + facultyGuard ────────────────────────────

  describe('rbacGuard coordinator fallback', () => {
    it('rejects a plain institute-admin (no coordinator flag) from a coordinator-gated route', async () => {
      const { token } = await makeUser('institute-admin');
      const projectType = await ProjectType.create({ instituteId, code: `MD14RB${uidCounter}`, label: 'MD14 Type' });

      const res = await request(app)
        .get(`/api/v1/analytics/project-types/${projectType._id}/term-comparison`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('INSUFFICIENT_PERMISSIONS');
    });

    it('lets a dual-role institute-admin (coordinator flag set) reach the same route', async () => {
      const { token } = await makeUser('institute-admin', { isCoordinator: true });
      const projectType = await ProjectType.create({ instituteId, code: `MD14RB${++uidCounter}`, label: 'MD14 Type' });

      const res = await request(app)
        .get(`/api/v1/analytics/project-types/${projectType._id}/term-comparison`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
    });
  });

  describe('facultyGuard coordinator fallback', () => {
    // POST /:id/approve (facultyGuard(true)) — a syntactically-valid but
    // nonexistent project id cleanly separates "blocked at the auth guard"
    // (403) from "let in, then 404'd on the actual lookup" (proves the guard
    // passed). GET /projects/pending would be the more obvious route to test
    // this on, but it's dead code — /:id is registered earlier in this router
    // and shadows it for every GET, a pre-existing bug unrelated to MD14.
    const nonexistentProjectId = new mongoose.Types.ObjectId().toString();

    it('rejects a plain institute-admin from a facultyGuard(true) (coordinator-required) route', async () => {
      const { token } = await makeUser('institute-admin');
      const res = await request(app).post(`/api/v1/projects/${nonexistentProjectId}/approve`).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FACULTY_ACCESS_REQUIRED'); // institute-admin isn't faculty-like at all without the flag
    });

    it('lets a dual-role institute-admin reach a facultyGuard(true) route', async () => {
      const { token } = await makeUser('institute-admin', { isCoordinator: true });
      const res = await request(app).post(`/api/v1/projects/${nonexistentProjectId}/approve`).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(404); // past the guard — 404 on the actual (nonexistent) project, not 403
      expect(res.body.error.code).toBe('PROJECT_NOT_FOUND');
    });

    it('also lets a dual-role institute-admin reach a plain facultyGuard() route (no coordinator requirement)', async () => {
      const { token } = await makeUser('institute-admin', { isCoordinator: true });
      const res = await request(app).get('/api/v1/projects/faculty').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
    });

    it('still rejects a plain institute-admin from the plain facultyGuard() route too', async () => {
      const { token } = await makeUser('institute-admin');
      const res = await request(app).get('/api/v1/projects/faculty').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FACULTY_ACCESS_REQUIRED');
    });
  });

  // ── PATCH /admin/users/:userId/coordinator-flag (global admin) ─────────

  describe('PATCH /admin/users/:userId/coordinator-flag', () => {
    it('grants coordinator access to an institute-admin', async () => {
      const globalAdmin = await adminToken();
      const { user: instAdmin } = await makeUser('institute-admin');

      const res = await request(app)
        .patch(`/api/v1/admin/users/${instAdmin._id}/coordinator-flag`)
        .set('Authorization', `Bearer ${globalAdmin}`)
        .send({ isCoordinator: true });

      expect(res.status).toBe(200);
      expect(res.body.data.user.isCoordinator).toBe(true);
      expect((await User.findById(instAdmin._id))!.isCoordinator).toBe(true);
      expect((await User.findById(instAdmin._id))!.role).toBe('institute-admin'); // never coerced
    });

    it('revokes coordinator access from a dual-role institute-admin', async () => {
      const globalAdmin = await adminToken();
      const { user: instAdmin } = await makeUser('institute-admin', { isCoordinator: true });

      const res = await request(app)
        .patch(`/api/v1/admin/users/${instAdmin._id}/coordinator-flag`)
        .set('Authorization', `Bearer ${globalAdmin}`)
        .send({ isCoordinator: false });

      expect(res.status).toBe(200);
      expect((await User.findById(instAdmin._id))!.isCoordinator).toBe(false);
    });

    it('rejects a target role that can never carry the flag (student)', async () => {
      const globalAdmin = await adminToken();
      const { user: student } = await makeUser('student');

      const res = await request(app)
        .patch(`/api/v1/admin/users/${student._id}/coordinator-flag`)
        .set('Authorization', `Bearer ${globalAdmin}`)
        .send({ isCoordinator: true });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ROLE_CANNOT_COORDINATE');
      expect((await User.findById(student._id))!.isCoordinator).toBe(false);
    });

    it('rejects a non-global-admin caller (institute-admin) outright', async () => {
      const { token: instAdminToken } = await makeUser('institute-admin');
      const { user: target } = await makeUser('institute-admin');

      const res = await request(app)
        .patch(`/api/v1/admin/users/${target._id}/coordinator-flag`)
        .set('Authorization', `Bearer ${instAdminToken}`)
        .send({ isCoordinator: true });

      expect(res.status).toBe(403);
    });

    it('is idempotent — granting an already-granted flag is a no-op 200', async () => {
      const globalAdmin = await adminToken();
      const { user: instAdmin } = await makeUser('institute-admin', { isCoordinator: true });

      const res = await request(app)
        .patch(`/api/v1/admin/users/${instAdmin._id}/coordinator-flag`)
        .set('Authorization', `Bearer ${globalAdmin}`)
        .send({ isCoordinator: true });

      expect(res.status).toBe(200);
      expect((await User.findById(instAdmin._id))!.isCoordinator).toBe(true);
    });
  });

  // ── PATCH /institutes/me/coordinator-flag (self-service) ───────────────

  describe('PATCH /institutes/me/coordinator-flag', () => {
    it('lets an institute-admin grant themself coordinator access', async () => {
      const { token } = await makeUser('institute-admin');

      const res = await request(app)
        .patch('/api/v1/institutes/me/coordinator-flag')
        .set('Authorization', `Bearer ${token}`)
        .send({ isCoordinator: true });

      expect(res.status).toBe(200);
      expect(res.body.data.user.isCoordinator).toBe(true);
    });

    it('lets an institute-admin revoke their own coordinator access', async () => {
      const { user, token } = await makeUser('institute-admin', { isCoordinator: true });

      const res = await request(app)
        .patch('/api/v1/institutes/me/coordinator-flag')
        .set('Authorization', `Bearer ${token}`)
        .send({ isCoordinator: false });

      expect(res.status).toBe(200);
      expect((await User.findById(user._id))!.isCoordinator).toBe(false);
    });

    it('rejects a non-institute-admin caller (faculty)', async () => {
      const { token } = await makeUser('faculty' as any);

      const res = await request(app)
        .patch('/api/v1/institutes/me/coordinator-flag')
        .set('Authorization', `Bearer ${token}`)
        .send({ isCoordinator: true });

      expect(res.status).toBe(403);
    });

    it('actually unlocks a coordinator-gated route on the very next request (cache invalidated immediately)', async () => {
      const { token } = await makeUser('institute-admin');
      const projectType = await ProjectType.create({ instituteId, code: `MD14SF${uidCounter}`, label: 'MD14 Type' });

      const before = await request(app)
        .get(`/api/v1/analytics/project-types/${projectType._id}/term-comparison`)
        .set('Authorization', `Bearer ${token}`);
      expect(before.status).toBe(403);

      await request(app)
        .patch('/api/v1/institutes/me/coordinator-flag')
        .set('Authorization', `Bearer ${token}`)
        .send({ isCoordinator: true });

      const after = await request(app)
        .get(`/api/v1/analytics/project-types/${projectType._id}/term-comparison`)
        .set('Authorization', `Bearer ${token}`);
      expect(after.status).toBe(200);
    });
  });

  // ── updateUserRole preserve/reset rules ─────────────────────────────────

  describe('PATCH /admin/users/:userId/role — isCoordinator preserve/reset', () => {
    it('preserves the flag when a plain role edit keeps the target at institute-admin', async () => {
      const globalAdmin = await adminToken();
      const { user: instAdmin } = await makeUser('institute-admin', { isCoordinator: true });

      const res = await request(app)
        .patch(`/api/v1/admin/users/${instAdmin._id}/role`)
        .set('Authorization', `Bearer ${globalAdmin}`)
        .send({ role: 'institute-admin' });

      expect(res.status).toBe(200);
      expect((await User.findById(instAdmin._id))!.isCoordinator).toBe(true);
    });

    it('preserves the flag when a faculty-coordinator is re-selected as plain faculty (not the "coordinator" pseudo-role)', async () => {
      const globalAdmin = await adminToken();
      const { user: faculty } = await makeUser('faculty', { isCoordinator: true });

      const res = await request(app)
        .patch(`/api/v1/admin/users/${faculty._id}/role`)
        .set('Authorization', `Bearer ${globalAdmin}`)
        .send({ role: 'faculty' });

      expect(res.status).toBe(200);
      expect((await User.findById(faculty._id))!.isCoordinator).toBe(true);
    });

    it('resets the flag when moving a dual-role institute-admin to a role that cannot carry it (student)', async () => {
      const globalAdmin = await adminToken();
      const { user: instAdmin } = await makeUser('institute-admin', { isCoordinator: true });

      const res = await request(app)
        .patch(`/api/v1/admin/users/${instAdmin._id}/role`)
        .set('Authorization', `Bearer ${globalAdmin}`)
        .send({ role: 'student' });

      expect(res.status).toBe(200);
      expect((await User.findById(instAdmin._id))!.isCoordinator).toBe(false);
    });

    it('still forces the flag true (and base role to faculty) via the "coordinator" pseudo-role, regression check', async () => {
      const globalAdmin = await adminToken();
      const { user: faculty } = await makeUser('faculty');

      const res = await request(app)
        .patch(`/api/v1/admin/users/${faculty._id}/role`)
        .set('Authorization', `Bearer ${globalAdmin}`)
        .send({ role: 'coordinator' });

      expect(res.status).toBe(200);
      const reloaded = await User.findById(faculty._id);
      expect(reloaded!.role).toBe('faculty');
      expect(reloaded!.isCoordinator).toBe(true);
    });
  });

  // ── transferInstituteAdmin: isCoordinator survives per-person, not per-slot ─

  describe('POST /admin/institute-admin/transfer — isCoordinator preservation (MD14)', () => {
    it('demotes a dual-role actor to a plain coordinator, not bare faculty', async () => {
      const { user: actor, token: actorToken } = await makeUser('institute-admin', { isCoordinator: true });
      const { user: target } = await makeUser('faculty');

      const res = await request(app)
        .post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: target._id.toString() });

      expect(res.status).toBe(200);
      const reloadedActor = await User.findById(actor._id);
      expect(reloadedActor!.role).toBe('faculty');
      expect(reloadedActor!.isCoordinator).toBe(true); // preserved, not reset — lands as a plain coordinator

      // End-to-end: the demoted actor's own (stale) token now resolves as
      // 'coordinator', not 'faculty' — proven by reaching a coordinator-only route.
      const projectType = await ProjectType.create({ instituteId, code: `MD14TR${uidCounter}`, label: 'MD14 Type' });
      const followUp = await request(app)
        .get(`/api/v1/analytics/project-types/${projectType._id}/term-comparison`)
        .set('Authorization', `Bearer ${actorToken}`);
      expect(followUp.status).toBe(200);
    });

    it('leaves a plain (non-coordinator) actor as plain faculty after demotion', async () => {
      const { user: actor, token: actorToken } = await makeUser('institute-admin');
      const { user: target } = await makeUser('faculty');

      const res = await request(app)
        .post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: target._id.toString() });

      expect(res.status).toBe(200);
      const reloadedActor = await User.findById(actor._id);
      expect(reloadedActor!.role).toBe('faculty');
      expect(reloadedActor!.isCoordinator).toBe(false);
    });

    it('immediately dual-roles a target who was already a faculty-coordinator', async () => {
      const { token: actorToken } = await makeUser('institute-admin');
      const { user: target } = await makeUser('faculty', { isCoordinator: true });

      const res = await request(app)
        .post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: target._id.toString() });

      expect(res.status).toBe(200);
      const reloadedTarget = await User.findById(target._id);
      expect(reloadedTarget!.role).toBe('institute-admin');
      expect(reloadedTarget!.isCoordinator).toBe(true); // preserved — dual-role from the moment of transfer
    });

    it('transfers cleanly to a plain (non-coordinator) faculty target too — isCoordinator stays false', async () => {
      const { token: actorToken } = await makeUser('institute-admin');
      const { user: target } = await makeUser('faculty');

      const res = await request(app)
        .post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: target._id.toString() });

      expect(res.status).toBe(200);
      const reloadedTarget = await User.findById(target._id);
      expect(reloadedTarget!.role).toBe('institute-admin');
      expect(reloadedTarget!.isCoordinator).toBe(false);
    });
  });
});
