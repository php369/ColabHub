/**
 * G11: the view-only role's three new dedicated pages (student/faculty
 * performance, mark distribution) all call the same `requireTrackInInstitute`
 * -guarded routes G8 already built (analytics.ts). This is the route-level
 * proof that a view-only session actually reaches real 200s for its own
 * institute's tracks and 404s for another institute's — not just that the
 * guard exists in isolation (instituteScopeGuard has no dedicated unit test
 * of its own; it's only exercised via routes like this one and G8/G10's
 * panels/projects tests). Also guards against the specific regression class
 * the advisor flagged while reviewing G11: if `req.user.instituteId` were
 * ever unpopulated for a view-only session, every one of these routes would
 * silently 404 on every track, and none of the existing tests
 * (viewOnlyGuard.test.ts only asserts non-403 on /projects; the G11 service-
 * level term-comparison test calls the service directly, bypassing auth)
 * would catch it.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { generateAccessToken } from '../../services/jwtService';
import { createTerm, addTrack } from '../../services/termPlanService';

const MINIMAL_DOM = {
  components: [{ key: 'c1', name: 'C1', kind: 'internal' as const, conductedMarks: 100, convertedWeight: 100, order: 1 }],
  gradingMode: 'internal-only' as const,
};

describe('G11 — view-only analytics route scoping', () => {
  const app = createApp();
  let instituteA: mongoose.Types.ObjectId;
  let instituteB: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    const [a, b] = await Institute.create([
      { name: 'G11 Route Test University A', status: 'active', emailDomains: [`g11ra-${Date.now()}.example`], timezone: 'Asia/Kolkata' },
      { name: 'G11 Route Test University B', status: 'active', emailDomains: [`g11rb-${Date.now()}.example`], timezone: 'Asia/Kolkata' },
    ]);
    instituteA = a._id;
    instituteB = b._id;
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
  });

  it('scopes student/faculty-performance and mark-distribution to the view-only caller\'s own institute', async () => {
    const viewOnly = await User.create({
      name: 'G11 View Only', email: `g11-vo-${Date.now()}@srmap.edu.in`,
      googleId: `g-g11-vo-${Date.now()}`, role: 'view-only', instituteId: instituteA,
    });
    const token = generateAccessToken({ userId: viewOnly._id.toString(), email: viewOnly.email, name: viewOnly.name, role: 'view-only' as any });

    const projectTypeA = await mongoose.model('ProjectType').create({ instituteId: instituteA, code: `G11RA${Date.now()}`.slice(0, 20), label: 'A Type' });
    const termA = await createTerm({
      academicYear: '2026-27', name: `G11 Route Term A ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), instituteId: instituteA.toString(),
    });
    const trackA = await addTrack(termA._id.toString(), { projectTypeId: projectTypeA._id.toString(), dom: MINIMAL_DOM as any });

    const projectTypeB = await mongoose.model('ProjectType').create({ instituteId: instituteB, code: `G11RB${Date.now()}`.slice(0, 20), label: 'B Type' });
    const termB = await createTerm({
      academicYear: '2026-27', name: `G11 Route Term B ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), instituteId: instituteB.toString(),
    });
    const trackB = await addTrack(termB._id.toString(), { projectTypeId: projectTypeB._id.toString(), dom: MINIMAL_DOM as any });

    for (const path of ['student-performance', 'faculty-performance']) {
      const ownRes = await request(app).get(`/api/v1/analytics/tracks/${trackA._id}/${path}`).set('Authorization', `Bearer ${token}`);
      expect(ownRes.status).toBe(200);

      const otherRes = await request(app).get(`/api/v1/analytics/tracks/${trackB._id}/${path}`).set('Authorization', `Bearer ${token}`);
      expect(otherRes.status).toBe(404);
    }

    const ownDist = await request(app).get(`/api/v1/analytics/tracks/${trackA._id}/mark-distribution`).query({ componentKey: 'c1' }).set('Authorization', `Bearer ${token}`);
    expect(ownDist.status).toBe(200);

    const otherDist = await request(app).get(`/api/v1/analytics/tracks/${trackB._id}/mark-distribution`).query({ componentKey: 'c1' }).set('Authorization', `Bearer ${token}`);
    expect(otherDist.status).toBe(404);
  });
});
