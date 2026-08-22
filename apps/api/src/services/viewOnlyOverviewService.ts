import mongoose from 'mongoose';
import { User } from '../models/User';
import { Project } from '../models/Project';
import { Group } from '../models/Group';
import { Window } from '../models/Window';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { StudentEvaluation } from '../models/StudentEvaluation';
import { getTermIdsForInstitute } from './instituteService';

/** Mongoose casts strings in find/countDocuments but NOT in aggregate $match. */
function instituteScope(instituteId?: string): Record<string, unknown> {
  if (!instituteId) return {};
  return { instituteId: new mongoose.Types.ObjectId(instituteId) };
}

function termScope(termIds?: string[]): Record<string, unknown> {
  if (!termIds?.length) return {};
  return { termId: { $in: termIds.map((id) => new mongoose.Types.ObjectId(id)) } };
}

/**
 * Institute-wide read-only overview (D11, P8) — the data source for the
 * view-only dashboard. Real aggregate counts (not the stale placeholder
 * zeros in adminService.getSystemStats), scoped to nothing but counts and
 * labels — no PII, no SystemConfig secrets.
 *
 * G10/G11: `instituteId` is optional so this stays reusable —
 * Master Control's GroupsModule (admin, `?instituteId=` from the picker,
 * `undefined` = every institute) and the view-only dashboard itself (G11:
 * always that user's own institute, never `undefined` — a view-only account
 * belongs to exactly one institute, GD-scoped). `User`/`Project`/`Group`
 * carry a real `instituteId` (G1); `Window`/`StudentEvaluation` don't, so
 * those go through `termId` against the institute's own terms instead —
 * same split G8's `/control/stats` uses.
 */
export interface ViewOnlyOverview {
  users: { total: number; byRole: Record<string, number> };
  projects: { total: number; byStatus: Record<string, number> };
  groups: { total: number };
  activeWindows: number;
  activeTerm: { termId: string; academicYear: string; name: string; tracks: Array<{ trackId: string; label: string }> } | null;
  evaluations: { total: number; published: number };
}

export async function getViewOnlyOverview(instituteId?: string): Promise<ViewOnlyOverview> {
  const institutePart = instituteScope(instituteId);
  const userQuery = institutePart;
  const projectQuery = institutePart;
  const groupQuery = institutePart;
  const activeTermQuery = instituteId
    ? { status: 'active', ...institutePart }
    : { status: 'active' };

  const termIds = instituteId ? await getTermIdsForInstitute(instituteId) : undefined;
  const termPart = termScope(termIds);
  const windowQuery: Record<string, unknown> = { isActive: true, ...termPart };
  const evaluationQuery = termPart;

  const [usersByRole, projectsByStatus, groupCount, activeWindowCount, activeTerm, evaluationTotal, evaluationPublished] = await Promise.all([
    User.aggregate([{ $match: userQuery }, { $group: { _id: '$role', count: { $sum: 1 } } }]),
    Project.aggregate([{ $match: projectQuery }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Group.countDocuments(groupQuery),
    Window.countDocuments(windowQuery),
    Term.findOne(activeTermQuery).lean(),
    StudentEvaluation.countDocuments(evaluationQuery),
    StudentEvaluation.countDocuments({ ...evaluationQuery, isPublished: true }),
  ]);

  let activeTermPayload: ViewOnlyOverview['activeTerm'] = null;
  if (activeTerm) {
    const tracks = await TermTrack.find({ termId: activeTerm._id, status: 'finalized' })
      .populate('projectTypeId', 'label')
      .lean();
    activeTermPayload = {
      termId: activeTerm._id.toString(),
      academicYear: activeTerm.academicYear,
      name: activeTerm.name,
      tracks: tracks.map((t: any) => ({
        trackId: t._id.toString(),
        label: t.projectTypeId?.label ?? 'Unknown',
      })),
    };
  }

  return {
    users: {
      total: usersByRole.reduce((sum: number, r: any) => sum + r.count, 0),
      byRole: usersByRole.reduce((acc: Record<string, number>, r: any) => { acc[r._id] = r.count; return acc; }, {}),
    },
    projects: {
      total: projectsByStatus.reduce((sum: number, p: any) => sum + p.count, 0),
      byStatus: projectsByStatus.reduce((acc: Record<string, number>, p: any) => { acc[p._id] = p.count; return acc; }, {}),
    },
    groups: { total: groupCount },
    activeWindows: activeWindowCount,
    activeTerm: activeTermPayload,
    evaluations: { total: evaluationTotal, published: evaluationPublished },
  };
}
