/**
 * Phase 5 verification (MASTER_PLAN): submissions & grading, DOM-driven —
 * absent flag -> auto-0 + persisted reason (item 22), the manual-upload report
 * flow for solo and group submissions (item 29, D20/Phase 5R — no server-side
 * generation), and the internal-marks visibility toggle (item 16), all
 * exercised against a custom seeded DOM (2 internals named "Review-1"/
 * "Review-2" + one external "Panel Review", matching the phase's own
 * verification scenario — deliberately not the classic CLA-1/2/3/External
 * names, to prove nothing is hardcoded).
 *
 * StorageService is mocked — this is a service-level test and must not depend
 * on network access to the real Supabase bucket.
 */
import mongoose from 'mongoose';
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
import { createTerm, addTrack, finalizeTrack } from '../../services/termPlanService';
import { createGroup } from '../../services/groupService';
import { StudentEvaluationService } from '../../services/studentEvaluationService';
import { GroupSubmissionService, GroupSubmissionError } from '../../services/groupSubmissionService';
import { StorageService } from '../../services/storageService';

jest.mock('../../services/storageService', () => ({
  StorageService: { uploadFile: jest.fn() },
}));
const mockedUploadFile = StorageService.uploadFile as jest.Mock;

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

describe('P5 submissions & grading, DOM-driven', () => {
  let track: ITermTrack;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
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
    // External components are panel-owned since P6 — seeded via the admin override
    await StudentEvaluationService.updateComponentScore(student._id, null, 'panel-review', 80, faculty._id, 'admin');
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
  // Manual report upload (item 29, D20/Phase 5R) — group, leader-only
  // -------------------------------------------------------------------------

  it('group manual report upload: PDF + remarks are stored on the GroupSubmission, duplicate submission is rejected', async () => {
    const faculty = await makeFaculty('Prof D');
    const leader = await makeStudent('Leader D');
    const member2 = await makeStudent('Member D2');
    const { group } = await makeAssignedGroupProject(faculty, leader, track, member2);

    const reportFile = { url: 'https://mock-storage.test/report.pdf', name: 'report.pdf', size: 1234, contentType: 'application/pdf', storagePath: 'group_submissions/report.pdf' };

    const submission = await GroupSubmissionService.createGroupSubmission({
      groupId: group._id.toString(), componentKey: 'review-2', githubUrl: 'https://github.com/org/repo',
      comments: 'Final submission remarks', submittedBy: leader._id.toString(), reportFile,
      metadata: { ipAddress: '127.0.0.1', userAgent: 'jest' },
    });

    expect(submission.componentKey).toBe('review-2');
    expect(submission.reportFile?.url).toBe(reportFile.url);
    expect(submission.comments).toBe('Final submission remarks');

    const persisted = await GroupSubmission.findById(submission._id);
    expect(persisted).not.toBeNull();
    expect(persisted!.reportFile?.url).toBe(reportFile.url);

    await expect(
      GroupSubmissionService.createGroupSubmission({
        groupId: group._id.toString(), componentKey: 'review-2', githubUrl: 'https://github.com/org/repo',
        submittedBy: leader._id.toString(), reportFile, metadata: { ipAddress: '127.0.0.1', userAgent: 'jest' },
      })
    ).rejects.toMatchObject({ status: 409 } as Partial<GroupSubmissionError>);
  });

  it('rejects a manual report upload for a component outside the track DOM', async () => {
    const faculty = await makeFaculty('Prof E');
    const leader = await makeStudent('Leader E');
    const { group } = await makeAssignedGroupProject(faculty, leader, track);

    await expect(
      GroupSubmissionService.createGroupSubmission({
        groupId: group._id.toString(), componentKey: 'not-a-real-component', githubUrl: 'https://github.com/org/repo',
        submittedBy: leader._id.toString(), metadata: { ipAddress: '127.0.0.1', userAgent: 'jest' },
      })
    ).rejects.toMatchObject({ status: 400 } as Partial<GroupSubmissionError>);
  });
});
