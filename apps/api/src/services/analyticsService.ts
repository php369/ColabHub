import { MeetingLog } from '../models/MeetingLog';
import { Enrollment } from '../models/Enrollment';
import { StudentEvaluation } from '../models/StudentEvaluation';
import { TermTrack } from '../models/TermTrack';
import { User } from '../models/User';

/**
 * Phase 8 admin analytics: per-student/per-faculty performance, mark
 * distribution (histogram + Gaussian overlay), term-over-term comparison.
 * All track-scoped queries key off DOM component names/keys — nothing
 * institution-specific is hardcoded here.
 */

export class AnalyticsError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'AnalyticsError';
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export interface FacultyPerformanceRow {
  facultyId: string;
  name: string;
  studentsAssigned: number;
  meetingsScheduled: number;
  meetingsCompleted: number;
  offlineMeetings: number;
  momSubmitted: number;
  evaluationsComplete: number;
  evaluationsPublished: number;
  gradingProgressPct: number;
}

export async function getFacultyPerformance(trackId: string): Promise<FacultyPerformanceRow[]> {
  const track = await TermTrack.findById(trackId).lean();
  if (!track) throw new AnalyticsError('TRACK_NOT_FOUND', 'Track not found');
  const expectedComponents = track.dom.components.length;

  const enrollments = await Enrollment.find({ trackId, facultyId: { $exists: true } }).lean();
  const facultyIds = [...new Set(enrollments.map(e => e.facultyId!.toString()))];
  if (facultyIds.length === 0) return [];

  const [faculties, meetings, evaluations] = await Promise.all([
    User.find({ _id: { $in: facultyIds } }, 'name email').lean(),
    MeetingLog.find({ trackId, type: 'supervisor', facultyId: { $in: facultyIds } }).lean(),
    StudentEvaluation.find({ trackId, facultyId: { $in: facultyIds } }).lean(),
  ]);

  const facultyMap = new Map(faculties.map(f => [f._id.toString(), f]));
  const completedStatuses = new Set(['ended', 'mom-submitted', 'approved']);
  const momStatuses = new Set(['mom-submitted', 'approved']);

  return facultyIds.map((fid) => {
    const facultyMeetings = meetings.filter(m => m.facultyId?.toString() === fid);
    const facultyEvals = evaluations.filter(e => e.facultyId.toString() === fid);
    const studentsAssigned = enrollments.filter(e => e.facultyId?.toString() === fid).length;
    const complete = facultyEvals.filter(e => e.components.length >= expectedComponents).length;
    const published = facultyEvals.filter(e => e.isPublished).length;

    return {
      facultyId: fid,
      name: facultyMap.get(fid)?.name ?? 'Unknown',
      studentsAssigned,
      meetingsScheduled: facultyMeetings.length,
      meetingsCompleted: facultyMeetings.filter(m => completedStatuses.has(m.status)).length,
      offlineMeetings: facultyMeetings.filter(m => m.mode === 'in-person').length,
      momSubmitted: facultyMeetings.filter(m => momStatuses.has(m.status)).length,
      evaluationsComplete: complete,
      evaluationsPublished: published,
      gradingProgressPct: studentsAssigned > 0 ? Math.round((complete / studentsAssigned) * 100) : 0,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export interface StudentPerformanceRow {
  studentId: string;
  name: string;
  regNo: string;
  groupCode?: string;
  meetingsAttended: number;
  momMeetings: number;
  evaluationPublished: boolean;
  total: number | null;
}

export async function getStudentPerformance(trackId: string): Promise<StudentPerformanceRow[]> {
  const enrollments = await Enrollment.find({ trackId, status: { $ne: 'withdrawn' } })
    .populate('userId', 'name email studentId')
    .populate('groupId', 'groupCode')
    .lean();
  if (enrollments.length === 0) return [];

  const [meetings, evaluations] = await Promise.all([
    MeetingLog.find({ trackId }).lean(),
    StudentEvaluation.find({ trackId }).lean(),
  ]);

  const evalByStudent = new Map(evaluations.map(e => [e.studentId.toString(), e]));

  return enrollments
    .filter((e: any) => e.userId)
    .map((e: any) => {
      const uid = e.userId._id.toString();
      const gid = e.groupId?._id?.toString();
      const relevantMeetings = meetings.filter((m: any) =>
        m.studentId?.toString() === uid ||
        (gid && m.groupId?.toString() === gid) ||
        (m.attendees || []).some((a: any) => a.studentId?.toString() === uid)
      );
      const evaluation = evalByStudent.get(uid);

      return {
        studentId: uid,
        name: e.userId.name,
        regNo: e.userId.studentId ?? '',
        groupCode: e.groupId?.groupCode,
        meetingsAttended: relevantMeetings.filter((m: any) =>
          (m.attendees || []).some((a: any) => a.studentId?.toString() === uid && a.present)
        ).length,
        momMeetings: relevantMeetings.filter((m: any) => !!m.momPdfUrl).length,
        evaluationPublished: !!evaluation?.isPublished,
        total: evaluation ? evaluation.total : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface MarkDistribution {
  componentKey: string;
  componentName: string;
  count: number;
  mean: number;
  stddev: number;
  min: number;
  max: number;
  bins: Array<{ rangeStart: number; rangeEnd: number; count: number }>;
  gaussian: Array<{ x: number; y: number }>;
}

/** Histogram + Gaussian overlay of a single DOM component's converted scores, optionally scoped to one faculty. */
export async function getMarkDistribution(trackId: string, componentKey: string, facultyId?: string): Promise<MarkDistribution> {
  const track = await TermTrack.findById(trackId).lean();
  if (!track) throw new AnalyticsError('TRACK_NOT_FOUND', 'Track not found');
  const component = track.dom.components.find(c => c.key === componentKey);
  if (!component) throw new AnalyticsError('COMPONENT_NOT_FOUND', 'Component not found in track DOM');

  const query: Record<string, unknown> = { trackId };
  if (facultyId) query.facultyId = facultyId;
  const evaluations = await StudentEvaluation.find(query).lean();

  const scores = evaluations
    .map((e: any) => e.components.find((c: any) => c.componentKey === componentKey))
    .filter((c: any) => c && !c.absent)
    .map((c: any) => c.convert as number);

  const count = scores.length;
  const mean = count ? scores.reduce((s, v) => s + v, 0) / count : 0;
  const variance = count ? scores.reduce((s, v) => s + (v - mean) ** 2, 0) / count : 0;
  const stddev = Math.sqrt(variance);
  const min = count ? Math.min(...scores) : 0;
  const max = count ? Math.max(...scores) : component.convertedWeight;

  const binCount = 10;
  const rangeMax = component.convertedWeight;
  const binWidth = rangeMax / binCount || 1;
  const bins = Array.from({ length: binCount }, (_, i) => {
    const rangeStart = round1(i * binWidth);
    const rangeEnd = round1((i + 1) * binWidth);
    const inBin = scores.filter(v => v >= rangeStart && (i === binCount - 1 ? v <= rangeEnd : v < rangeEnd)).length;
    return { rangeStart, rangeEnd, count: inBin };
  });

  const gaussian = stddev > 0
    ? Array.from({ length: 40 }, (_, i) => {
      const x = round1((rangeMax / 39) * i);
      const y = (1 / (stddev * Math.sqrt(2 * Math.PI))) * Math.exp(-((x - mean) ** 2) / (2 * variance));
      return { x, y };
    })
    : [];

  return {
    componentKey,
    componentName: component.name,
    count,
    mean: round1(mean),
    stddev: round1(stddev),
    min: round1(min),
    max: round1(max),
    bins,
    gaussian,
  };
}

export interface TermComparisonRow {
  termId: string;
  academicYear: string;
  name: string;
  status: string;
  trackId: string;
  studentCount: number;
  avgTotal: number;
  publishedPct: number;
}

/**
 * Every track of a given project type, across every term (active + archived), with aggregate marks
 * stats. `ProjectType` is a shared, globally-coded lookup (no `instituteId` of its own — same "code
 * is a config row, not a tenant field" shape as everywhere else), so two institutes could in
 * principle reference the same projectTypeId; `instituteId`, when passed, restricts the comparison
 * to that institute's own tracks (via each track's term). Omitted for admin (GD8: deliberately
 * cross-institute), required in practice for every other caller (route resolves it from
 * `req.user.instituteId`).
 */
export async function getTermComparison(projectTypeId: string, instituteId?: string): Promise<TermComparisonRow[]> {
  const tracks = await TermTrack.find({ projectTypeId }).populate('termId').lean();
  const rows: TermComparisonRow[] = [];

  for (const track of tracks) {
    const term: any = track.termId;
    if (!term) continue;
    if (instituteId && term.instituteId?.toString() !== instituteId) continue;
    const evaluations = await StudentEvaluation.find({ trackId: track._id }).lean();
    const count = evaluations.length;
    const avgTotal = count ? evaluations.reduce((s, e) => s + e.total, 0) / count : 0;
    const publishedCount = evaluations.filter(e => e.isPublished).length;

    rows.push({
      termId: term._id.toString(),
      academicYear: term.academicYear,
      name: term.name,
      status: term.status,
      trackId: track._id.toString(),
      studentCount: count,
      avgTotal: round1(avgTotal),
      publishedPct: count ? Math.round((publishedCount / count) * 100) : 0,
    });
  }

  return rows.sort((a, b) => a.academicYear.localeCompare(b.academicYear));
}
