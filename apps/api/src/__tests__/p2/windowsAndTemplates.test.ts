/**
 * Phase 2 backend coverage: the two pieces of server logic P2 actually added
 * (the `templates` field on TrackInput, previously accepted by the service but
 * rejected by the route-level zod schema) plus a direct check of the phase's
 * own verification scenario — a 2-internal-component, no-external track.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { ProjectType } from '../../models/ProjectType';
import { Term } from '../../models/Term';
import { TermTrack } from '../../models/TermTrack';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import {
  createTerm,
  addTrack,
  updateTrack,
  finalizeTrack,
  archiveTerm,
  getTermWithTracks,
} from '../../services/termPlanService';

let seq = 0;

async function seedTermAndProjectType() {
  const projectType = await ProjectType.create({ code: `PT${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
  const term = await createTerm({
    academicYear: '2026-27',
    name: `Term-${++seq}`,
    sequence: 1,
    startDate: new Date('2026-07-01'),
    endDate: new Date('2026-12-15'),
  });
  return { projectType, term };
}

describe('P2 config-driven windows & wizard support', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      SystemConfig.deleteMany({}),
      ProjectType.deleteMany({}),
      Term.deleteMany({}),
      TermTrack.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({
      instituteName: 'Test University',
      allowedEmailDomains: ['srmap.edu.in'],
      allowlistEmails: [],
    });
    invalidateSystemConfigCache();
  });

  it('P2 verification scenario: a 2-internal-component track (no external) finalizes with exactly 2 components and no external component', async () => {
    const { projectType, term } = await seedTermAndProjectType();
    const track = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: {
        components: [
          { key: 'review-1', name: 'Review-1', kind: 'internal', conductedMarks: 50, convertedWeight: 50, order: 1 },
          { key: 'review-2', name: 'Review-2', kind: 'internal', conductedMarks: 50, convertedWeight: 50, order: 2 },
        ],
        gradingMode: 'internal-only',
      } as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
    });

    expect(track.dom.components).toHaveLength(2);
    expect(track.dom.components.every(c => c.kind === 'internal')).toBe(true);
    expect(track.dom.gradingMode).toBe('internal-only');

    const finalized = await finalizeTrack(track._id.toString());
    expect(finalized.domLocked).toBe(true);
    expect(finalized.status).toBe('finalized');
    // Windows for this track (P2's wizards) would render exactly one submission+assessment
    // step per component — i.e. 2 — plus proposal/application/grade_release, no external step.
    expect(finalized.dom.components.map(c => c.key).sort()).toEqual(['review-1', 'review-2']);
  });

  it('accepts and persists MoM/report template field-specs via updateTrack (the P2 template-stub gap)', async () => {
    const { projectType, term } = await seedTermAndProjectType();
    const track = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: { components: [], gradingMode: 'internal-only' } as any,
    });
    expect(track.templates).toEqual({});

    const updated = await updateTrack(track._id.toString(), {
      templates: {
        mom: { fields: [{ key: 'agenda', label: 'Meeting Agenda', required: true, maxChars: 500 }] },
        report: { fields: [{ key: 'summary', label: 'Summary', minChars: 50 }] },
      } as any,
    });

    expect(updated.templates.mom?.fields).toEqual([
      expect.objectContaining({ key: 'agenda', label: 'Meeting Agenda', required: true, maxChars: 500 }),
    ]);
    expect(updated.templates.report?.fields).toEqual([
      expect.objectContaining({ key: 'summary', label: 'Summary', minChars: 50 }),
    ]);
  });

  it('templates remain editable after the DOM locks (not part of the D4-frozen path)', async () => {
    const { projectType, term } = await seedTermAndProjectType();
    const track = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: {
        components: [{ key: 'c1', name: 'C1', kind: 'internal', conductedMarks: 100, convertedWeight: 100, order: 1 }],
        gradingMode: 'internal-only',
      } as any,
    });
    await finalizeTrack(track._id.toString());

    const updated = await updateTrack(track._id.toString(), {
      templates: { mom: { templateUrl: 'https://example.test/mom.tex', fields: [] } } as any,
    });
    expect(updated.templates.mom?.templateUrl).toBe('https://example.test/mom.tex');
    expect(updated.domLocked).toBe(true);
  });

  it('archiving a term cascades to its tracks while keeping the full config readable (past-term browser data path)', async () => {
    const { projectType, term } = await seedTermAndProjectType();
    await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: {
        components: [{ key: 'c1', name: 'C1', kind: 'internal', conductedMarks: 100, convertedWeight: 100, order: 1 }],
        gradingMode: 'internal-only',
      } as any,
      groupRules: { allowSolo: false, minSize: 2, maxSize: 4, maxGroupsPerFaculty: 5, maxApplicationsPerStudent: 2 },
    });

    await archiveTerm(term._id.toString());

    const { term: archivedTerm, tracks } = await getTermWithTracks(term._id.toString());
    expect(archivedTerm.status).toBe('archived');
    expect(tracks).toHaveLength(1);
    expect(tracks[0].status).toBe('archived');
    expect(tracks[0].groupRules.minSize).toBe(2);
    expect(tracks[0].dom.components).toHaveLength(1);
  });
});
