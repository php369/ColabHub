import ExcelJS from 'exceljs';
import { Enrollment } from '../models/Enrollment';
import { StudentEvaluation } from '../models/StudentEvaluation';
import { TermTrack } from '../models/TermTrack';
import { buildCsv } from '../utils/csv';

/**
 * Phase 8 export framework: column-picker driven by a track's DOM (name, reg
 * no, email, <component 1..N>, total — names as configured, never
 * hardcoded), CSV + XLSX. Panels/assignments export already shipped in P6
 * (panelService.exportCsv) — this covers rosters and marks.
 */

export interface ExportColumn {
  key: string;
  label: string;
}

export class ExportServiceError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'ExportServiceError';
  }
}

export const ROSTER_COLUMNS: ExportColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'regNo', label: 'Reg No' },
  { key: 'email', label: 'Email' },
  { key: 'applicationPath', label: 'Path' },
  { key: 'group', label: 'Group Code' },
  { key: 'project', label: 'Project Title' },
  { key: 'projectId', label: 'Project ID' },
  { key: 'faculty', label: 'Faculty' },
];

/** Roster of every active/completed enrollment in a track — all students, assigned or not. */
export async function buildRosterRows(trackId: string): Promise<Record<string, unknown>[]> {
  const enrollments = await Enrollment.find({ trackId, status: { $ne: 'withdrawn' } })
    .populate('userId', 'name email studentId')
    .populate('groupId', 'groupCode')
    .populate('projectId', 'title projectId')
    .populate('facultyId', 'name')
    .lean();

  return enrollments.map((e: any) => ({
    name: e.userId?.name ?? '',
    regNo: e.userId?.studentId ?? '',
    email: e.userId?.email ?? '',
    applicationPath: e.applicationPath ?? '',
    group: e.groupId?.groupCode ?? '',
    project: e.projectId?.title ?? '',
    projectId: e.projectId?.projectId ?? '',
    faculty: e.facultyId?.name ?? '',
  }));
}

/** Marks export: columns are exactly the track's DOM components, in DOM order, plus total. */
export async function buildMarksExport(trackId: string): Promise<{ columns: ExportColumn[]; rows: Record<string, unknown>[] }> {
  const track = await TermTrack.findById(trackId).lean();
  if (!track) throw new ExportServiceError('TRACK_NOT_FOUND', 'Track not found');

  const components = [...track.dom.components].sort((a, b) => a.order - b.order);
  const columns: ExportColumn[] = [
    { key: 'name', label: 'Name' },
    { key: 'regNo', label: 'Reg No' },
    { key: 'email', label: 'Email' },
    ...components.map(c => ({ key: c.key, label: c.name })),
    { key: 'total', label: 'Total' },
    { key: 'published', label: 'Published' },
  ];

  const evaluations = await StudentEvaluation.find({ trackId })
    .populate('studentId', 'name email studentId')
    .lean();

  const rows = evaluations.map((ev: any) => {
    const row: Record<string, unknown> = {
      name: ev.studentId?.name ?? '',
      regNo: ev.studentId?.studentId ?? '',
      email: ev.studentId?.email ?? '',
      total: ev.total,
      published: ev.isPublished ? 'Yes' : 'No',
    };
    for (const c of components) {
      const comp = (ev.components || []).find((x: any) => x.componentKey === c.key);
      row[c.key] = comp ? comp.convert : '';
    }
    return row;
  });

  return { columns, rows };
}

export const STUDENT_COLUMNS: ExportColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'studentId', label: 'Student ID' },
  { key: 'department', label: 'Department' },
  { key: 'role', label: 'Role' },
  { key: 'createdAt', label: 'Created' },
];

export const FACULTY_COLUMNS: ExportColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'facultyId', label: 'Faculty ID' },
  { key: 'department', label: 'Department' },
  { key: 'designation', label: 'Designation' },
];

export const GROUP_COLUMNS: ExportColumn[] = [
  { key: 'groupCode', label: 'Group code' },
  { key: 'members', label: 'Members' },
  { key: 'project', label: 'Project' },
  { key: 'faculty', label: 'Faculty' },
  { key: 'status', label: 'Status' },
];

export const PROJECT_COLUMNS: ExportColumn[] = [
  { key: 'projectId', label: 'Project ID' },
  { key: 'title', label: 'Title' },
  { key: 'faculty', label: 'Faculty' },
  { key: 'department', label: 'Department' },
  { key: 'status', label: 'Status' },
  { key: 'capacity', label: 'Capacity' },
];

export const APPLICATION_COLUMNS: ExportColumn[] = [
  { key: 'applicant', label: 'Applicant' },
  { key: 'project', label: 'Project' },
  { key: 'status', label: 'Status' },
  { key: 'path', label: 'Path' },
  { key: 'submittedAt', label: 'Submitted' },
];

export const WINDOW_COLUMNS: ExportColumn[] = [
  { key: 'term', label: 'Term' },
  { key: 'windowType', label: 'Window' },
  { key: 'component', label: 'Component' },
  { key: 'startDate', label: 'Opens' },
  { key: 'endDate', label: 'Closes' },
];

function isoDate(value: unknown): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

