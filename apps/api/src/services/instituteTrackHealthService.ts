import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { Project } from '../models/Project';
import { Group } from '../models/Group';
import { Enrollment } from '../models/Enrollment';
import { Application } from '../models/Application';
import { Submission } from '../models/Submission';
import { StudentEvaluation } from '../models/StudentEvaluation';
import { MeetingLog } from '../models/MeetingLog';
import { Window } from '../models/Window';
import { User } from '../models/User';
import { classifyWindow, WindowState } from '../utils/windowState';

/**
 * Institute-wide Track Health Rollup — institute-admin and coordinator home
 * dashboards. Both roles have identical institute-wide scope: `isCoordinator`
 * is a flat, institute-wide flag on `User` with no per-track assignment
 * anywhere in the schema, so there is no narrower "tracks this coordinator
 * runs" scope to apply. One aggregate, shared by both callers.
 */

/** Single source of truth for "no meeting logged recently" — imported by
 * facultyDashboardService.ts too, so the two views can't drift apart. */
export const STALE_MEETING_WEEKS = 3;

const NAME_LIST_CAP = 50;

function capNames(names: string[]): { names: string[]; truncated: boolean } {
  return { names: names.slice(0, NAME_LIST_CAP), truncated: names.length > NAME_LIST_CAP };
}

export interface TrackHealthWindow {
  windowType: 'proposal' | 'application' | 'submission' | 'assessment';
  componentKey?: string;
  componentName?: string;
  startDate: Date;
  endDate: Date;
  state: WindowState;
}

export interface TrackHealthEntry {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  dom: {
    components: Array<{ key: string; name: string; kind: 'internal' | 'external'; conductedMarks: number; convertedWeight: number; order: number }>;
    gradingMode: 'internal-only' | 'internal-external';
    internalSplit?: number;
    externalSplit?: number;
  };
  windows: TrackHealthWindow[];
  proposal: {
    facultyCount: number;
    facultyNames: string[];
    facultyNamesTruncated: boolean;
  };
  application: {
    pending: number;
    approved: number;
    rejected: number;
  };
  submission: Array<{
    componentKey: string;
    componentName: string;
    submittedUnits: number;
    totalUnits: number;
  }>;
  evaluation: {
    components: Array<{ componentKey: string; componentName: string; evaluatedStudents: number; totalStudents: number }>;
    published: { count: number; total: number };
  };
  meetings: {
    avgPerUnit: number;
    totalUnits: number;
    staleCount: number;
    staleUnitNames: string[];
    staleUnitNamesTruncated: boolean;
  };
}

export interface InstituteTrackHealthData {
  tracks: TrackHealthEntry[];
}

interface RosterUnit {
  trackId: string;
  kind: 'group' | 'solo';
  /** groupId for a group unit, studentId for a solo unit — the same id space
   * Submission/MeetingLog use to identify which one a document belongs to. */
  id: string;
  label: string;
  memberIds: string[];
  projectId: string;
}

