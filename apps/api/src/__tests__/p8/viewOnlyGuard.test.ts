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
import fs from 'fs';
import path from 'path';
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
import performanceRoutes from '../../routes/performance';
import statusRoutes from '../../routes/status';
import meetingRoutes from '../../routes/meetings';
import windowRoutes from '../../routes/windows';
import fileRoutes from '../../routes/files';
import userRoutes from '../../routes/users';
import controlRoutes from '../../routes/control';
import eligibilityRoutes from '../../routes/eligibility';
import feedbackRoutes from '../../routes/feedback';
import publicRoutes from '../../routes/public';
import termRoutes from '../../routes/terms';
import applicationPhaseRoutes from '../../routes/applicationPhase';
import googleCalendarRoutes from '../../routes/googleCalendar';
import panelRoutes from '../../routes/panels';
import auditRoutes from '../../routes/audit';
import exportRoutes from '../../routes/exports';
import analyticsRoutes from '../../routes/analytics';
import viewOnlyRoutes from '../../routes/viewOnly';
import notificationRoutes from '../../routes/notifications';

process.env.RESEND_API_KEY = '';

// Every prefix here must have a matching app.use(`${API_PREFIX}/<slug>`, ...)
// mount in routes/index.ts — the completeness test below verifies that
// automatically by reading the source, so this list can't silently drift
// out of sync with a newly-added router the way it already once did
// (Wave E's notifications router shipped in the same phase as this test
// and was not added here until the advisor caught it in review).
const MOUNTS: Array<[string, any]> = [
  ['/api/v1/auth', authRoutes], ['/api/v1/projects', projectRoutes], ['/api/v1/groups', groupRoutes],
  ['/api/v1/applications', applicationRoutes], ['/api/v1/assessments', assessmentRoutes],
  ['/api/v1/submissions', submissionRoutes], ['/api/v1/group-submissions', groupSubmissionRoutes],
  ['/api/v1/student-evaluations', studentEvaluationRoutes], ['/api/v1/admin', adminRoutes],
  ['/api/v1/performance', performanceRoutes], ['/api/v1/status', statusRoutes],
  ['/api/v1/meetings', meetingRoutes], ['/api/v1/windows', windowRoutes], ['/api/v1/files', fileRoutes],
  ['/api/v1/users', userRoutes], ['/api/v1/control', controlRoutes], ['/api/v1/eligibility', eligibilityRoutes],
  ['/api/v1/feedback', feedbackRoutes], ['/api/v1/public', publicRoutes], ['/api/v1/terms', termRoutes],
  ['/api/v1/application-phase', applicationPhaseRoutes], ['/api/v1/google-calendar', googleCalendarRoutes],
  ['/api/v1/panels', panelRoutes], ['/api/v1/audit', auditRoutes], ['/api/v1/exports', exportRoutes],
  ['/api/v1/analytics', analyticsRoutes], ['/api/v1/view-only', viewOnlyRoutes],
  ['/api/v1/notifications', notificationRoutes],
];

/**
 * Self-verifying completeness: parses routes/index.ts's own source for
 * every `app.use(\`${API_PREFIX}/slug\`, someRouter)` mount and asserts its
 * prefix is covered by MOUNTS above. Deliberately excludes the debug-only
 * mount (dev-environment-gated, not present in production) and the health
 * checkpoint (mounted at bare '/health', not under API_PREFIX, and is
 * GET-only by construction). Catches exactly the class of bug the advisor
 * found: a new router added to routes/index.ts without a matching entry
 * here, which would otherwise make "checked > N" look reassuring while
 * silently skipping the new router's routes entirely.
 */
function getMountedApiPrefixes(): string[] {
  const source = fs.readFileSync(path.join(__dirname, '../../routes/index.ts'), 'utf-8');
  const matches = [...source.matchAll(/app\.use\(`\$\{API_PREFIX\}(\/[a-z-]+)`/g)];
  const prefixes = matches.map((m) => `/api/v1${m[1]}`);
  return [...new Set(prefixes)].filter((p) => p !== '/api/v1/debug');
}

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
 *  - the notification-center mutations (mark-read/mark-all-read/clear) are
 *    self-scoped to the caller's own Notification rows (Wave E) — a
 *    view-only user still needs to be able to manage their own bell/inbox
 *    state, same as every other role. This is the same self-scoped-state
 *    carve-out the audit safety net already codifies for this exact path
 *    prefix (middleware/auditSafetyNet.ts's EXEMPT_PATH_PATTERNS).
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
  'PATCH /api/v1/notifications/:id/read',
  'PATCH /api/v1/notifications/read-all',
  'DELETE /api/v1/notifications/',
  'POST /api/v1/notifications/stream-token',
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

  it('MOUNTS covers every API_PREFIX router actually mounted in routes/index.ts', () => {
    const mountedPrefixes = getMountedApiPrefixes();
    const coveredPrefixes = new Set(MOUNTS.map(([prefix]) => prefix));
    const uncovered = mountedPrefixes.filter((p) => !coveredPrefixes.has(p));
    expect(uncovered).toEqual([]); // a router added to index.ts without a MOUNTS entry fails here, not silently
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
