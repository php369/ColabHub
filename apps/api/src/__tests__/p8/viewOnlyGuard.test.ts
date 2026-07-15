/**
 * Phase 8, Wave D — dynamic proof that the view-only role (D11) has zero
 * write ability. Rather than eyeballing every route file, this mounts the
 * *real* app (createApp(), Wave A) and every real router, enumerates every
 * registered non-GET route via Express's own route table (not text/regex
 * parsing — robust to multi-line route declarations), and fires each one as
 * an authenticated view-only user with a fresh ObjectId substituted for
 * every :param. A route must land in the allowlist (with a documented
 * reason) or return 401/403 — anything else fails the test, so a future
 * route added without a guard breaks CI instead of shipping quietly.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { generateAccessToken } from '../../services/jwtService';

import authRoutes from '../../routes/auth';
import projectRoutes from '../../routes/projects';
import groupRoutes from '../../routes/groups';
import applicationRoutes from '../../routes/applications';
import assessmentRoutes from '../../routes/assessments';
import submissionRoutes from '../../routes/submissions';
import groupSubmissionRoutes from '../../routes/groupSubmissions';
import studentEvaluationRoutes from '../../routes/studentEvaluations';
import adminRoutes from '../../routes/admin';
import meetingRoutes from '../../routes/meetings';
import windowRoutes from '../../routes/windows';
import userRoutes from '../../routes/users';
import controlRoutes from '../../routes/control';
import eligibilityRoutes from '../../routes/eligibility';
import feedbackRoutes from '../../routes/feedback';
import termRoutes from '../../routes/terms';
import applicationPhaseRoutes from '../../routes/applicationPhase';
import googleCalendarRoutes from '../../routes/googleCalendar';
import panelRoutes from '../../routes/panels';
import auditRoutes from '../../routes/audit';
import exportRoutes from '../../routes/exports';
import analyticsRoutes from '../../routes/analytics';

process.env.RESEND_API_KEY = '';

const MOUNTS: Array<[string, any]> = [
  ['/api/v1/auth', authRoutes], ['/api/v1/projects', projectRoutes], ['/api/v1/groups', groupRoutes],
  ['/api/v1/applications', applicationRoutes], ['/api/v1/assessments', assessmentRoutes],
  ['/api/v1/submissions', submissionRoutes], ['/api/v1/group-submissions', groupSubmissionRoutes],
  ['/api/v1/student-evaluations', studentEvaluationRoutes], ['/api/v1/admin', adminRoutes],
  ['/api/v1/meetings', meetingRoutes], ['/api/v1/windows', windowRoutes],
  ['/api/v1/users', userRoutes], ['/api/v1/control', controlRoutes], ['/api/v1/eligibility', eligibilityRoutes],
  ['/api/v1/feedback', feedbackRoutes], ['/api/v1/terms', termRoutes],
  ['/api/v1/application-phase', applicationPhaseRoutes], ['/api/v1/google-calendar', googleCalendarRoutes],
  ['/api/v1/panels', panelRoutes], ['/api/v1/audit', auditRoutes], ['/api/v1/exports', exportRoutes],
  ['/api/v1/analytics', analyticsRoutes],
];

/**
 * Routes a view-only user may legitimately reach without a role gate,
 * verified by manual review (see Wave D evidence in PHASE_STATUS.md). Keys
 * are `METHOD PREFIX+rawExpressPath` exactly as Express's own route table
 * reports them (so an unparameterized route's path is literally '/').
 *  - /auth/google, /auth/refresh, /auth/callback: unauthenticated by design
 *    — these ARE the login flow, so they run before any token exists.
 *  - logout, google-calendar connect/exchange/disconnect: session lifecycle
 *    and a user's own Calendar connection — self-scoped, not domain data.
 *  - feedback submission: deliberately open to every authenticated role
 *    (P0), self-scoped and already length/rate-capped.
 *  - the P3 join-request accept/decline/cancel routes have no explicit role
 *    gate; they rely on `decideJoinRequest`/`cancelJoinRequest` checking the
 *    caller is a consent party on that specific request. A view-only user
 *    can never legitimately be a consent party (no Enrollment/Group is ever
 *    created for that role — P1 eligibility upload never provisions one),
 *    so this is safe by data model today, not by an explicit gate — flagged
 *    here rather than silently relied upon; a future authorization change
 *    to those services should re-add an explicit guard.
 */
const ALLOWLIST = new Set<string>([
  'POST /api/v1/auth/google',
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/callback',
  'POST /api/v1/auth/logout',
  'POST /api/v1/google-calendar/exchange',
  'DELETE /api/v1/google-calendar/disconnect',
  'POST /api/v1/feedback/',
  'POST /api/v1/application-phase/join-requests/:id/accept',
  'POST /api/v1/application-phase/join-requests/:id/decline',
  'POST /api/v1/application-phase/join-requests/:id/cancel',
]);

describe('P8 Wave D — view-only zero-write guard', () => {
  const app = createApp();
  let token: string;

  beforeAll(async () => {
    await connectDatabase();
    await User.deleteMany({ email: 'view-only-guard-test@srmap.edu.in' });
    const viewOnly = await User.create({
      name: 'View Only Guard Test', email: 'view-only-guard-test@srmap.edu.in',
      googleId: 'g-vo-guard-test', role: 'view-only',
    });
    token = generateAccessToken({ userId: viewOnly._id.toString(), email: viewOnly.email, name: viewOnly.name, role: 'view-only' as any });
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('every non-GET route rejects a view-only actor unless explicitly allowlisted', async () => {
    const failures: string[] = [];
    let checked = 0;

    for (const [prefix, router] of MOUNTS) {
      for (const layer of router.stack) {
        if (!layer.route) continue;
        const rawPath: string = layer.route.path;
        const methods = Object.keys(layer.route.methods).filter((m: string) => m !== '_all' && m !== 'get');

        for (const method of methods) {
          const routeKey = `${method.toUpperCase()} ${prefix}${rawPath}`;
          if (ALLOWLIST.has(routeKey)) continue;

          const concretePath = rawPath.replace(/:[a-zA-Z0-9]+/g, () => new mongoose.Types.ObjectId().toString());
          const fullPath = `${prefix}${concretePath === '/' ? '' : concretePath}`;
          checked++;

          const res = await (request(app) as any)[method](fullPath).set('Authorization', `Bearer ${token}`).send({});
          if (res.status !== 401 && res.status !== 403) {
            failures.push(`${routeKey} -> ${res.status} (expected 401/403 or an allowlist entry)`);
          }
        }
      }
    }

    expect(checked).toBeGreaterThan(50); // sanity: the enumeration actually found the route surface
    expect(failures).toEqual([]);
  }, 60000);

  it('view-only cannot edit its own profile (D11 applies even to self-scoped fields)', async () => {
    const patchRes = await request(app).patch('/api/v1/users/me').set('Authorization', `Bearer ${token}`).send({ name: 'Hacked Name' });
    expect(patchRes.status).toBe(403);
    expect(patchRes.body.error.code).toBe('VIEW_ONLY_READ_ONLY');

    const putRes = await request(app).put('/api/v1/users/name').set('Authorization', `Bearer ${token}`).send({ name: 'Hacked Name' });
    expect(putRes.status).toBe(403);
    expect(putRes.body.error.code).toBe('VIEW_ONLY_READ_ONLY');
  });

  it('view-only can still read (GET routes are unaffected)', async () => {
    const res = await request(app).get('/api/v1/projects').set('Authorization', `Bearer ${token}`);
    expect(res.status).not.toBe(403);
  });
});
