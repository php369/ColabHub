import { User } from '../models/User';
import { Project } from '../models/Project';
import { Group } from '../models/Group';
import { Window } from '../models/Window';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { StudentEvaluation } from '../models/StudentEvaluation';

/**
 * Institute-wide read-only overview (D11, P8) — the data source for the
 * view-only dashboard. Real aggregate counts (not the stale placeholder
 * zeros in adminService.getSystemStats), scoped to nothing but counts and
 * labels — no PII, no SystemConfig secrets.
 */
export interface ViewOnlyOverview {
  users: { total: number; byRole: Record<string, number> };
  projects: { total: number; byStatus: Record<string, number> };
  groups: { total: number };
  activeWindows: number;
  activeTerm: { termId: string; academicYear: string; name: string; tracks: Array<{ trackId: string; label: string }> } | null;
  evaluations: { total: number; published: number };
}

export async function getViewOnlyOverview(): Promise<ViewOnlyOverview> {
  const [usersByRole, projectsByStatus, groupCount, activeWindowCount, activeTerm, evaluationTotal, evaluationPublished] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    Project.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Group.countDocuments({}),
    Window.countDocuments({ isActive: true }),
    Term.findOne({ status: 'active' }).lean(),
    StudentEvaluation.countDocuments({}),
    StudentEvaluation.countDocuments({ isPublished: true }),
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