export async function getInstituteTrackHealth(instituteId: string): Promise<InstituteTrackHealthData> {
  const activeTerms = await Term.find({ instituteId, status: 'active' }).select('_id');
  const activeTermIds = activeTerms.map(t => t._id);
  if (activeTermIds.length === 0) return { tracks: [] };

  const tracks = await TermTrack.find({ termId: { $in: activeTermIds }, status: 'finalized' })
    .select('dom projectTypeId')
    .populate('projectTypeId', 'code label');
  if (tracks.length === 0) return { tracks: [] };

  const trackIds = tracks.map(t => t._id);
  const trackById = new Map(tracks.map(t => [String(t._id), t]));

  const [projects, windowDocs, applications, groups, soloEnrollments, submissions, evaluations, meetings] = await Promise.all([
    Project.find({ trackId: { $in: trackIds }, status: { $ne: 'archived' } }).select('trackId facultyId'),
    Window.find({ trackId: { $in: trackIds } }).select('trackId windowType componentKey startDate endDate'),
    Application.find({ trackId: { $in: trackIds }, status: { $in: ['pending', 'approved', 'rejected'] } }).select('trackId status'),
    Group.find({ trackId: { $in: trackIds }, assignedProjectId: { $exists: true } }).select('trackId groupCode groupName members assignedProjectId'),
    Enrollment.find({ trackId: { $in: trackIds }, applicationPath: 'solo', projectId: { $exists: true } }).select('trackId userId projectId'),
    Submission.find({ trackId: { $in: trackIds } }).select('trackId groupId studentId componentKey'),
    StudentEvaluation.find({ trackId: { $in: trackIds } }).select('trackId studentId groupId projectId components isPublished'),
    MeetingLog.find({ trackId: { $in: trackIds }, type: 'supervisor', status: { $ne: 'cancelled' } }).select('trackId groupId studentId meetingDate'),
  ]);

  // Batch-resolve every name this response needs (faculty who proposed, solo
  // students, for the roster labels) with one User query, not N.
  const facultyIds = [...new Set(projects.map(p => String(p.facultyId)))];
  const soloUserIds = [...new Set(soloEnrollments.map(e => String(e.userId)))];
  const allUserIds = [...new Set([...facultyIds, ...soloUserIds])];
  const users = allUserIds.length ? await User.find({ _id: { $in: allUserIds } }).select('name') : [];
  const nameById = new Map(users.map(u => [String(u._id), u.name]));

  // Roster: one unit per group, one per solo student — the shared base for
  // submission/evaluation/meeting phases. `id` matches Submission/MeetingLog's
  // groupId-or-studentId directly, so no extra join table is needed.
  const roster: RosterUnit[] = [
    ...groups.map(g => ({
      trackId: String(g.trackId),
      kind: 'group' as const,
      id: String(g._id),
      label: g.groupName || g.groupCode,
      memberIds: (g.members || []).map(m => String(m)),
      projectId: String(g.assignedProjectId),
    })),
    ...soloEnrollments.map(e => ({
      trackId: String(e.trackId),
      kind: 'solo' as const,
      id: String(e.userId),
      label: nameById.get(String(e.userId)) || 'Student',
      memberIds: [String(e.userId)],
      projectId: String(e.projectId),
    })),
  ];
  const rosterByTrack = new Map<string, RosterUnit[]>();
  roster.forEach(u => {
    if (!rosterByTrack.has(u.trackId)) rosterByTrack.set(u.trackId, []);
    rosterByTrack.get(u.trackId)!.push(u);
  });

  const submittedSet = new Set(submissions.map(s => `${s.trackId}:${s.groupId ?? s.studentId}:${s.componentKey}`));

  const evalByStudentProject = new Map(evaluations.map(e => [`${e.studentId}:${e.projectId}`, e]));

  const meetingCountByUnit = new Map<string, number>();
  const lastMeetingByUnit = new Map<string, Date>();
  meetings.forEach(m => {
    const key = `${m.trackId}:${m.groupId ?? m.studentId}`;
    meetingCountByUnit.set(key, (meetingCountByUnit.get(key) ?? 0) + 1);
    const existing = lastMeetingByUnit.get(key);
    if (!existing || m.meetingDate > existing) lastMeetingByUnit.set(key, m.meetingDate);
  });
  const staleCutoff = new Date(Date.now() - STALE_MEETING_WEEKS * 7 * 24 * 60 * 60 * 1000);

  const windowsByTrack = new Map<string, TrackHealthWindow[]>();
  const now = new Date();
  windowDocs.forEach(w => {
    const key = String(w.trackId);
    const track = trackById.get(key);
    const componentName = w.componentKey
      ? (track?.dom?.components ?? []).find((c: any) => c.key === w.componentKey)?.name
      : undefined;
    if (!windowsByTrack.has(key)) windowsByTrack.set(key, []);
    windowsByTrack.get(key)!.push({
      windowType: w.windowType,
      componentKey: w.componentKey,
      componentName,
      startDate: w.startDate,
      endDate: w.endDate,
      state: classifyWindow(now, w.startDate, w.endDate),
    });
  });

  const projectsByTrack = new Map<string, typeof projects>();
  projects.forEach(p => {
    const key = String(p.trackId);
    if (!projectsByTrack.has(key)) projectsByTrack.set(key, []);
    projectsByTrack.get(key)!.push(p);
  });

  const applicationsByTrack = new Map<string, { pending: number; approved: number; rejected: number }>();
  applications.forEach(a => {
    const key = String(a.trackId);
    const entry = applicationsByTrack.get(key) ?? { pending: 0, approved: 0, rejected: 0 };
    if (a.status === 'pending') entry.pending += 1;
    else if (a.status === 'approved') entry.approved += 1;
    else if (a.status === 'rejected') entry.rejected += 1;
    applicationsByTrack.set(key, entry);
  });

  const result: TrackHealthEntry[] = tracks.map(track => {
    const trackId = String(track._id);
    const projectType = track.projectTypeId as any;
    const trackRoster = rosterByTrack.get(trackId) ?? [];
    const trackProjects = projectsByTrack.get(trackId) ?? [];

    // Proposal phase
    const proposalFacultyIds = [...new Set(trackProjects.map(p => String(p.facultyId)))];
    const proposalNamesCapped = capNames(proposalFacultyIds.map(id => nameById.get(id) || 'Faculty'));

    // Application phase
    const applicationCounts = applicationsByTrack.get(trackId) ?? { pending: 0, approved: 0, rejected: 0 };

    // Submission phase — every DOM component, unit-denominator.
    const submission = (track.dom?.components ?? []).map((c: any) => {
      const submittedUnits = trackRoster.filter(u => submittedSet.has(`${trackId}:${u.id}:${c.key}`)).length;
      return { componentKey: c.key, componentName: c.name, submittedUnits, totalUnits: trackRoster.length };
    });

    // Evaluation phase — internal components only (external is panel-graded,
    // tracked separately), student-denominator (mirrors facultyDashboardService.ts).
    const internalComponents = (track.dom?.components ?? []).filter((c: any) => c.kind === 'internal');
    const evaluationComponents = internalComponents.map((c: any) => {
      let evaluatedStudents = 0;
      let totalStudents = 0;
      trackRoster.forEach(u => {
        u.memberIds.forEach(studentId => {
          totalStudents += 1;
          const evaluation = evalByStudentProject.get(`${studentId}:${u.projectId}`);
          if (evaluation?.components?.some((ec: any) => ec.componentKey === c.key)) evaluatedStudents += 1;
        });
      });
      return { componentKey: c.key, componentName: c.name, evaluatedStudents, totalStudents };
    });
    const rosterStudentIds = new Set(trackRoster.flatMap(u => u.memberIds));
    const publishedEvaluations = [...evalByStudentProject.values()].filter(
      e => String(e.trackId) === trackId && rosterStudentIds.has(String(e.studentId))
    );

    // Meetings phase
    let totalMeetings = 0;
    const staleUnits: string[] = [];
    trackRoster.forEach(u => {
      const key = `${trackId}:${u.id}`;
      totalMeetings += meetingCountByUnit.get(key) ?? 0;
      const last = lastMeetingByUnit.get(key);
      if (!last || last < staleCutoff) staleUnits.push(u.label);
    });
    const staleNamesCapped = capNames(staleUnits);

    return {
      trackId,
      trackCode: projectType?.code,
      trackLabel: projectType?.label,
      dom: track.dom,
      windows: windowsByTrack.get(trackId) ?? [],
      proposal: {
        facultyCount: proposalFacultyIds.length,
        facultyNames: proposalNamesCapped.names,
        facultyNamesTruncated: proposalNamesCapped.truncated,
      },
      application: applicationCounts,
      submission,
      evaluation: {
        components: evaluationComponents,
        published: { count: publishedEvaluations.filter(e => e.isPublished).length, total: publishedEvaluations.length },
      },
      meetings: {
        avgPerUnit: trackRoster.length > 0 ? Math.round((totalMeetings / trackRoster.length) * 10) / 10 : 0,
        totalUnits: trackRoster.length,
        staleCount: staleUnits.length,
        staleUnitNames: staleNamesCapped.names,
        staleUnitNamesTruncated: staleNamesCapped.truncated,
      },
    };
  });

  return { tracks: result };
}
