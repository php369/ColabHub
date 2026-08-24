import mongoose from 'mongoose';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { Project } from '../models/Project';
import { Group } from '../models/Group';
import { Enrollment } from '../models/Enrollment';
import { Application } from '../models/Application';
import { MeetingLog } from '../models/MeetingLog';
import { RescheduleRequest } from '../models/RescheduleRequest';
import { MeetingRequest } from '../models/MeetingRequest';
import { StudentEvaluation } from '../models/StudentEvaluation';
import { Panel } from '../models/Panel';
import { PanelAssignment } from '../models/PanelAssignment';
import { Window } from '../models/Window';
import { User } from '../models/User';
import { classifyWindow, WindowState } from '../utils/windowState';
import { STALE_MEETING_WEEKS } from './instituteTrackHealthService';

/**
 * Faculty home aggregate (P9A.5, item 20) — one read-only endpoint so the
 * page is 1-2 queries, not N fan-out calls. Deliberately does NOT reuse the
 * populate-heavy `getFacultyApplications`/`getFacultyStudentEvaluations`
 * service functions for counts/progress: those exist for their own
 * full-detail pages and the latter is an N+1 (per-member `findOne`) — this
 * aggregate only needs counts, so it writes its own lean count queries
 * against the same indexed fields (`MeetingLog{facultyId,status}`,
 * `MeetingRequest{facultyId,status}`, `Project{facultyId,trackId}`).
 */

export interface FacultyDashboardTrack {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  supervisedGroupCount: number;
  supervisedSoloCount: number;
  projectCount: number;
  dom: {
    components: Array<{ key: string; name: string; kind: 'internal' | 'external'; conductedMarks: number; convertedWeight: number; order: number; rubricUrl?: string; rubricText?: string }>;
    gradingMode: 'internal-only' | 'internal-external';
    internalSplit?: number;
    externalSplit?: number;
  };
}

export interface FacultyDashboardGradingComponent {
  trackId: string;
  trackLabel?: string;
  componentKey: string;
  componentName: string;
  graded: number;
  total: number;
}

/**
 * The proposal window state per active track (item, this fix) — faculty need
 * to know whether they can still submit/edit a project proposal, mirroring
 * the application-window visibility students already get on their home page.
 * Computed for EVERY active track, not just `tracks` (which is filtered down
 * to tracks the faculty already has a project on) — the whole point is to
 * surface this before a faculty member has proposed anything yet.
 */
export interface FacultyDashboardProposalWindow {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  startDate: Date;
  endDate: Date;
  state: WindowState;
}

/**
 * Application/submission/assessment window state per active track — same
 * system-wide scope as `proposalWindows`. Faculty need the full term-path
 * timeline on Home before they supervise anyone. Carries `componentKey`/
 * `componentName` since submission/assessment windows are per-DOM-component.
 */
export interface FacultyDashboardWindow {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  componentKey?: string;
  componentName?: string;
  startDate: Date;
  endDate: Date;
  state: WindowState;
}

/**
 * A "supervision unit" is one group or one solo student under this faculty —
 * distinct from `gradingProgress`'s roster below, which is intentionally
 * per-student. Meeting cadence is naturally per-unit (a group meets together).
 */
export interface FacultyDashboardStaleUnit {
  unitId: string;
  trackId: string;
  label: string;
  lastMeetingDate: Date | null;
}

export interface FacultyDashboardData {
  tracks: FacultyDashboardTrack[];
  proposalWindows: FacultyDashboardProposalWindow[];
  applicationWindows: FacultyDashboardWindow[];
  submissionWindows: FacultyDashboardWindow[];
  assessmentWindows: FacultyDashboardWindow[];
  pendingApplications: { total: number; byTrack: Array<{ trackId: string; count: number }> };
  pendingMomApprovals: {
    total: number;
    recent: Array<{ _id: string; meetingDate: Date; groupName?: string; studentName?: string; projectTitle?: string }>;
  };
  gradingProgress: FacultyDashboardGradingComponent[];
  panelDuties: { assignmentCount: number; nextDate: Date | null; publishedPanelCount: number };
  meetings: {
    upcoming: Array<{ _id: string; meetingDate: Date; mode: string; groupName?: string; studentName?: string; projectTitle?: string }>;
    upcomingCount: number;
  };
  pendingRescheduleCount: number;
  pendingMeetingRequestCount: number;
  /** Accepted applications (solo or group) with no supervisor meeting logged
   * in the last STALE_MEETING_WEEKS weeks. */
  staleSupervision: { count: number; total: number; units: FacultyDashboardStaleUnit[] };
}

