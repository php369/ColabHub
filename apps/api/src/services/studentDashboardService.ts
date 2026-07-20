import mongoose from 'mongoose';
import { Group } from '../models/Group';
import { Project } from '../models/Project';
import { User } from '../models/User';
import { Window, IWindow } from '../models/Window';
import { getActiveEnrollments } from './enrollmentService';

/**
 * Per-track home-page summary (P9A.4, item 19). A student can hold more than
 * one active enrollment at once (e.g. IDP+UROP the same term, D3) — the old
 * `/users/dashboard-data` flattened all enrollments into a single `group`
 * (whichever enrollment happened to have one first). This resolves group/
 * faculty/project and a windows timeline **per enrollment/track** instead,
 * batch-fetched (no N+1) and without touching `windowService` (whose read
 * methods write `isActive` on every call — a write-on-read this aggregate
 * must not inherit).
 */

type WindowState = 'open' | 'upcoming' | 'closed';

export interface StudentDashboardWindow {
  windowType: IWindow['windowType'];
  componentKey?: string;
  componentName?: string;
  startDate: Date;
  endDate: Date;
  state: WindowState;
}

export interface StudentDashboardTrack {
  enrollmentId: string;
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  dom: {
    components: Array<{ key: string; name: string; kind: 'internal' | 'external'; conductedMarks: number; convertedWeight: number; order: number }>;
    gradingMode: 'internal-only' | 'internal-external';
    internalSplit?: number;
    externalSplit?: number;
  };
  groupRules: {
    allowSolo: boolean;
    minSize: number;
    maxSize: number;
    maxGroupsPerFaculty: number;
    maxApplicationsPerStudent: number;
  };
  applicationPath?: 'solo' | 'group';
  pathChosenAt?: Date;
  group: {
    _id: string;
    groupCode: string;
    groupName?: string;
    status: string;
    leaderId: any;
    members: any[];
    maxSizeOverride?: number;
    effectiveMaxSize: number;
  } | null;
  faculty: { _id: string; name: string; email: string; facultyId?: string; cabinLocation?: string } | null;
  project: { _id: string; projectId: string; title: string; brief: string } | null;
  windows: StudentDashboardWindow[];
}

function classifyWindow(now: Date, start: Date, end: Date): WindowState {
  if (now < start) return 'upcoming';
  if (now > end) return 'closed';
  return 'open';
}

export async function getStudentDashboardTracks(
  userId: string | mongoose.Types.ObjectId
): Promise<StudentDashboardTrack[]> {
  const enrollments = await getActiveEnrollments(userId);
  if (enrollments.length === 0) return [];

  const trackIds = enrollments
    .map(e => (e.trackId as any)?._id)
    .filter(Boolean);

  const groupIds = [...new Set(
    enrollments.filter(e => e.groupId).map(e => String(e.groupId))
  )];
  const groups = groupIds.length
    ? await Group.find({ _id: { $in: groupIds } })
      .populate('leaderId', 'name email studentId')
      .populate('members', 'name email studentId')
      .populate('assignedProjectId', 'title brief projectId')
      .populate('assignedFacultyId', 'name email facultyId cabinLocation')
      .lean()
    : [];
  const groupById = new Map(groups.map(g => [String(g._id), g]));

  // Solo-path faculty/project live directly on the Enrollment, not a Group.
  const soloFacultyIds = [...new Set(
    enrollments.filter(e => !e.groupId && e.facultyId).map(e => String(e.facultyId))
  )];
  const soloProjectIds = [...new Set(
    enrollments.filter(e => !e.groupId && e.projectId).map(e => String(e.projectId))
  )];
  const [soloFaculty, soloProjects] = await Promise.all([
    soloFacultyIds.length
      ? User.find({ _id: { $in: soloFacultyIds } }).select('name email facultyId cabinLocation').lean()
      : Promise.resolve([]),
    soloProjectIds.length
      ? Project.find({ _id: { $in: soloProjectIds } }).select('title brief projectId').lean()
      : Promise.resolve([]),
  ]);
  const soloFacultyById = new Map(soloFaculty.map((f: any) => [String(f._id), f]));
  const soloProjectById = new Map(soloProjects.map((p: any) => [String(p._id), p]));

  // One read, no isActive write — classified locally against `now`.
  const windows = trackIds.length
    ? await Window.find({ trackId: { $in: trackIds } }).lean()
    : [];
  const now = new Date();

  return enrollments
    .filter(e => e.trackId)
    .map((e): StudentDashboardTrack => {
      const track = e.trackId as any;
      const projectType = track.projectTypeId as any;
      const group = e.groupId ? groupById.get(String(e.groupId)) : null;

      const faculty = group?.assignedFacultyId
        ?? (e.facultyId ? soloFacultyById.get(String(e.facultyId)) : null);
      const project = group?.assignedProjectId
        ?? (e.projectId ? soloProjectById.get(String(e.projectId)) : null);

      const componentNameByKey = new Map<string, string>(
        (track.dom?.components ?? []).map((c: any) => [c.key, c.name])
      );
      const trackWindows: StudentDashboardWindow[] = windows
        // 'proposal' windows govern faculty creating projects, not students —
        // showing them on the student home page implies an action that isn't
        // theirs to take (QA-gate fix).
        .filter((w: any) => String(w.trackId) === String(track._id) && w.windowType !== 'proposal')
        .map((w: any) => ({
          windowType: w.windowType,
          componentKey: w.componentKey,
          componentName: w.componentKey ? componentNameByKey.get(w.componentKey) : undefined,
          startDate: w.startDate,
          endDate: w.endDate,
          state: classifyWindow(now, w.startDate, w.endDate),
        }))
        .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

      return {
        enrollmentId: String(e._id),
        trackId: String(track._id),
        trackCode: projectType?.code,
        trackLabel: projectType?.label,
        dom: track.dom,
        groupRules: track.groupRules,
        applicationPath: e.applicationPath,
        pathChosenAt: e.pathChosenAt,
        group: group ? {
          _id: String(group._id),
          groupCode: group.groupCode,
          groupName: group.groupName,
          status: group.status,
          leaderId: group.leaderId,
          members: group.members,
          maxSizeOverride: group.maxSizeOverride,
          effectiveMaxSize: group.maxSizeOverride ?? track.groupRules.maxSize,
        } : null,
        faculty: faculty ? {
          _id: String(faculty._id),
          name: faculty.name,
          email: faculty.email,
          facultyId: faculty.facultyId,
          cabinLocation: faculty.cabinLocation,
        } : null,
        project: project ? {
          _id: String(project._id),
          projectId: project.projectId,
          title: project.title,
          brief: project.brief,
        } : null,
        windows: trackWindows,
      };
    });
}
