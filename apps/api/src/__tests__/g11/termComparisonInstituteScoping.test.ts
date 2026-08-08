/**
 * G11 (docs/plan/GENERALIZATION_PLAN.md): while building the view-only
 * role's dedicated Mark Distribution page, discovered getTermComparison
 * (analyticsService.ts) had no institute scoping at all — ProjectType is a
 * shared, globally-coded lookup with no instituteId of its own, so two
 * institutes' tracks referencing the same projectTypeId would blend into
 * one comparison. Locks in the fix: instituteId, when passed, restricts the
 * comparison to that institute's own tracks; omitted (admin, GD8) sees both.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { getTermComparison } from '../../services/analyticsService';
import { createTerm, addTrack } from '../../services/termPlanService';

const MINIMAL_DOM = {
  components: [{ key: 'c1', name: 'C1', kind: 'internal' as const, conductedMarks: 100, convertedWeight: 100, order: 1 }],
  gradingMode: 'internal-only' as const,
};

describe('G11 — getTermComparison institute scoping', () => {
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
      { name: 'G11 Test University A', status: 'active', emailDomains: [`g11a-${Date.now()}.example`], timezone: 'Asia/Kolkata' },
      { name: 'G11 Test University B', status: 'active', emailDomains: [`g11b-${Date.now()}.example`], timezone: 'Asia/Kolkata' },
    ]);
    instituteA = a._id;
    instituteB = b._id;
  });

  afterEach(async () => {
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
  });

  it('restricts the comparison to the given institute even when a shared ProjectType spans two institutes', async () => {
    const sharedProjectType = await mongoose.model('ProjectType').create({ code: `G11S${Date.now()}`.slice(0, 20), label: 'Shared Type' });

    const termA = await createTerm({
      academicYear: '2026-27', name: `G11 Term A ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), instituteId: instituteA.toString(),
    });
    const trackA = await addTrack(termA._id.toString(), { projectTypeId: sharedProjectType._id.toString(), dom: MINIMAL_DOM as any });

    const termB = await createTerm({
      academicYear: '2026-27', name: `G11 Term B ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), instituteId: instituteB.toString(),
    });
    const trackB = await addTrack(termB._id.toString(), { projectTypeId: sharedProjectType._id.toString(), dom: MINIMAL_DOM as any });

    const scopedToA = await getTermComparison(sharedProjectType._id.toString(), instituteA.toString());
    expect(scopedToA.map(r => r.trackId)).toEqual([trackA._id.toString()]);

    const scopedToB = await getTermComparison(sharedProjectType._id.toString(), instituteB.toString());
    expect(scopedToB.map(r => r.trackId)).toEqual([trackB._id.toString()]);

    const unscoped = await getTermComparison(sharedProjectType._id.toString());
    const unscopedTrackIds = unscoped.map(r => r.trackId).sort();
    expect(unscopedTrackIds).toEqual([trackA._id.toString(), trackB._id.toString()].sort());
  });
});