export async function getFacultyDashboard(
  facultyId: string | mongoose.Types.ObjectId
): Promise<FacultyDashboardData> {
  const activeTerms = await Term.find({ status: 'active' }).select('_id');
  const activeTermIds = activeTerms.map(t => t._id);

  const tracks = activeTermIds.length
    ? await TermTrack.find({ termId: { $in: activeTermIds }, status: 'finalized' })
      .select('dom projectTypeId')
      .populate('projectTypeId', 'code label')
    : [];
  const trackIds = tracks.map(t => t._id);
  const trackById = new Map(tracks.map(t => [String(t._id), t]));

  const facultyProjects = trackIds.length
    ? await Project.find({ facultyId, trackId: { $in: trackIds } }).select('_id trackId')
    : [];
  const facultyProjectIds = facultyProjects.map(p => p._id);
  const projectCountByTrack = new Map<string, number>();
  facultyProjects.forEach(p => {
    const key = String(p.trackId);
    projectCountByTrack.set(key, (projectCountByTrack.get(key) ?? 0) + 1);
  });

  const [supervisedGroups, soloEnrollments, pendingAppAgg, momPending, upcomingMeetings, facultyMeetingIds, proposalWindowDocs, otherWindowDocs] = await Promise.all([
    trackIds.length
      ? Group.find({ assignedFacultyId: facultyId, trackId: { $in: trackIds } })
        .select('_id trackId members assignedProjectId groupCode groupName')
      : [],
    trackIds.length
      ? Enrollment.find({
        facultyId, status: 'active', projectId: { $exists: true }, groupId: { $exists: false },
      }).select('_id trackId userId projectId')
      : [],
    facultyProjectIds.length
      ? Application.aggregate([
        { $match: { projectId: { $in: facultyProjectIds }, status: 'pending' } },
        { $group: { _id: '$trackId', count: { $sum: 1 } } },
      ])
      : [],
    MeetingLog.find({ facultyId, status: 'mom-submitted' })
      .sort({ updatedAt: -1 })
      .limit(5)
      .populate('groupId', 'groupCode groupName')
      .populate('studentId', 'name')
      .populate('projectId', 'title'),
    MeetingLog.find({ facultyId, status: 'scheduled', meetingDate: { $gte: new Date() } })
      .sort({ meetingDate: 1 })
      .limit(5)
      .populate('groupId', 'groupCode groupName')
      .populate('studentId', 'name')
      .populate('projectId', 'title'),
    MeetingLog.find({ facultyId }).select('_id'),
    trackIds.length
      ? Window.find({ trackId: { $in: trackIds }, windowType: 'proposal' }).select('trackId startDate endDate')
      : [],
    trackIds.length
      ? Window.find({ trackId: { $in: trackIds }, windowType: { $in: ['application', 'submission', 'assessment'] } })
        .select('trackId windowType componentKey startDate endDate')
      : [],
  ]);

  const [pendingMomTotal, upcomingTotal, pendingReschedule, pendingMeetingRequests, publishedPanels, panelAssignments, supervisorMeetings] = await Promise.all([
    MeetingLog.countDocuments({ facultyId, status: 'mom-submitted' }),
    MeetingLog.countDocuments({ facultyId, status: 'scheduled', meetingDate: { $gte: new Date() } }),
    RescheduleRequest.countDocuments({ meetingId: { $in: facultyMeetingIds.map(m => m._id) }, status: 'pending' }),
    MeetingRequest.countDocuments({ facultyId, status: 'pending' }),
    Panel.find({ 'members.facultyId': facultyId, status: 'published' }).select('_id'),
    Panel.find({ 'members.facultyId': facultyId }).select('_id').then(panels =>
      panels.length
        ? PanelAssignment.find({ panelId: { $in: panels.map(p => p._id) } }).sort({ date: 1 }).select('date')
        : []
    ),
    // Stale-supervision check below: every non-cancelled supervisor meeting,
    // not just upcoming/pending ones.
    MeetingLog.find({ facultyId, type: 'supervisor', status: { $ne: 'cancelled' } }).select('groupId studentId meetingDate'),
  ]);

  // Per-track supervised counts.
  const groupCountByTrack = new Map<string, number>();
  supervisedGroups.forEach(g => {
    const key = String(g.trackId);
    groupCountByTrack.set(key, (groupCountByTrack.get(key) ?? 0) + 1);
  });
  const soloCountByTrack = new Map<string, number>();
  soloEnrollments.forEach(e => {
    const key = String(e.trackId);
    soloCountByTrack.set(key, (soloCountByTrack.get(key) ?? 0) + 1);
  });

  // Proposal window state per active track — every active track, not just
  // ones the faculty already has a project on (that's the whole point: a
  // faculty member needs to see this before they've proposed anything).
  const now = new Date();
  const proposalWindows: FacultyDashboardProposalWindow[] = proposalWindowDocs.map((w: any) => {
    const track = trackById.get(String(w.trackId));
    const projectType = track?.projectTypeId as any;
    return {
      trackId: String(w.trackId),
      trackCode: projectType?.code,
      trackLabel: projectType?.label,
      startDate: w.startDate,
      endDate: w.endDate,
      state: classifyWindow(now, w.startDate, w.endDate),
    };
  });

  // application/submission/assessment windows, scoped per track the faculty
  // already has a project on. Mirrors proposalWindows' classification, plus
  // resolves componentKey -> componentName from that track's DOM for
  // submission/assessment windows (which are per-component, unlike proposal).
  const mapOtherWindow = (w: any): FacultyDashboardWindow => {
    const track = trackById.get(String(w.trackId));
    const projectType = track?.projectTypeId as any;
    const componentName = w.componentKey
      ? (track?.dom?.components ?? []).find((c: any) => c.key === w.componentKey)?.name
      : undefined;
    return {
      trackId: String(w.trackId),
      trackCode: projectType?.code,
      trackLabel: projectType?.label,
      componentKey: w.componentKey,
      componentName,
      startDate: w.startDate,
      endDate: w.endDate,
      state: classifyWindow(now, w.startDate, w.endDate),
    };
  };
  const applicationWindows = otherWindowDocs.filter((w: any) => w.windowType === 'application').map(mapOtherWindow);
  const submissionWindows = otherWindowDocs.filter((w: any) => w.windowType === 'submission').map(mapOtherWindow);
  const assessmentWindows = otherWindowDocs.filter((w: any) => w.windowType === 'assessment').map(mapOtherWindow);

  const dashboardTracks: FacultyDashboardTrack[] = tracks
    .map(t => {
      const projectType = t.projectTypeId as any;
      return {
        trackId: String(t._id),
        trackCode: projectType?.code,
        trackLabel: projectType?.label,
        supervisedGroupCount: groupCountByTrack.get(String(t._id)) ?? 0,
        supervisedSoloCount: soloCountByTrack.get(String(t._id)) ?? 0,
        projectCount: projectCountByTrack.get(String(t._id)) ?? 0,
        dom: t.dom,
      };
    });

  // Grading progress: roster of (studentId, projectId, trackId), assigned-only.
  const roster: Array<{ studentId: string; projectId: string; trackId: string }> = [];
  supervisedGroups.forEach(g => {
    if (!g.assignedProjectId) return;
    g.members.forEach(m => roster.push({ studentId: String(m), projectId: String(g.assignedProjectId), trackId: String(g.trackId) }));
  });
  soloEnrollments.forEach(e => {
    if (!e.projectId) return;
    roster.push({ studentId: String(e.userId), projectId: String(e.projectId), trackId: String(e.trackId) });
  });

  const rosterProjectIds = [...new Set(roster.map(r => r.projectId))];
  const evaluations = rosterProjectIds.length
    ? await StudentEvaluation.find({ projectId: { $in: rosterProjectIds } }).select('studentId projectId components')
    : [];
  const evalByStudentProject = new Map<string, any>(
    evaluations.map(e => [`${e.studentId}:${e.projectId}`, e])
  );

  const gradingTotals = new Map<string, { trackId: string; componentKey: string; componentName: string; graded: number; total: number }>();
  roster.forEach(r => {
    const track = trackById.get(r.trackId);
    if (!track) return;
    const evaluation = evalByStudentProject.get(`${r.studentId}:${r.projectId}`);
    (track.dom?.components ?? [])
      .filter((c: any) => c.kind === 'internal')
      .forEach((c: any) => {
        const key = `${r.trackId}:${c.key}`;
        const entry = gradingTotals.get(key) ?? { trackId: r.trackId, componentKey: c.key, componentName: c.name, graded: 0, total: 0 };
        entry.total += 1;
        if (evaluation?.components?.some((ec: any) => ec.componentKey === c.key)) entry.graded += 1;
        gradingTotals.set(key, entry);
      });
  });
  const gradingProgress: FacultyDashboardGradingComponent[] = [...gradingTotals.values()].map(g => ({
    trackId: g.trackId,
    trackLabel: (trackById.get(g.trackId)?.projectTypeId as any)?.label,
    componentKey: g.componentKey,
    componentName: g.componentName,
    graded: g.graded,
    total: g.total,
  }));

  const mapMeeting = (m: any) => ({
    _id: String(m._id),
    meetingDate: m.meetingDate,
    mode: m.mode,
    groupName: m.groupId?.groupName ?? m.groupId?.groupCode,
    studentName: m.studentId?.name,
    projectTitle: m.projectId?.title,
  });

  // Stale supervision — accepted applications (solo or group) with no
  // supervisor meeting logged in the last STALE_MEETING_WEEKS weeks. One
  // "unit" per group and per solo student, distinct from gradingProgress's
  // per-student roster above.
  const soloUserIds = [...new Set(soloEnrollments.map(e => String(e.userId)))];
  const soloUsers = soloUserIds.length ? await User.find({ _id: { $in: soloUserIds } }).select('name') : [];
  const soloNameById = new Map(soloUsers.map(u => [String(u._id), u.name]));

  const supervisionUnits = [
    ...supervisedGroups
      .filter(g => g.assignedProjectId)
      .map(g => ({ unitId: String(g._id), trackId: String(g.trackId), label: g.groupName || g.groupCode, key: `group:${g._id}` })),
    ...soloEnrollments.map(e => ({
      unitId: String(e._id),
      trackId: String(e.trackId),
      label: soloNameById.get(String(e.userId)) || 'Student',
      key: `solo:${e.userId}`,
    })),
  ];

  const lastMeetingByKey = new Map<string, Date>();
  supervisorMeetings.forEach(m => {
    const key = m.groupId ? `group:${m.groupId}` : `solo:${m.studentId}`;
    const existing = lastMeetingByKey.get(key);
    if (!existing || m.meetingDate > existing) lastMeetingByKey.set(key, m.meetingDate);
  });
  const staleCutoff = new Date(Date.now() - STALE_MEETING_WEEKS * 7 * 24 * 60 * 60 * 1000);
  const staleUnits: FacultyDashboardStaleUnit[] = supervisionUnits
    .filter(u => {
      const last = lastMeetingByKey.get(u.key);
      return !last || last < staleCutoff;
    })
    .map(u => ({ unitId: u.unitId, trackId: u.trackId, label: u.label, lastMeetingDate: lastMeetingByKey.get(u.key) ?? null }));

  return {
    tracks: dashboardTracks,
    proposalWindows,
    applicationWindows,
    submissionWindows,
    assessmentWindows,
    pendingApplications: {
      total: pendingAppAgg.reduce((sum: number, r: any) => sum + r.count, 0),
      byTrack: pendingAppAgg.map((r: any) => ({ trackId: String(r._id), count: r.count })),
    },
    pendingMomApprovals: {
      total: pendingMomTotal,
      recent: momPending.map(mapMeeting),
    },
    gradingProgress,
    panelDuties: {
      assignmentCount: panelAssignments.length,
      nextDate: panelAssignments.length ? (panelAssignments[0] as any).date : null,
      publishedPanelCount: publishedPanels.length,
    },
    meetings: {
      upcoming: upcomingMeetings.map(mapMeeting),
      upcomingCount: upcomingTotal,
    },
    pendingRescheduleCount: pendingReschedule,
    pendingMeetingRequestCount: pendingMeetingRequests,
    staleSupervision: {
      count: staleUnits.length,
      total: supervisionUnits.length,
      units: staleUnits,
    },
  };
}
