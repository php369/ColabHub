import mongoose from 'mongoose';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { Project } from '../models/Project';
import { Group } from '../models/Group';
import { Enrollment } from '../models/Enrollment';
import { Application } from '../models/Application';
import { Submission } from '../models/Submission';
import { StudentEvaluation } from '../models/StudentEvaluation';
import { MeetingLog } from '../models/MeetingLog';
import { Window, IWindow } from '../models/Window';
import { User } from '../models/User';
import { classifyWindow, WindowState } from '../utils/windowState';

/**
 * Track health — the shared Home card for global admin, institute admin,
 * coordinator and faculty. One aggregate, two scopes:
 *
 *   'total' — everything on the track, across every faculty (admin oversight)
 *   'me'    — only the caller's own projects/students/meetings (faculty view)
 *
 * Coordinator sees both via a toggle; institute/global admin see 'total' only
 * (they aren't faculty); faculty see 'me' only.
 *
 * Exactly ONE phase block is returned per track: the currently-open window's,
 * falling back to that same track's most recently ended window, else null.
 * Phase 1 guarantees at most one window is open per track, so there is normally
 * nothing to disambiguate — the "ends soonest" tiebreak below is a safety net,
 * not a routine path.
 */

/** "No supervisor meeting logged in N weeks" — shared by the meetings block and
 *  the faculty/coordinator overdue check-ins tile so the two can't drift. */
export const STALE_MEETING_WEEKS = 3;

const NAME_LIST_CAP = 50;

export type TrackHealthScope = 'total' | 'me';

export interface TrackHealthWindow {
  windowType: IWindow['windowType'];
  componentKey?: string;
  componentName?: string;
  startDate: Date;
  endDate: Date;
  state: WindowState;
}

/** The single phase block shown on the card. */
export type TrackHealthPhase =
  | {
      kind: 'proposal';
      state: WindowState;
      /** 'total': faculty who listed >=1 project. 'me': projects I listed. */
      count: number;
      names: string[];
      namesTruncated: boolean;
      /** 'me' + open window + nothing proposed — prompt the faculty to act. */
      actionNeeded: boolean;
    }
  | {
      kind: 'application';
      state: WindowState;
      pending: number;
      approved: number;
      rejected: number;
    }
  | {
      kind: 'submission';
      state: WindowState;
      componentKey: string;
      componentName: string;
      submittedUnits: number;
      totalUnits: number;
    }
  | {
      kind: 'assessment';
      state: WindowState;
      componentKey: string;
      componentName: string;
      evaluatedStudents: number;
      totalStudents: number;
      marksReleased: boolean;
    };

export interface TrackHealthEntry {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  dom: any;
  windows: TrackHealthWindow[];
  /** null when the track has no open window and none has ever closed. */
  phase: TrackHealthPhase | null;
  meetings: {
    avgPerUnit: number;
    totalUnits: number;
    staleCount: number;
    staleUnitNames: string[];
    staleUnitNamesTruncated: boolean;
  };
}

export interface TrackHealthData {
  scope: TrackHealthScope;
  tracks: TrackHealthEntry[];
}

/** One accepted application: a group, or a solo student. */
interface RosterUnit {
  trackId: string;
  /** Matches Submission/MeetingLog's groupId-or-studentId. */
  id: string;
  label: string;
  memberIds: string[];
  projectId: string;
  facultyId?: string;
}

function capNames(names: string[]): { names: string[]; truncated: boolean } {
  return { names: names.slice(0, NAME_LIST_CAP), truncated: names.length > NAME_LIST_CAP };
}

/**
 * The window whose phase the card shows. Phase 1 makes at most one open per
 * track; if data predating that ever shows two, prefer the one ending soonest.
 */
function pickPhaseWindow(windows: TrackHealthWindow[]): TrackHealthWindow | null {
  const open = windows
    .filter(w => w.state === 'open')
    .sort((a, b) => a.endDate.getTime() - b.endDate.getTime());
  if (open.length > 0) return open[0];

  const closed = windows
    .filter(w => w.state === 'closed')
    .sort((a, b) => b.endDate.getTime() - a.endDate.getTime());
  return closed[0] ?? null;
}

