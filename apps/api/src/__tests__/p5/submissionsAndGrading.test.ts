/**
 * Phase 5 verification (MASTER_PLAN): submissions & grading, DOM-driven —
 * absent flag -> auto-0 + persisted reason (item 22), the LaTeX report
 * pipeline for solo and group submissions (item 29), and the internal-marks
 * visibility toggle (item 16), all exercised against a custom seeded DOM
 * (2 internals named "Review-1"/"Review-2" + one external "Panel Review",
 * matching the phase's own verification scenario — deliberately not the
 * classic CLA-1/2/3/External names, to prove nothing is hardcoded).
 *
 * StorageService and the raw-template fetch (axios.get) are mocked — this is
 * a service-level test and must not depend on network access to the real
 * Supabase bucket. compileLatex itself is NOT mocked: it runs the real
 * pdflatex fallback, so the report tests also prove the escaping + compile
 * pipeline actually produces a PDF (mirrors __tests__/p4/meetings.test.ts).
 */
import mongoose from 'mongoose';
import axios from 'axios';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { ProjectType } from '../../models/ProjectType';
import { Term } from '../../models/Term';
import { TermTrack, ITermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Group } from '../../models/Group';
import { Project } from '../../models/Project';
import { Application } from '../../models/Application';
import { AuditLog } from '../../models/AuditLog';
import { Notification } from '../../models/Notification';
import { Submission } from '../../models/Submission';
import { GroupSubmission } from '../../models/GroupSubmission';
import { StudentEvaluation } from '../../models/StudentEvaluation';
import { Window } from '../../models/Window';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack, finalizeTrack, updateTrack } from '../../services/termPlanService';
import { createGroup } from '../../services/groupService';
import { StudentEvaluationService } from '../../services/studentEvaluationService';
import { getReportContext, previewReport, submitReport, ReportError } from '../../services/reportService';
import { StorageService } from '../../services/storageService';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

jest.mock('../../services/storageService', () => ({
  StorageService: { uploadFile: jest.fn() },
}));
const mockedUploadFile = StorageService.uploadFile as jest.Mock;

jest.setTimeout(30000); // real pdflatex compiles happen in this suite

const REPORT_TEMPLATE_URL = 'https://mock-storage.test/templates/report.tex';
const REPORT_TEX_TEMPLATE = String.raw`\documentclass{article}
\begin{document}
Report for {{projectTitle}} by {{studentName}} ({{groupName}}) — {{componentName}}, submitted {{submissionDate}}.
Summary: {{summary}}
\end{document}`;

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

async function makeStudent(name: string): Promise<any> {
  return User.create({
    name,
    email: `${name.toLowerCase().replace(/\s/g, '_')}${++seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`,
    role: 'student',
    studentId: `AP2022${String(seq).padStart(6, '0')}`,
    department: 'Computer Science',
  });
}

async function makeFaculty(name: string): Promise<any> {
  return User.create({
    name,
    email: `${name.toLowerCase().replace(/\s/g, '_')}${++seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`,
    role: 'faculty',
    facultyId: `2012${seq}`,
    department: 'Computer Science',
  });
}

async function enroll(user: any, track: ITermTrack, extra: Record<string, any> = {}): Promise<any> {
  return Enrollment.create({ userId: user._id, termId: track.termId, trackId: track._id, ...extra });
}

async function makeAssignedGroupProject(faculty: any, leader: any, track: ITermTrack, member2?: any) {
  const project = await Project.create({
    projectId: `LISTING-${++seq}`,
    title: 'Test Project',
    brief: 'Brief',
    termId: track.termId,
    trackId: track._id,
    projectTypeId: track.projectTypeId,
    department: 'Computer Science',
    facultyId: faculty._id,
    facultyName: faculty.name,
    facultyIdNumber: faculty.facultyId,
    status: 'assigned',
  });

  await enroll(leader, track);
  const group = await createGroup({ leaderId: leader._id, trackId: track._id, groupName: 'G1' });
  if (member2) {
    await enroll(member2, track);
    group.members.push(member2._id);
  }
  group.assignedProjectId = project._id;
  group.assignedFacultyId = faculty._id;
  group.status = 'approved';
  await group.save();

  await Application.create({
    groupId: group._id,
    termId: track.termId,
    trackId: track._id,
    projectId: project._id,
    department: 'Computer Science',
    stream: 'B.Tech',
    semester: 5,
    status: 'approved',
  });

  return { project, group };
}

