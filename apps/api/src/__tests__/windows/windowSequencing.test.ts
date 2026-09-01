/**
 * Phase 1 — window sequencing enforcement.
 *
 * Proves the two invariants the home-page phase block depends on:
 *   1. one window per (track, windowType, componentKey)
 *   2. no two windows on a track overlap, regardless of type/component
 *
 * plus the end-now / reopen actions and the `previousRuns` history they
 * produce. Covers both write-path families (`/control/windows` and `/windows`),
 * since enforcement lives in one shared validator rather than per route.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { Term } from '../../models/Term';
import { TermTrack } from '../../models/TermTrack';
import { Window } from '../../models/Window';
import { ProjectType } from '../../models/ProjectType';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

const DOM = {
  components: [
    { key: 'cla-1', name: 'CLA-1', kind: 'internal' as const, conductedMarks: 50, convertedWeight: 50, order: 1 },
    { key: 'cla-2', name: 'CLA-2', kind: 'internal' as const, conductedMarks: 50, convertedWeight: 50, order: 2 },
  ],
  gradingMode: 'internal-only' as const,
};

/** Days from now, as a Date. */
const day = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

describe('Phase 1 — window sequencing', () => {
  const app = createApp();
  let trackId: mongoose.Types.ObjectId;
  let termId: mongoose.Types.ObjectId;
  let instituteId: mongoose.Types.ObjectId;
  let projectTypeId: mongoose.Types.ObjectId;
  let coordinatorToken: string;
  let coordinatorId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  // Every suite shares one in-memory database, so cleanup is scoped to the
  // fixtures this file creates — a blanket deleteMany({}) wipes the globally
  // seeded Institute and whatever another suite is mid-way through.
  afterEach(async () => {
    await Promise.all([
      Window.deleteMany({ trackId }),
      TermTrack.deleteMany({ _id: trackId }),
      Term.deleteMany({ _id: termId }),
      User.deleteMany({ instituteId }),
      ProjectType.deleteMany({ _id: projectTypeId }),
      SystemConfig.deleteMany({ instituteId }),
      Institute.deleteMany({ _id: instituteId }),
    ]);
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
  });

  beforeEach(async () => {
    const domain = `win-${Date.now()}.example`;
    const institute = await Institute.create({
      name: `Window Test University ${Date.now()}`,
      status: 'active',
      emailDomains: [domain],
      timezone: 'Asia/Kolkata',
    });
    instituteId = institute._id;
    // User.email validates against the institute's effective SystemConfig.
    await SystemConfig.create({
      instituteId: institute._id,
      instituteName: institute.name,
      allowedEmailDomains: [domain],
    });
    invalidateInstituteCache();
    invalidateSystemConfigCache(institute._id);

    // ProjectType is institute-scoped; this suite runs alongside the globally
    // seeded Institute so getSoleInstitute() can't self-heal — pass instituteId
    // explicitly. code stays per-run unique + cleanup keys off the id anyway.
    const projectType = await ProjectType.create({
      instituteId: institute._id, code: `TRK${Date.now()}`.slice(0, 20), label: 'Track',
    });
    projectTypeId = projectType._id;

    const term = await Term.create({
      instituteId: institute._id,
      academicYear: '2026-27',
      name: 'Odd',
      sequence: 1,
      status: 'active',
      startDate: day(-30),
      endDate: day(200),
    });
    termId = term._id;

    const track = await TermTrack.create({
      termId: term._id,
      projectTypeId: projectType._id,
      dom: DOM,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 4, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
      projectIdPattern: '{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}',
      status: 'finalized',
    });
    trackId = track._id;

    const coordinator = await User.create({
      name: 'Coordinator',
      email: `coord@${domain}`,
      googleId: `g-coord-${Date.now()}`,
      role: 'faculty',
      isCoordinator: true,
      instituteId: institute._id,
    });
    coordinatorId = coordinator._id;
    coordinatorToken = generateAccessToken({
      userId: coordinator._id.toString(),
      email: coordinator.email,
      name: coordinator.name || '',
      role: 'coordinator',
    });
  });

  const createWindowDirect = (overrides: Partial<any> = {}) =>
    Window.create({
      windowType: 'proposal',
      termId,
      trackId,
      startDate: day(1),
      endDate: day(5),
      createdBy: coordinatorId,
      ...overrides,
    });

  const postWindow = (body: Record<string, unknown>) =>
    request(app)
      .post('/api/v1/control/windows')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ trackId: trackId.toString(), ...body });

  describe('invariant 1 — one window per (track, type, component)', () => {
    it('rejects a second proposal window on the same track', async () => {
      await createWindowDirect({ windowType: 'proposal', startDate: day(1), endDate: day(5) });

      const res = await postWindow({
        windowType: 'proposal', startDate: day(10), endDate: day(15),
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('WINDOW_ALREADY_EXISTS');
    });

    it('allows the same window type on a different component', async () => {
      await createWindowDirect({
        windowType: 'submission', componentKey: 'cla-1', startDate: day(1), endDate: day(5),
      });

      const res = await postWindow({
        windowType: 'submission', componentKey: 'cla-2', startDate: day(10), endDate: day(15),
      });

      expect(res.status).toBe(201);
    });
  });

  describe('invariant 2 — no overlap on a track, across types', () => {
    it('rejects a submission window overlapping an assessment window of another component', async () => {
      // The exact gap the old same-type-only check let through.
      await createWindowDirect({
        windowType: 'assessment', componentKey: 'cla-1', startDate: day(10), endDate: day(20),
      });

      const res = await postWindow({
        windowType: 'submission', componentKey: 'cla-2', startDate: day(15), endDate: day(25),
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('WINDOW_OVERLAP');
      // The message must tell the coordinator the actual boundary, not just "overlap".
      expect(res.body.error.message).toMatch(/CLA-1 Assessment/);
      expect(res.body.error.details.earliestPermittedStart).toBeDefined();
    });

    it('allows a window that starts exactly when the previous one ends', async () => {
      const boundary = day(10);
      await createWindowDirect({ windowType: 'proposal', startDate: day(5), endDate: boundary });

      const res = await postWindow({
        windowType: 'application', startDate: boundary, endDate: day(15),
      });

      expect(res.status).toBe(201);
    });

    it('rejects an edit that drags a window onto another one', async () => {
      const proposal = await createWindowDirect({ windowType: 'proposal', startDate: day(1), endDate: day(5) });
      await createWindowDirect({ windowType: 'application', startDate: day(10), endDate: day(20) });

      const res = await request(app)
        .put(`/api/v1/control/windows/${proposal._id}`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ endDate: day(12) });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('WINDOW_OVERLAP');
    });
  });

  describe('PUT /windows/:id no longer bypasses model validation', () => {
    it('rejects an end-before-start edit that the findByIdAndUpdate path used to persist', async () => {
      const window = await createWindowDirect({ startDate: day(5), endDate: day(10) });

      const res = await request(app)
        .put(`/api/v1/windows/${window._id}`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ startDate: day(10), endDate: day(5) });

      expect(res.status).toBeGreaterThanOrEqual(400);
      const reloaded = await Window.findById(window._id);
      expect(reloaded!.endDate.getTime()).toBeGreaterThan(reloaded!.startDate.getTime());
    });
  });

  describe('end now', () => {
    it('ends an open window immediately', async () => {
      const window = await createWindowDirect({ startDate: day(-1), endDate: day(5) });

      const res = await request(app)
        .post(`/api/v1/control/windows/${window._id}/end`)
        .set('Authorization', `Bearer ${coordinatorToken}`);

      expect(res.status).toBe(200);
      const reloaded = await Window.findById(window._id);
      // Deliberately not asserting `isActive`: the flag is computed boundary-
      // inclusively (now <= endDate), so it is still true for the instant the
      // window ends, and it is a denormalized cache the codebase never trusts
      // for correctness anyway — dates are the source of truth.
      expect(reloaded!.endDate.getTime()).toBeLessThanOrEqual(Date.now());
    });

    it('frees the track so a previously closed window can be reopened', async () => {
      // The whole point of end-now: unblock a reopen mid-term.
      const closed = await createWindowDirect({
        windowType: 'submission', componentKey: 'cla-1', startDate: day(-10), endDate: day(-5),
      });
      const open = await createWindowDirect({
        windowType: 'assessment', componentKey: 'cla-1', startDate: day(-1), endDate: day(5),
      });

      const blocked = await request(app)
        .post(`/api/v1/control/windows/${closed._id}/reopen`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ endDate: day(3) });
      expect(blocked.status).toBe(409);

      await request(app)
        .post(`/api/v1/control/windows/${open._id}/end`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .expect(200);

      const reopened = await request(app)
        .post(`/api/v1/control/windows/${closed._id}/reopen`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ endDate: day(3) });

      expect(reopened.status).toBe(200);
      const reloaded = await Window.findById(closed._id);
      expect(reloaded!.previousRuns).toHaveLength(1);
    });

    it('refuses to end a window that has not started', async () => {
      const window = await createWindowDirect({ startDate: day(5), endDate: day(10) });

      const res = await request(app)
        .post(`/api/v1/control/windows/${window._id}/end`)
        .set('Authorization', `Bearer ${coordinatorToken}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('WINDOW_NOT_STARTED');
    });
  });

  describe('reopen', () => {
    it('archives the finished run and starts a new one', async () => {
      const window = await createWindowDirect({
        windowType: 'submission', componentKey: 'cla-1', startDate: day(-10), endDate: day(-5),
      });
      const originalStart = window.startDate.getTime();
      const originalEnd = window.endDate.getTime();

      const res = await request(app)
        .post(`/api/v1/control/windows/${window._id}/reopen`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ endDate: day(3) });

      expect(res.status).toBe(200);
      const reloaded = await Window.findById(window._id);

      // Run 1 is preserved verbatim...
      expect(reloaded!.previousRuns).toHaveLength(1);
      expect(reloaded!.previousRuns![0].startDate.getTime()).toBe(originalStart);
      expect(reloaded!.previousRuns![0].endDate.getTime()).toBe(originalEnd);

      // ...and run 2 is open right now.
      expect(reloaded!.startDate.getTime()).toBeGreaterThan(originalEnd);
      expect(reloaded!.startDate.getTime()).toBeLessThanOrEqual(Date.now());
      expect(reloaded!.endDate.getTime()).toBeGreaterThan(Date.now());
      expect(reloaded!.isActive).toBe(true);
    });

    it('refuses while another window on the track is open, naming it', async () => {
      const closed = await createWindowDirect({
        windowType: 'submission', componentKey: 'cla-1', startDate: day(-10), endDate: day(-5),
      });
      await createWindowDirect({
        windowType: 'assessment', componentKey: 'cla-1', startDate: day(-1), endDate: day(5),
      });

      const res = await request(app)
        .post(`/api/v1/control/windows/${closed._id}/reopen`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ endDate: day(3) });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ANOTHER_WINDOW_OPEN');
      expect(res.body.error.message).toMatch(/CLA-1 Assessment/);
    });

    it('refuses when the new run would collide with a future window, naming the limit', async () => {
      const closed = await createWindowDirect({
        windowType: 'submission', componentKey: 'cla-1', startDate: day(-10), endDate: day(-5),
      });
      await createWindowDirect({
        windowType: 'submission', componentKey: 'cla-2', startDate: day(2), endDate: day(8),
      });

      const res = await request(app)
        .post(`/api/v1/control/windows/${closed._id}/reopen`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ endDate: day(5) });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('WINDOW_OVERLAP');
      expect(res.body.error.details.latestPermittedEnd).toBeDefined();
    });

    it('refuses to reopen a window that is still open', async () => {
      const window = await createWindowDirect({ startDate: day(-1), endDate: day(5) });

      const res = await request(app)
        .post(`/api/v1/control/windows/${window._id}/reopen`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ endDate: day(10) });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('WINDOW_NOT_CLOSED');
    });

    it('editing an ended window corrects it in place without archiving a run', async () => {
      const window = await createWindowDirect({ startDate: day(-10), endDate: day(-5) });

      const res = await request(app)
        .put(`/api/v1/control/windows/${window._id}`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ endDate: day(-4) });

      expect(res.status).toBe(200);
      const reloaded = await Window.findById(window._id);
      expect(reloaded!.previousRuns ?? []).toHaveLength(0);
    });
  });
});
