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