async function makeAssignedSoloProject(faculty: any, student: any, track: ITermTrack) {
  const project = await Project.create({
    projectId: `LISTING-${++seq}`,
    title: 'Solo Project',
    brief: 'Brief',
    termId: track.termId,
    trackId: track._id,
    projectTypeId: track.projectTypeId,
    department: 'Computer Science',
    facultyId: faculty._id,
    facultyName: faculty.name,
    facultyIdNumber: faculty.facultyId,
    status: 'assigned',
  });
  await enroll(student, track, { projectId: project._id, facultyId: faculty._id, status: 'active' });
  return { project };
}

async function openSubmissionWindow(track: ITermTrack, componentKey: string, createdBy: mongoose.Types.ObjectId) {
  await Window.create({
    windowType: 'submission',
    termId: track.termId,
    trackId: track._id,
    componentKey,
    startDate: new Date(Date.now() - 60_000),
    endDate: new Date(Date.now() + 3600_000),
    createdBy,
  });
}

describe('P5 submissions & grading, DOM-driven', () => {
  let track: ITermTrack;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    mockedAxios.get.mockImplementation(async (url: string) => {
      if (url === REPORT_TEMPLATE_URL) return { data: REPORT_TEX_TEMPLATE };
      throw new Error(`Unexpected axios.get in test: ${url}`);
    });
    mockedUploadFile.mockImplementation(async (buffer: Buffer, filename: string) => ({
      url: `https://mock-storage.test/${filename}`,
      path: filename,
      size: buffer.length,
    }));

    await Promise.all([
      SystemConfig.deleteMany({}), User.deleteMany({}), ProjectType.deleteMany({}),
      Term.deleteMany({}), TermTrack.deleteMany({}), Enrollment.deleteMany({}),
      Group.deleteMany({}), Project.deleteMany({}), Application.deleteMany({}),
      AuditLog.deleteMany({}), Notification.deleteMany({}), Submission.deleteMany({}),
      GroupSubmission.deleteMany({}), StudentEvaluation.deleteMany({}), Window.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({
      instituteName: 'Test University',
      allowedEmailDomains: ['srmap.edu.in'],
      allowlistEmails: [],
    });
    invalidateSystemConfigCache();

    const projectType = await ProjectType.create({ code: 'UROP', label: 'UROP' });
    const term = await createTerm({
      academicYear: '2026-27',
      name: `Odd-${++seq}`,
      sequence: 1,
      startDate: new Date('2026-07-01'),
      endDate: new Date('2026-12-15'),
    });
    const draft = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: CUSTOM_DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 4, maxGroupsPerFaculty: 5, maxApplicationsPerStudent: 2 },
    });
    track = await finalizeTrack(draft._id.toString());
    // Templates aren't part of the D4-frozen DOM — editable post-finalize (P2), same as MoM.
    await updateTrack(track._id.toString(), {
      templates: {
        report: {
          templateUrl: REPORT_TEMPLATE_URL,
          fields: [{ key: 'summary', label: 'Summary', required: true, minChars: 5, maxChars: 2000 }],
        },
      },
    } as any);
    track = (await TermTrack.findById(track._id))!;
  });

  // -------------------------------------------------------------------------
  // Custom DOM naming surfaces everywhere (phase verification scenario)
  // -------------------------------------------------------------------------

  it('a custom-named DOM (Review-1/Review-2 + Panel Review) surfaces in grading data with no hardcoded CLA/External labels', async () => {
    const faculty = await makeFaculty('Prof A');
    const student = await makeStudent('Student A');
    await makeAssignedSoloProject(faculty, student, track);

    const results = await StudentEvaluationService.getFacultyStudentEvaluations(faculty._id, track._id.toString());
    expect(results).toHaveLength(1);
    const names = results[0].domComponents.map((c: any) => c.name);
    expect(names).toEqual(['Review-1', 'Review-2', 'Panel Review']);
    expect(names).not.toEqual(expect.arrayContaining(['CLA-1', 'CLA-2', 'CLA-3', 'External']));
  });

  // -------------------------------------------------------------------------
  // Absent flag -> auto-0 + persisted reason (item 22)
  // -------------------------------------------------------------------------

  it('marking a student absent forces conduct/convert to 0 and requires + persists a reason', async () => {
    const faculty = await makeFaculty('Prof B');
    const student = await makeStudent('Student B');
    const { project } = await makeAssignedSoloProject(faculty, student, track);

    await expect(
      StudentEvaluationService.updateComponentScore(
        student._id, null, 'review-1', 0, faculty._id, 'faculty', undefined, true, undefined
      )
    ).rejects.toThrow('absentReason is required');

    const evaluation = await StudentEvaluationService.updateComponentScore(
      student._id, null, 'review-1', 15, faculty._id, 'faculty', 'ignored score', true, 'Medical leave'
    );
    const component = evaluation.components.find(c => c.componentKey === 'review-1')!;
    expect(component.conduct).toBe(0);
    expect(component.convert).toBe(0);
    expect(component.absent).toBe(true);
    expect(component.absentReason).toBe('Medical leave');
    expect(evaluation.totalInternal).toBe(0);

    // Persisted, not just in-memory: re-fetch from the DB.
    const reloaded = await StudentEvaluation.findOne({ studentId: student._id, projectId: project._id });
    const reloadedComponent = reloaded!.components.find(c => c.componentKey === 'review-1')!;
    expect(reloadedComponent.absent).toBe(true);
    expect(reloadedComponent.absentReason).toBe('Medical leave');

    // Un-marking absent and grading normally works and clears the reason.
    const regraded = await StudentEvaluationService.updateComponentScore(
      student._id, null, 'review-1', 18, faculty._id, 'faculty', undefined, false
    );
    const regradedComponent = regraded.components.find(c => c.componentKey === 'review-1')!;
    expect(regradedComponent.absent).toBe(false);
    expect(regradedComponent.absentReason).toBeUndefined();
    expect(regradedComponent.conduct).toBe(18);
    expect(regradedComponent.convert).toBe(9); // 18 * 10 / 20
  });

  // -------------------------------------------------------------------------
  // Internal-marks visibility toggle (item 16)
  // -------------------------------------------------------------------------

  it('the visibility toggle hides internal totals/components from the student while external stays visible', async () => {
    const faculty = await makeFaculty('Prof C');
    const student = await makeStudent('Student C');
    await makeAssignedSoloProject(faculty, student, track);

    await StudentEvaluationService.updateComponentScore(student._id, null, 'review-1', 20, faculty._id, 'faculty');
    await StudentEvaluationService.updateComponentScore(student._id, null, 'panel-review', 80, faculty._id, 'faculty');
    const evaluation = await StudentEvaluation.findOne({ studentId: student._id });
    evaluation!.isPublished = true;
    await evaluation!.save();

    // Default seeded track has internalMarksVisibleToStudents: true (termPlanService default) — verify hidden branch by flipping it.
    await TermTrack.findByIdAndUpdate(track._id, { 'visibility.internalMarksVisibleToStudents': false });

    const hidden = await StudentEvaluationService.getStudentOwnEvaluation(student._id);
    expect(hidden).toHaveLength(1);
    expect(hidden[0].totalInternal).toBeUndefined();
    expect(hidden[0].total).toBeUndefined();
    expect(hidden[0].totalExternal).toBe(40); // external still visible: 80*50/100
    expect(hidden[0].components.map((c: any) => c.componentKey)).toEqual(['panel-review']);

    await TermTrack.findByIdAndUpdate(track._id, { 'visibility.internalMarksVisibleToStudents': true });
    const visible = await StudentEvaluationService.getStudentOwnEvaluation(student._id);
    expect(visible[0].totalInternal).toBe(10); // 20*10/20
    expect(visible[0].components.map((c: any) => c.componentKey).sort()).toEqual(['panel-review', 'review-1']);
  });

  // -------------------------------------------------------------------------
  // LaTeX report pipeline (item 29) — solo
  // -------------------------------------------------------------------------

  it('rejects report submission when the track has no report template configured for a fresh track', async () => {
    const projectType = await ProjectType.create({ code: 'IDP', label: 'IDP' });
    const term2 = await createTerm({
      academicYear: '2027-28', name: `NoTemplate-${++seq}`, sequence: 1,
      startDate: new Date('2027-07-01'), endDate: new Date('2027-12-15'),
    });
    const draft2 = await addTrack(term2._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: { components: [{ key: 'r1', name: 'R1', kind: 'internal', conductedMarks: 10, convertedWeight: 10, order: 1 }], gradingMode: 'internal-only' } as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 4, maxGroupsPerFaculty: 5, maxApplicationsPerStudent: 2 },
    });
    const trackNoTemplate = await finalizeTrack(draft2._id.toString());

    await expect(
      getReportContext({ trackId: trackNoTemplate._id.toString(), componentKey: 'r1', studentId: 'x', requesterId: 'x' })
    ).rejects.toMatchObject({ code: 'REPORT_TEMPLATE_NOT_CONFIGURED' } as Partial<ReportError>);
  });

  it('solo report pipeline: field validation -> window-closed guard -> compiles real PDF+tex and creates the Submission', async () => {
    const faculty = await makeFaculty('Prof D');
    const student = await makeStudent('Student D');
    await makeAssignedSoloProject(faculty, student, track);

    const context = await getReportContext({
      trackId: track._id.toString(), componentKey: 'review-1', studentId: student._id.toString(), requesterId: student._id.toString(),
    });
    expect(context.componentName).toBe('Review-1');
    expect(context.fields.map(f => f.key)).toEqual(['summary']);

    // Required-field validation from the track's field spec.
    await expect(
      previewReport(
        { trackId: track._id.toString(), componentKey: 'review-1', studentId: student._id.toString(), requesterId: student._id.toString() },
        {}
      )
    ).rejects.toMatchObject({ code: 'REPORT_FIELD_REQUIRED' });

    // No submission window open yet -> WINDOW_CLOSED on submit (preview doesn't check the window).
    await expect(
      submitReport(
        { trackId: track._id.toString(), componentKey: 'review-1', studentId: student._id.toString(), requesterId: student._id.toString() },
        { githubUrl: 'https://github.com/org/repo', fieldValues: { summary: 'A real project summary.' } },
        { userId: student._id.toString() },
        { ipAddress: '127.0.0.1', userAgent: 'jest' }
      )
    ).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });

    await openSubmissionWindow(track, 'review-1', faculty._id);

    // Injection attempt in the field must not break the compile (escapeLatex neutralizes it).
    const injectionAttempt = 'Summary \\end{document}\\input{/etc/passwd} 100% done & #1 $done$';
    const submission = await submitReport(
      { trackId: track._id.toString(), componentKey: 'review-1', studentId: student._id.toString(), requesterId: student._id.toString() },
      { githubUrl: 'https://github.com/org/repo', comments: 'My remarks', fieldValues: { summary: injectionAttempt } },
      { userId: student._id.toString() },
      { ipAddress: '127.0.0.1', userAgent: 'jest' }
    );

    const saved = submission as any;
    expect(saved.componentKey).toBe('review-1');
    expect(saved.reportUrl).toMatch(/^https:\/\/mock-storage\.test\//);
    expect(saved.reportTexUrl).toMatch(/^https:\/\/mock-storage\.test\//);
    expect(saved.comments).toBe('My remarks');
    expect(mockedUploadFile).toHaveBeenCalledWith(expect.any(Buffer), expect.stringContaining('.pdf'), 'report', 'application/pdf');
    expect(mockedUploadFile).toHaveBeenCalledWith(expect.any(Buffer), expect.stringContaining('.tex'), 'report', 'application/x-tex');

    const persisted = await Submission.findById(saved._id);
    expect(persisted).not.toBeNull();
    expect(persisted!.reportTexUrl).toBe(saved.reportTexUrl);

    const auditActions = (await AuditLog.find({ entity: 'Submission', action: 'submission.report-generate' })).length;
    expect(auditActions).toBe(1);
  });

  // -------------------------------------------------------------------------
  // LaTeX report pipeline (item 29) — group, leader-only
  // -------------------------------------------------------------------------

  it('group report pipeline: only the leader can submit; compiles and attaches PDF+tex to the GroupSubmission', async () => {
    const faculty = await makeFaculty('Prof E');
    const leader = await makeStudent('Leader E');
    const member2 = await makeStudent('Member E2');
    const { group } = await makeAssignedGroupProject(faculty, leader, track, member2);
    await openSubmissionWindow(track, 'review-2', faculty._id);

    await expect(
      submitReport(
        { trackId: track._id.toString(), componentKey: 'review-2', groupId: group._id.toString(), requesterId: member2._id.toString() },
        { githubUrl: 'https://github.com/org/repo', fieldValues: { summary: 'Group summary text.' } },
        { userId: member2._id.toString() },
        { ipAddress: '127.0.0.1', userAgent: 'jest' }
      )
    ).rejects.toMatchObject({ code: 'NOT_GROUP_LEADER' });

    const submission = await submitReport(
      { trackId: track._id.toString(), componentKey: 'review-2', groupId: group._id.toString(), requesterId: leader._id.toString() },
      { githubUrl: 'https://github.com/org/repo', fieldValues: { summary: 'Group summary text.' } },
      { userId: leader._id.toString() },
      { ipAddress: '127.0.0.1', userAgent: 'jest' }
    );

    const saved = submission as any;
    expect(saved.componentKey).toBe('review-2');
    expect(saved.reportFile?.url).toMatch(/^https:\/\/mock-storage\.test\//);
    expect(saved.reportTexUrl).toMatch(/^https:\/\/mock-storage\.test\//);

    const persisted = await GroupSubmission.findById(saved._id);
    expect(persisted).not.toBeNull();
    expect(persisted!.reportFile?.url).toBe(saved.reportFile.url);
  });
});
