/**
 * M1 — server-side authorization + institute-wide access gating
 * (docs/plan/MONETIZATION_PLAN.md). Covers the phase's verification criteria:
 *  - An institute-admin cannot read/write another institute's data via direct
 *    API calls, even on a route it's otherwise allowed on (terms.ts, eligibility
 *    track-roster).
 *  - Institute.accessState gating: 'overdue' blocks nothing; 'frozen-pending-dns'
 *    and 'suspended-non-payment' block every request for every role (re-derived
 *    per request in `authenticate`, never a stale/cached/client-trusted value);
 *    a legacy institute with no accessState set is entirely unaffected.
 *  - Seat-cap enforcement (MD6) on both user-creation paths that actually exist
 *    (eligibility upload, admin add-user) — see the "seat-cap enforcement"
 *    describe block for why the plan's assumed third path, Google-login
 *    domain-match auto-provisioning, turned out not to exist in current code.
 *  - MD13 institute-admin transfer invariants: atomic swap (count stays 1),
 *    transfer-to-self/student/cross-institute rejected with specific errors,
 *    no institute-side path can *add* a second institute-admin, and the
 *    demoted actor's very next request resolves as faculty (cache
 *    invalidated immediately, not stale for the 60s TTL).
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
import { addTrack } from '../../services/termPlanService';
import { transferInstituteAdmin } from '../../services/adminService';

describe('M1 — institute-admin auth, access gating, seat caps', () => {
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
    domainA = `m1a-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
    domainB = `m1b-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
    const [a, b] = await Institute.create([
      { name: 'M1 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'M1 Test University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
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
    await User.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await ProjectType.deleteMany({ code: /^M1-/ });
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
    const email = `m1-${role}-${Date.now()}-${uidCounter}@${domain}`;
    const user = await User.create({
      name: `M1 ${role}`, email, googleId: `g-m1-${Date.now()}-${uidCounter}`, role, instituteId,
    });
    const token = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: role as any });
    return { user, token };
  }

  async function adminToken(): Promise<string> {
    const { token } = await makeAdminUser();
    return token;
  }

  // GD8: a global-admin account carries no instituteId of its own — this is
  // the exact shape of the one real admin account in production, used below
  // to reproduce the INSTITUTE_REQUIRED bug (adminToken() above discards the
  // user doc, so it can't PATCH its own role).
  async function makeAdminUser(domain = 'srmap.edu.in'): Promise<{ user: InstanceType<typeof User>; token: string }> {
    uidCounter += 1;
    const admin = await User.create({
      name: 'M1 Global Admin', email: `m1-admin-${Date.now()}-${uidCounter}@${domain}`,
      googleId: `g-m1-admin-${Date.now()}-${uidCounter}`, role: 'admin',
    });
    const token = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
    return { user: admin, token };
  }

  // ── Cross-institute isolation (institute-admin pinned to its own tenant) ──

  describe('cross-institute isolation', () => {
    it('pins POST /terms to the institute-admin\'s own institute, ignoring a body-supplied instituteId for another tenant', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);

      const res = await request(app).post('/api/v1/terms').set('Authorization', `Bearer ${token}`).send({
        academicYear: '2026-27', name: 'M1 Term', sequence: 1,
        startDate: '2026-08-01', endDate: '2026-12-31',
        instituteId: instituteB.toString(), // attempted cross-tenant write
      });

      expect(res.status).toBe(201);
      expect(res.body.data.instituteId).toBe(instituteA.toString());
      expect(res.body.data.instituteId).not.toBe(instituteB.toString());
    });

    it('404s POST /terms/:id/activate for an institute-admin whose institute does not own the term', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const termB = await Term.create({
        instituteId: instituteB, academicYear: '2026-27', name: 'M1 Term B', sequence: 1,
        startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), status: 'draft',
      });

      const res = await request(app).post(`/api/v1/terms/${termB._id}/activate`).set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(404);
      const reloaded = await Term.findById(termB._id);
      expect(reloaded!.status).toBe('draft');
    });

    it('404s GET /eligibility/track-roster/:trackId for an institute-admin whose institute does not own the track', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const projectType = await ProjectType.create({ instituteId: instituteB, code: `M1-${Date.now()}`, label: 'M1 Type' });
      const termB = await Term.create({
        instituteId: instituteB, academicYear: '2026-27', name: 'M1 Term B2', sequence: 1,
        startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), status: 'draft',
      });
      const trackB = await addTrack(termB._id.toString(), { projectTypeId: projectType._id.toString() });

      const res = await request(app)
        .get(`/api/v1/eligibility/track-roster/${trackB._id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(404);
    });

    it('scopes GET /control/users/stats to the institute-admin\'s own institute (previously fully unscoped — a pre-existing cross-institute leak this phase closed)', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      await makeUser('faculty', instituteA, domainA);
      await makeUser('faculty', instituteB, domainB);
      await makeUser('faculty', instituteB, domainB);

      const res = await request(app).get('/api/v1/control/users/stats').set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      // Institute A has 2 users total (the institute-admin actor + 1 faculty)
      // and institute B's 2 faculty must not leak into either count.
      expect(res.body.totalFaculty).toBe(1);
      expect(res.body.totalUsers).toBe(2);
    });
  });

  // ── Institute.accessState gating (MD2) ──────────────────────────────────

  describe('accessState gating', () => {
    it('a legacy institute with no accessState set is entirely unaffected', async () => {
      const { token } = await makeUser('faculty', instituteA, domainA);
      const res = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
    });

    it('"overdue" blocks nothing, for any role', async () => {
      await Institute.findByIdAndUpdate(instituteA, { accessState: 'overdue' });
      invalidateInstituteCache();
      const { token: facultyToken } = await makeUser('faculty', instituteA, domainA);
      const { token: adminRoleToken } = await makeUser('institute-admin', instituteA, domainA);

      const facultyRes = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${facultyToken}`);
      const adminRes = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${adminRoleToken}`);

      expect(facultyRes.status).toBe(200);
      expect(adminRes.status).toBe(200);
    });

    // MD15 later carves out the billing routes + own-profile for an institute-admin while
    // frozen (covered in m4/billingRouteGating.test.ts). /terms is not exempted for anyone.
    it('"frozen-pending-dns" blocks a non-exempt route (/terms), for every role', async () => {
      await Institute.findByIdAndUpdate(instituteA, { accessState: 'frozen-pending-dns' });
      invalidateInstituteCache();
      const { token: facultyToken } = await makeUser('faculty', instituteA, domainA);
      const { token: instituteAdminToken } = await makeUser('institute-admin', instituteA, domainA);

      const facultyRes = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${facultyToken}`);
      const adminRes = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${instituteAdminToken}`);

      expect(facultyRes.status).toBe(403);
      expect(facultyRes.body.error.code).toBe('INSTITUTE_FROZEN_PENDING_DNS');
      expect(adminRes.status).toBe(403);
      expect(adminRes.body.error.code).toBe('INSTITUTE_FROZEN_PENDING_DNS');
    });

    it('"suspended-non-payment" blocks every request, for every role including institute-admin (no Billing exemption exists yet — added when M3/M4 build the Billing routes)', async () => {
      await Institute.findByIdAndUpdate(instituteA, { accessState: 'suspended-non-payment' });
      invalidateInstituteCache();
      const { token: facultyToken } = await makeUser('faculty', instituteA, domainA);
      const { token: instituteAdminToken } = await makeUser('institute-admin', instituteA, domainA);

      const facultyRes = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${facultyToken}`);
      const adminRes = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${instituteAdminToken}`);

      expect(facultyRes.status).toBe(403);
      expect(facultyRes.body.error.code).toBe('INSTITUTE_SUSPENDED_NON_PAYMENT');
      expect(adminRes.status).toBe(403);
      expect(adminRes.body.error.code).toBe('INSTITUTE_SUSPENDED_NON_PAYMENT');
    });

    it('never gates the cross-institute global admin (no instituteId of its own, GD8)', async () => {
      await Institute.findByIdAndUpdate(instituteA, { accessState: 'suspended-non-payment' });
      invalidateInstituteCache();
      const token = await adminToken();

      const res = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
    });
  });

  // ── Seat-cap enforcement (MD6) ───────────────────────────────────────────

  describe('seat-cap enforcement', () => {
    it('rejects a new user via eligibility upload once the institute is at its seat limit, without a 500', async () => {
      await makeUser('faculty', instituteA, domainA); // consumes the 1 seat
      await Institute.findByIdAndUpdate(instituteA, { seatLimit: 1 });
      invalidateInstituteCache();
      const token = await adminToken();
      const newEmail = `m1-newfaculty-${Date.now()}@${domainA}`;

      const res = await request(app).post('/api/v1/eligibility/faculty/upload')
        .set('Authorization', `Bearer ${token}`)
        .send({ csvData: `email\n${newEmail}`, instituteId: instituteA.toString() });

      expect(res.status).toBe(200); // per-row failure, not a request-level 500
      expect(res.body.data.success).toBe(0);
      expect(res.body.data.failed).toBe(1);
      expect(res.body.data.errors[0]).toMatch(/seat limit/i);
      expect(await User.findOne({ email: newEmail })).toBeNull();
    });

    it('rejects a new user via POST /admin/users/add once the institute is at its seat limit', async () => {
      await makeUser('faculty', instituteA, domainA); // consumes the 1 seat
      await Institute.findByIdAndUpdate(instituteA, { seatLimit: 1 });
      invalidateInstituteCache();
      const token = await adminToken();
      const newEmail = `m1-addflow-${Date.now()}@${domainA}`;

      const res = await request(app).post('/api/v1/admin/users/add')
        .set('Authorization', `Bearer ${token}`)
        .send({ instituteId: instituteA.toString(), role: 'faculty', emails: [newEmail] });

      expect(res.body.data.results[0].status).toBe('failed');
      expect(res.body.data.results[0].message).toMatch(/seat limit/i);
      expect(await User.findOne({ email: newEmail })).toBeNull();
    });

    // M1 finding, not a gap: `POST /auth/google` and `/auth/callback`'s
    // "create new user" branch is unreachable for any seat-capped (non-admin)
    // role. `checkUserAuthorization` only returns isAuthorized:true via
    // config.ADMIN_EMAIL (no instituteId, never capped) or an existing User
    // doc — and an existing doc always matches those routes' own `$or`
    // lookup by email, landing in the "update existing user" branch instead.
    // There is no live domain-match-only auto-provisioning path today,
    // despite MONETIZATION_PLAN.md's M1 section assuming one; eligibility
    // upload and admin add-user (both covered above) are the only two ways a
    // User row is actually born. See routes/auth.ts's M1 comment for detail.

    it('a legacy institute with no seatLimit set is entirely unaffected', async () => {
      await Promise.all([makeUser('faculty', instituteA, domainA), makeUser('faculty', instituteA, domainA), makeUser('faculty', instituteA, domainA)]);
      const token = await adminToken();
      const newEmail = `m1-nolimit-${Date.now()}@${domainA}`;

      const res = await request(app).post('/api/v1/eligibility/faculty/upload')
        .set('Authorization', `Bearer ${token}`)
        .send({ csvData: `email\n${newEmail}`, instituteId: instituteA.toString() });

      expect(res.body.data.success).toBe(1);
      expect(await User.findOne({ email: newEmail })).not.toBeNull();
    });
  });

  // ── MD7: explicitly excluded surfaces ───────────────────────────────────

  describe('MD7 exclusions', () => {
    it('rejects an institute-admin on Institute Enrolments (admin-only, never extended)', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const res = await request(app).get('/api/v1/institutes/admin').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    });

    it('rejects an institute-admin on Feedback (admin/coordinator only, never extended)', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const res = await request(app).get('/api/v1/feedback').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    });

    it('rejects an institute-admin on Notification Rules (admin-only, never extended)', async () => {
      const { token } = await makeUser('institute-admin', instituteA, domainA);
      const res = await request(app).get('/api/v1/admin/notification-channels').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    });
  });

  // ── MD13: institute-admin atomic transfer ───────────────────────────────

  describe('MD13 institute-admin transfer', () => {
    it('atomically swaps actor and target: count stays 1, actor becomes faculty, target becomes institute-admin', async () => {
      const { user: actor, token: actorToken } = await makeUser('institute-admin', instituteA, domainA);
      const { user: target } = await makeUser('faculty', instituteA, domainA);

      const res = await request(app).post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: target._id.toString() });

      expect(res.status).toBe(200);
      expect(res.body.data.target.role).toBe('institute-admin');
      expect(res.body.data.actor.role).toBe('faculty');

      const count = await User.countDocuments({ instituteId: instituteA, role: 'institute-admin' });
      expect(count).toBe(1);
      expect((await User.findById(actor._id))!.role).toBe('faculty');
      expect((await User.findById(target._id))!.role).toBe('institute-admin');
    });

    it('rejects transfer-to-self', async () => {
      const { user: actor, token: actorToken } = await makeUser('institute-admin', instituteA, domainA);

      const res = await request(app).post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: actor._id.toString() });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('TRANSFER_SELF');
    });

    it('rejects transfer to a student', async () => {
      const { token: actorToken } = await makeUser('institute-admin', instituteA, domainA);
      const { user: student } = await makeUser('student', instituteA, domainA);

      const res = await request(app).post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: student._id.toString() });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('STUDENT_CANNOT_BE_ADMIN');
      expect((await User.findById(student._id))!.role).toBe('student');
    });

    it('rejects a cross-institute transfer', async () => {
      const { token: actorToken } = await makeUser('institute-admin', instituteA, domainA);
      const { user: otherInstituteUser } = await makeUser('faculty', instituteB, domainB);

      const res = await request(app).post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: otherInstituteUser._id.toString() });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CROSS_INSTITUTE_TRANSFER');
    });

    it('gives no institute-side route to ADD a second institute-admin (only transfer)', async () => {
      const { token: actorToken } = await makeUser('institute-admin', instituteA, domainA);
      const { user: target } = await makeUser('faculty', instituteA, domainA);

      // M3 widens PATCH /admin/users/:userId/role to institute-admin too (for
      // ordinary non-institute-admin role edits within their own institute —
      // see docs/plan/MONETIZATION_PLAN.md M3 / __tests__/m3), so this no
      // longer 403s at the authorize() layer. It's still the only outcome
      // that matters here: updateUserRole's own USE_TRANSFER_FLOW guard
      // (adminService.ts) rejects any institute-admin transition via this
      // route regardless of caller, so the transfer endpoint above remains
      // the sole way to add a second institute-admin.
      const res = await request(app).patch(`/api/v1/admin/users/${target._id}/role`)
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ role: 'institute-admin' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('USE_TRANSFER_FLOW');
      const count = await User.countDocuments({ instituteId: instituteA, role: 'institute-admin' });
      expect(count).toBe(1); // unchanged — still just the original actor
    });

    it('invalidates the auth-context cache immediately: the demoted actor\'s very next request is denied an institute-admin route with the same (stale) token', async () => {
      const { token: actorToken } = await makeUser('institute-admin', instituteA, domainA);
      const { user: target } = await makeUser('faculty', instituteA, domainA);

      const preCheck = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${actorToken}`);
      expect(preCheck.status).toBe(200); // sanity: actor really was institute-admin

      const transferRes = await request(app).post('/api/v1/admin/institute-admin/transfer')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ targetUserId: target._id.toString() });
      expect(transferRes.status).toBe(200);

      // Same JWT (still encodes role: institute-admin in its payload) — the
      // route must re-derive role from the DB/cache, not trust the token.
      const postCheck = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${actorToken}`);
      expect(postCheck.status).toBe(403);
    });

    it('the global admin\'s role-set route may knowingly create a second institute-admin, with a warning', async () => {
      await makeUser('institute-admin', instituteA, domainA);
      const { user: target } = await makeUser('faculty', instituteA, domainA);
      const token = await adminToken();

      const res = await request(app).patch(`/api/v1/admin/users/${target._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'institute-admin' });

      expect(res.status).toBe(200);
      expect(res.body.data.warning).toMatch(/institute-admin/i);
      const count = await User.countDocuments({ instituteId: instituteA, role: 'institute-admin' });
      expect(count).toBe(2);
    });

    it('the global admin\'s role-set route rejects assigning institute-admin to a student', async () => {
      const { user: student } = await makeUser('student', instituteA, domainA);
      const token = await adminToken();

      const res = await request(app).patch(`/api/v1/admin/users/${student._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'institute-admin' });

      expect(res.status).toBe(400);
      expect((await User.findById(student._id))!.role).toBe('student');
    });

    // Bug repro: production has exactly this shape today — 2 resolvable
    // institutes (this suite's beforeEach mirrors that) and a global-admin
    // account with no instituteId. Before the fix, updateUserRole's
    // pre-save-hook fallback (getSoleInstitute()) returned null once >1
    // institute was resolvable, and the resulting bare Error surfaced as an
    // opaque 500. Fixed by resolving the destination institute straight from
    // the target's own email — the same way it'll resolve once they log in —
    // rather than asking the caller to pick one: a role change never crosses
    // institutes, so there's nothing to ask.
    it('auto-resolves a no-institute admin account into its institute by domain match when moving it into an institute-scoped role', async () => {
      const { user: targetAdmin } = await makeAdminUser(domainA);
      const token = await adminToken();

      const res = await request(app).patch(`/api/v1/admin/users/${targetAdmin._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'faculty' });

      expect(res.status).toBe(200);
      const updated = await User.findById(targetAdmin._id);
      expect(updated!.role).toBe('faculty');
      expect(updated!.instituteId?.toString()).toBe(instituteA.toString());
    });

    // The production case that actually matters: patelpoojan308@gmail.com
    // (the one real global-admin account) matches no institute's domain and
    // resolves only via SRM-AP's allowlistEmails — verified live. A
    // domain-match test alone wouldn't cover this branch. The allowlist entry
    // has to exist *before* the user is created: the same email validator
    // this fix relies on for save() also gates User.create() (it runs on
    // every save regardless of which paths changed, not just modified ones),
    // so an admin account with an unresolvable email could never be created
    // through the normal flow in the first place.
    it('auto-resolves a no-institute admin account into its institute by allowlist match when its email matches no domain', async () => {
      const allowlistDomain = `m1-allowlist-${Date.now()}.example`;
      const email = `m1-allowlist-admin-${Date.now()}@${allowlistDomain}`;
      await SystemConfig.findOneAndUpdate({ instituteId: instituteA }, { allowlistEmails: [email] });
      invalidateSystemConfigCache(instituteA);
      const targetAdmin = await User.create({ name: 'M1 Allowlisted Admin', email, googleId: `g-m1-allowlist-${Date.now()}`, role: 'admin' });
      const token = await adminToken();

      const res = await request(app).patch(`/api/v1/admin/users/${targetAdmin._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'faculty' });

      expect(res.status).toBe(200);
      const updated = await User.findById(targetAdmin._id);
      expect(updated!.role).toBe('faculty');
      expect(updated!.instituteId?.toString()).toBe(instituteA.toString());
    });

    // Simulates a legacy/grandfathered account: created back when only one
    // institute existed (the sole-institute fallback let any address
    // through), now ambiguous with a second institute active and never
    // added to any allowlist — exactly the shape a stale admin account could
    // be in today. Bypasses the create-time validator deliberately, since
    // the normal flow can never produce this state from scratch (see above).
    it('400s with INSTITUTE_UNRESOLVABLE when the target email matches no institute at all', async () => {
      const unclaimedDomain = `m1-unclaimed-${Date.now()}.example`;
      const targetAdmin = await User.create(
        [{ name: 'M1 Unresolvable Admin', email: `m1-unresolvable-${Date.now()}@${unclaimedDomain}`, googleId: `g-m1-unresolvable-${Date.now()}`, role: 'admin' }],
        { validateBeforeSave: false }
      ).then(([u]) => u);
      const token = await adminToken();

      const res = await request(app).patch(`/api/v1/admin/users/${targetAdmin._id}/role`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'faculty' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INSTITUTE_UNRESOLVABLE');
      expect((await User.findById(targetAdmin._id))!.role).toBe('admin');
    });

    // Bug repro: MongoDB reports modifiedCount:0 for a $set writing a value
    // that already equals what's stored. A duplicate/retried transfer call
    // (double-click, a dropped response retried) whose first attempt already
    // fully applied would previously undercount to modifiedCount 0 or 1 on
    // the second call and 409 forever, even though the end state was already
    // exactly correct. Calling the service directly (not via HTTP) since the
    // route's authorize() middleware would otherwise 403 the actor's second
    // request once their cached auth context reflects the first transfer.
    it('a repeated transfer call after the first already succeeded resolves as a no-op success, not a permanent 409', async () => {
      const { user: actor } = await makeUser('institute-admin', instituteA, domainA);
      const { user: target } = await makeUser('faculty', instituteA, domainA);

      const first = await transferInstituteAdmin(actor._id.toString(), instituteA.toString(), target._id.toString());
      expect(first.target.role).toBe('institute-admin');
      expect(first.actor.role).toBe('faculty');

      // Simulates the retried/duplicate request landing after the first one
      // already fully committed.
      const second = await transferInstituteAdmin(actor._id.toString(), instituteA.toString(), target._id.toString());
      expect(second.target.role).toBe('institute-admin');
      expect(second.actor.role).toBe('faculty');

      const count = await User.countDocuments({ instituteId: instituteA, role: 'institute-admin' });
      expect(count).toBe(1);
    });
  });
});