export async function buildStudentRows(instituteId: string): Promise<Record<string, unknown>[]> {
  const { User } = await import('../models/User');
  const users = await User.find({ instituteId, role: 'student' })
    .select('name email studentId department role createdAt')
    .lean();
  return users.map((u: any) => ({
    name: u.name ?? '',
    email: u.email ?? '',
    studentId: u.studentId ?? '',
    department: u.department ?? '',
    role: u.role ?? '',
    createdAt: isoDate(u.createdAt),
  }));
}

export async function buildFacultyRows(instituteId: string): Promise<Record<string, unknown>[]> {
  const { User } = await import('../models/User');
  const users = await User.find({ instituteId, role: { $in: ['faculty', 'coordinator'] } })
    .select('name email facultyId department designation role')
    .lean();
  return users.map((u: any) => ({
    name: u.name ?? '',
    email: u.email ?? '',
    facultyId: u.facultyId ?? '',
    department: u.department ?? '',
    designation: u.designation ?? u.role ?? '',
  }));
}

export async function buildGroupRows(instituteId: string): Promise<Record<string, unknown>[]> {
  const { Group } = await import('../models/Group');
  // `projectId`/`facultyId` are plain (non-populatable) virtual aliases for
  // `assignedProjectId`/`assignedFacultyId` — populating them by name throws
  // a StrictPopulateError (500) since they're not real schema paths. Only the
  // real paths are populated; the virtuals still resolve correctly off the
  // populated `assigned*` fields for the `?? ` fallback below.
  const groups = await Group.find({ instituteId })
    .populate('members', 'name studentId')
    .populate('assignedProjectId', 'title projectId')
    .populate('assignedFacultyId', 'name')
    .lean();
  return groups.map((g: any) => {
    const members = (g.members ?? []).map((m: any) => `${m.name ?? ''} (${m.studentId ?? ''})`.trim()).join('; ');
    const project = g.assignedProjectId ?? g.projectId;
    const faculty = g.assignedFacultyId ?? g.facultyId;
    return {
      groupCode: g.groupCode ?? '',
      members,
      project: project?.title ?? project?.projectId ?? '',
      faculty: faculty?.name ?? '',
      status: g.status ?? '',
    };
  });
}

export async function buildProjectRows(instituteId: string): Promise<Record<string, unknown>[]> {
  const { Project } = await import('../models/Project');
  const projects = await Project.find({ instituteId })
    .select('projectId title facultyName department status capacity')
    .lean();
  return projects.map((p: any) => ({
    projectId: p.projectId ?? '',
    title: p.title ?? '',
    faculty: p.facultyName ?? '',
    department: p.department ?? '',
    status: p.status ?? '',
    capacity: p.capacity ?? '',
  }));
}

export async function buildApplicationRows(instituteId: string): Promise<Record<string, unknown>[]> {
  const { Application } = await import('../models/Application');
  const apps = await Application.find({ instituteId })
    .populate('studentId', 'name studentId')
    .populate('groupId', 'groupCode')
    .populate('projectId', 'title projectId')
    .lean();
  return apps.map((a: any) => ({
    applicant: a.studentId?.name ?? a.groupId?.groupCode ?? '',
    project: a.projectId?.title ?? '',
    status: a.status ?? '',
    path: a.stream ?? '',
    submittedAt: isoDate(a.submittedAt ?? a.createdAt),
  }));
}

export async function buildWindowRows(instituteId: string): Promise<Record<string, unknown>[]> {
  const { Term } = await import('../models/Term');
  const { Window } = await import('../models/Window');
  const terms = await Term.find({ instituteId }).select('_id name').lean();
  const termIds = terms.map((t) => t._id);
  const termName = new Map(terms.map((t: any) => [String(t._id), t.name]));
  const windows = await Window.find({ termId: { $in: termIds } }).lean();
  return windows.map((w: any) => ({
    term: termName.get(String(w.termId)) ?? '',
    windowType: w.windowType ?? '',
    component: w.componentKey ?? '',
    startDate: isoDate(w.startDate),
    endDate: isoDate(w.endDate),
  }));
}

function slugifyForFilename(value: string): string {
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-+|-+$)/g, '');
  return slug || 'institute';
}

/** File name order per product convention: university, then export name, then an optional code (e.g. a track's short id), then date. */
export function exportFilename(instituteLabel: string, kind: string, extra: string | undefined, format: 'csv' | 'xlsx'): string {
  const date = new Date().toISOString().slice(0, 10);
  const parts = [slugifyForFilename(instituteLabel), kind, extra, date].filter((p): p is string => !!p);
  return `${parts.join('-')}.${format}`;
}

export function rowsToCsv(columns: ExportColumn[], rows: Record<string, unknown>[]): string {
  const header = columns.map(c => c.label);
  const body = rows.map(r => columns.map(c => r[c.key]));
  return buildCsv([header, ...body]);
}

export async function rowsToXlsx(sheetName: string, columns: ExportColumn[], rows: Record<string, unknown>[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31)); // Excel sheet-name cap
  sheet.columns = columns.map(c => ({ header: c.label, key: c.key, width: Math.max(12, c.label.length + 2) }));
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