export async function getTrackHealth(opts: {
  instituteId: string;
  scope: TrackHealthScope;
  /** Required when scope is 'me'. */
  facultyId?: string | mongoose.Types.ObjectId;
}): Promise<TrackHealthData> {
  const { instituteId, scope } = opts;
  const facultyId = opts.facultyId ? String(opts.facultyId) : undefined;
  if (scope === 'me' && !facultyId) {
    throw new Error("getTrackHealth: scope 'me' requires a facultyId");
  }

  const activeTerms = await Term.find({ instituteId, status: 'active' }).select('_id');
  const activeTermIds = activeTerms.map(t => t._id);
  if (activeTermIds.length === 0) return { scope, tracks: [] };

  const tracks = await TermTrack.find({ termId: { $in: activeTermIds }, status: 'finalized' })
    .select('dom projectTypeId')
    .populate('projectTypeId', 'code label');
  if (tracks.length === 0) return { scope, tracks: [] };

  const trackIds = tracks.map(t => t._id);

  // Every query below is issued once for all tracks and bucketed in memory —
  // never one query per track.
  const [projects, windowDocs, applications, groups, soloEnrollments, submissions, evaluations, meetings] =
    await Promise.all([
      Project.find({ trackId: { $in: trackIds }, status: { $ne: 'archived' } }).select('trackId facultyId title'),
      Window.find({ trackId: { $in: trackIds } }).select('trackId windowType componentKey startDate endDate'),
      Application.find({
        trackId: { $in: trackIds },
        // 'released' is internal auto-cleanup, never a real state to report.
        status: { $in: ['pending', 'approved', 'rejected'] },
      }).select('trackId status projectId'),
      Group.find({ trackId: { $in: trackIds }, assignedProjectId: { $exists: true } })
        .select('trackId groupCode groupName members assignedProjectId assignedFacultyId'),
      Enrollment.find({ trackId: { $in: trackIds }, applicationPath: 'solo', projectId: { $exists: true } })
        .select('trackId userId projectId facultyId'),
      Submission.find({ trackId: { $in: trackIds } }).select('trackId groupId studentId componentKey'),
      StudentEvaluation.find({ trackId: { $in: trackIds } })
        .select('trackId studentId projectId components isPublished facultyId'),
      MeetingLog.find({ trackId: { $in: trackIds }, type: 'supervisor', status: { $ne: 'cancelled' } })
        .select('trackId groupId studentId meetingDate'),
    ]);

  // One User lookup for every name this response can surface.
  const nameIds = [
    ...new Set([
      ...projects.map(p => String(p.facultyId)),
      ...soloEnrollments.map(e => String(e.userId)),
    ]),
  ];
  const users = nameIds.length ? await User.find({ _id: { $in: nameIds } }).select('name') : [];
  const nameById = new Map(users.map(u => [String(u._id), u.name]));

  const roster: RosterUnit[] = [
    ...groups.map(g => ({
      trackId: String(g.trackId),
      id: String(g._id),
      label: g.groupName || g.groupCode,
      memberIds: (g.members || []).map(m => String(m)),
      projectId: String(g.assignedProjectId),
      facultyId: g.assignedFacultyId ? String(g.assignedFacultyId) : undefined,
    })),
    ...soloEnrollments.map(e => ({
      trackId: String(e.trackId),
      id: String(e.userId),
      label: nameById.get(String(e.userId)) || 'Student',
      memberIds: [String(e.userId)],
      projectId: String(e.projectId),
      facultyId: e.facultyId ? String(e.facultyId) : undefined,
    })),
  ];

  // 'me' narrows every derived figure to this faculty's own work.
  const myProjectIds = new Set(
    projects.filter(p => String(p.facultyId) === facultyId).map(p => String(p._id))
  );
  const inScopeUnit = (u: RosterUnit) => scope === 'total' || u.facultyId === facultyId;
  const scopedRoster = roster.filter(inScopeUnit);

  const submittedSet = new Set(
    submissions.map(s => `${s.trackId}:${s.groupId ?? s.studentId}:${s.componentKey}`)
  );
  const evalByStudentProject = new Map(evaluations.map(e => [`${e.studentId}:${e.projectId}`, e]));

  const meetingCountByUnit = new Map<string, number>();
  const lastMeetingByUnit = new Map<string, Date>();
  meetings.forEach(m => {
    const key = `${m.trackId}:${m.groupId ?? m.studentId}`;
    meetingCountByUnit.set(key, (meetingCountByUnit.get(key) ?? 0) + 1);
    const seen = lastMeetingByUnit.get(key);
    if (!seen || m.meetingDate > seen) lastMeetingByUnit.set(key, m.meetingDate);
  });
  const staleCutoff = new Date(Date.now() - STALE_MEETING_WEEKS * 7 * 24 * 60 * 60 * 1000);

  const now = new Date();
  const windowsByTrack = new Map<string, TrackHealthWindow[]>();
  windowDocs.forEach(w => {
    const key = String(w.trackId);
    const track = tracks.find(t => String(t._id) === key);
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

  const entries: TrackHealthEntry[] = tracks.map(track => {
    const trackId = String(track._id);
    const projectType = track.projectTypeId as any;
    const trackWindows = windowsByTrack.get(trackId) ?? [];
    const trackRoster = scopedRoster.filter(u => u.trackId === trackId);
    const phaseWindow = pickPhaseWindow(trackWindows);

    let phase: TrackHealthPhase | null = null;

    if (phaseWindow) {
      const state = phaseWindow.state;

      if (phaseWindow.windowType === 'proposal') {
        const trackProjects = projects.filter(p => String(p.trackId) === trackId);
        if (scope === 'total') {
          const facultyIds = [...new Set(trackProjects.map(p => String(p.facultyId)))];
          const capped = capNames(facultyIds.map(id => nameById.get(id) || 'Faculty'));
          phase = {
            kind: 'proposal', state,
            count: facultyIds.length,
            names: capped.names, namesTruncated: capped.truncated,
            actionNeeded: false,
          };
        } else {
          const mine = trackProjects.filter(p => String(p.facultyId) === facultyId);
          const cappedMine = capNames(
            mine
              .map(p => (p.title || 'Untitled project').trim())
              .sort((a, b) => a.localeCompare(b))
          );
          phase = {
            kind: 'proposal', state,
            count: mine.length,
            names: cappedMine.names, namesTruncated: cappedMine.truncated,
            // Nudge only while they can still act on it.
            actionNeeded: state === 'open' && mine.length === 0,
          };
        }
      } else if (phaseWindow.windowType === 'application') {
        const scoped = applications.filter(
          a => String(a.trackId) === trackId &&
            (scope === 'total' || myProjectIds.has(String(a.projectId)))
        );
        phase = {
          kind: 'application', state,
          pending: scoped.filter(a => a.status === 'pending').length,
          approved: scoped.filter(a => a.status === 'approved').length,
          rejected: scoped.filter(a => a.status === 'rejected').length,
        };
      } else if (phaseWindow.windowType === 'submission') {
        const key = phaseWindow.componentKey!;
        // Per accepted application: a group of four submits once.
        phase = {
          kind: 'submission', state,
          componentKey: key,
          componentName: phaseWindow.componentName ?? key,
          submittedUnits: trackRoster.filter(u => submittedSet.has(`${trackId}:${u.id}:${key}`)).length,
          totalUnits: trackRoster.length,
        };
      } else {
        const key = phaseWindow.componentKey!;
        // Per student: that same group of four is marked four times.
        let evaluated = 0;
        let total = 0;
        let anyPublished = false;
        trackRoster.forEach(u => {
          u.memberIds.forEach(studentId => {
            total += 1;
            const evaluation = evalByStudentProject.get(`${studentId}:${u.projectId}`);
            if (evaluation?.components?.some((c: any) => c.componentKey === key)) evaluated += 1;
            if (evaluation?.isPublished) anyPublished = true;
          });
        });
        phase = {
          kind: 'assessment', state,
          componentKey: key,
          componentName: phaseWindow.componentName ?? key,
          evaluatedStudents: evaluated,
          totalStudents: total,
          marksReleased: anyPublished,
        };
      }
    }

    let totalMeetings = 0;
    const staleUnits: string[] = [];
    trackRoster.forEach(u => {
      const key = `${trackId}:${u.id}`;
      totalMeetings += meetingCountByUnit.get(key) ?? 0;
      const last = lastMeetingByUnit.get(key);
      if (!last || last < staleCutoff) staleUnits.push(u.label);
    });
    const cappedStale = capNames(staleUnits);

    return {
      trackId,
      trackCode: projectType?.code,
      trackLabel: projectType?.label,
      dom: track.dom,
      windows: trackWindows,
      phase,
      meetings: {
        avgPerUnit: trackRoster.length > 0 ? Math.round((totalMeetings / trackRoster.length) * 10) / 10 : 0,
        totalUnits: trackRoster.length,
        staleCount: staleUnits.length,
        staleUnitNames: cappedStale.names,
        staleUnitNamesTruncated: cappedStale.truncated,
      },
    };
  });

  return { scope, tracks: entries };
}
