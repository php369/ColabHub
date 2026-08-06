/**
 * Phase 8, Wave B — export framework. Verifies the phase's own criterion:
 * "export of a custom-DOM track yields correctly-named columns in CSV and
 * XLSX" — using a deliberately non-classic DOM (Review-1/Review-2/Panel
 * Review, matching P5's own custom-DOM scenario) so a pass here can't be
 * explained by coincidentally matching hardcoded CLA/External labels.
 */
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { ProjectType } from '../../models/ProjectType';
import { Term } from '../../models/Term';
import { TermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Group } from '../../models/Group';
import { Project } from '../../models/Project';
import { StudentEvaluation } from '../../models/StudentEvaluation';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack } from '../../services/termPlanService';
import {
  buildRosterRows, ROSTER_COLUMNS,
  buildMarksExport,
  rowsToCsv, rowsToXlsx,
  ExportServiceError,
} from '../../services/exportService';

const CUSTOM_DOM = {
  components: [
    { key: 'review-1', name: 'Review-1', kind: 'internal' as const, conductedMarks: 20, convertedWeight: 10, order: 1 },
    { key: 'review-2', name: 'Review-2', kind: 'internal' as const, conductedMarks: 30, convertedWeight: 15, order: 2 },
    { key: 'panel-review', name: 'Panel Review', kind: 'external' as const, conductedMarks: 100, convertedWeight: 50, order: 3 },
  ],
  gradingMode: 'internal-external' as const,
  internalSplit: 50,
  externalSplit: 50,
};

let seq = 0;
const uniqueEmail = (prefix: string) => `${prefix}${Date.now()}${++seq}@srmap.edu.in`;

describe('P8 Wave B — export framework', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      SystemConfig.deleteMany({}), User.deleteMany({}), ProjectType.deleteMany({}),
      Term.deleteMany({}), TermTrack.deleteMany({}), Enrollment.deleteMany({}),
      Group.deleteMany({}), Project.deleteMany({}), StudentEvaluation.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({ instituteId: process.env.TEST_INSTITUTE_ID, instituteName: 'Test University', allowedEmailDomains: ['srmap.edu.in'], allowlistEmails: [] });
    invalidateSystemConfigCache();
  });

  async function seedTrackWithData() {
    const projectType = await ProjectType.create({ code: `T${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
    const term = await createTerm({
      academicYear: '2026-27', name: `Term-${++seq}`, sequence: 1,
      startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15'),
    });
    const track = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: CUSTOM_DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
    });

    const faculty = await User.create({ name: 'Dr. Faculty', email: uniqueEmail('faculty'), googleId: `g-${seq}`, role: 'faculty', facultyId: `EMP${seq}`, department: 'Computer Science' });
    const student = await User.create({ name: 'Student One', email: uniqueEmail('student'), googleId: `g-${seq}`, role: 'student', studentId: `AP2022${seq}` });
    const project = await Project.create({
      projectId: `PRJ-${seq}`, title: 'Test Project', brief: 'Brief', description: 'Full description',
      termId: term._id, trackId: track._id, projectTypeId: projectType._id, department: 'Computer Science',
      facultyId: faculty._id, facultyName: faculty.name, facultyIdNumber: faculty.facultyId, status: 'assigned',
    });

    await Enrollment.create({
      userId: student._id, termId: term._id, trackId: track._id, status: 'active',
      applicationPath: 'solo', projectId: project._id, facultyId: faculty._id,
    });

    await StudentEvaluation.create({
      studentId: student._id, projectId: project._id, facultyId: faculty._id,
      termId: term._id, trackId: track._id,
      components: [
        { componentKey: 'review-1', kind: 'internal', conduct: 18, convert: 9 },
        { componentKey: 'review-2', kind: 'internal', conduct: 27, convert: 13.5 },
      ],
      isPublished: true,
    });

    return { track, term, student, faculty, project };
  }

  it('roster export lists the enrolled student with project/faculty context', async () => {
    const { track, student, faculty, project } = await seedTrackWithData();
    const rows = await buildRosterRows(track._id.toString());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: student.name, regNo: student.studentId, email: student.email,
      project: project.title, projectId: project.projectId, faculty: faculty.name,
    });

    const csv = rowsToCsv(ROSTER_COLUMNS, rows);
    expect(csv.split('\r\n')[0]).toBe('Name,Reg No,Email,Path,Group Code,Project Title,Project ID,Faculty');
    expect(csv).toContain(student.name);
  });

  it('marks export columns are the track DOM component names, not hardcoded CLA/External labels', async () => {
    const { track } = await seedTrackWithData();
    const { columns, rows } = await buildMarksExport(track._id.toString());

    expect(columns.map(c => c.label)).toEqual(['Name', 'Reg No', 'Email', 'Review-1', 'Review-2', 'Panel Review', 'Total', 'Published']);
    expect(rows).toHaveLength(1);
    expect(rows[0]['review-1']).toBe(9);
    expect(rows[0]['review-2']).toBe(13.5);
    expect(rows[0]['panel-review']).toBe(''); // ungraded external component
    expect(rows[0].total).toBe(22.5);
    expect(rows[0].published).toBe('Yes');

    const csv = rowsToCsv(columns, rows);
    const header = csv.split('\r\n')[0];
    expect(header).toBe('Name,Reg No,Email,Review-1,Review-2,Panel Review,Total,Published');
    expect(header).not.toMatch(/CLA|External/);
  });

  it('marks export throws a typed error for an unknown track', async () => {
    await expect(buildMarksExport(new mongoose.Types.ObjectId().toString())).rejects.toThrow(ExportServiceError);
  });

  it('XLSX export round-trips through a real workbook with the DOM column names in row 1', async () => {
    const { track } = await seedTrackWithData();
    const { columns, rows } = await buildMarksExport(track._id.toString());
    const buffer = await rowsToXlsx('Marks', columns, rows);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.getWorksheet('Marks')!;
    expect(sheet).toBeDefined();

    const headerRow = sheet.getRow(1).values as unknown[];
    // ExcelJS 1-indexes columns and leaves index 0 empty
    expect(headerRow.slice(1)).toEqual(['Name', 'Reg No', 'Email', 'Review-1', 'Review-2', 'Panel Review', 'Total', 'Published']);

    const dataRow = sheet.getRow(2).values as unknown[];
    expect(dataRow[4]).toBe(9); // Review-1 convert
    expect(dataRow[7]).toBe(22.5); // Total
  });
});
