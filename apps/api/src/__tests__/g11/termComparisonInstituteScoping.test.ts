/**
 * G11 (docs/plan/GENERALIZATION_PLAN.md): while building the view-only role's
 * dedicated Mark Distribution page, discovered getTermComparison
 * (analyticsService.ts) had no institute scoping at all.
 *
 * ProjectType later became institute-scoped (models/ProjectType.ts) — `code` is
 * unique per institute, not globally — so the original "one shared row spans two
 * institutes" scenario is now impossible by construction. This asserts the
 * remaining guarantee: two institutes each defining a project type with the SAME
 * CODE stay completely separate in the comparison, and a projectTypeId scoped to
 * a foreign institute returns nothing.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { ProjectType } from '../../models/ProjectType';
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
    await ProjectType.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
  });

  it('keeps two institutes\' same-coded project types fully separate', async () => {
    const code = `SHARED${Date.now()}`.slice(0, 20);
    const typeA = await ProjectType.create({ instituteId: instituteA, code, label: 'Type A' });
    const typeB = await ProjectType.create({ instituteId: instituteB, code, label: 'Type B' });

    const termA = await createTerm({
      academicYear: '2026-27', name: `G11 Term A ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), instituteId: instituteA.toString(),
    });
    const trackA = await addTrack(termA._id.toString(), { projectTypeId: typeA._id.toString(), dom: MINIMAL_DOM as any });

    const termB = await createTerm({
      academicYear: '2026-27', name: `G11 Term B ${Date.now()}`, sequence: 1,
      startDate: new Date('2026-08-01'), endDate: new Date('2026-12-31'), instituteId: instituteB.toString(),
    });
    const trackB = await addTrack(termB._id.toString(), { projectTypeId: typeB._id.toString(), dom: MINIMAL_DOM as any });

    // Each institute's own type only ever sees its own tracks.
    const forA = await getTermComparison(typeA._id.toString(), instituteA.toString());
    expect(forA.map(r => r.trackId)).toEqual([trackA._id.toString()]);

    const forB = await getTermComparison(typeB._id.toString(), instituteB.toString());
    expect(forB.map(r => r.trackId)).toEqual([trackB._id.toString()]);

    // A type scoped to the other institute yields nothing — no cross-tenant blend.
    const crossed = await getTermComparison(typeA._id.toString(), instituteB.toString());
    expect(crossed).toEqual([]);
  });
});
