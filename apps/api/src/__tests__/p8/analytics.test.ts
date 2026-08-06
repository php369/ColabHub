/**
 * Phase 8, Wave C — admin analytics: per-faculty/per-student performance,
 * mark-distribution histogram + Gaussian overlay, term-over-term comparison.
 * Verifies real numbers against a hand-computed scenario, not just "it runs".
 */
import mongoose from 'mongoose';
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
import { MeetingLog } from '../../models/MeetingLog';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack, archiveTerm, activateTerm } from '../../services/termPlanService';
import {
  getFacultyPerformance,
  getStudentPerformance,
  getMarkDistribution,
  getTermComparison,
  AnalyticsError,
} from '../../services/analyticsService';

const DOM = {
  components: [
    { key: 'review-1', name: 'Review-1', kind: 'internal' as const, conductedMarks: 20, convertedWeight: 20, order: 1 },
  ],
  gradingMode: 'internal-only' as const,
  internalSplit: 100,
  externalSplit: 0,
};

let seq = 0;
const uniqueEmail = (prefix: string) => `${prefix}${Date.now()}${++seq}@srmap.edu.in`;

describe('P8 Wave C — admin analytics', () => {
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
      MeetingLog.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({ instituteId: process.env.TEST_INSTITUTE_ID, instituteName: 'Test University', allowedEmailDomains: ['srmap.edu.in'], allowlistEmails: [] });
    invalidateSystemConfigCache();
  });

  async function makeFaculty() {
    return User.create({ name: `Dr. Faculty ${++seq}`, email: uniqueEmail('faculty'), googleId: `g-${seq}`, role: 'faculty', facultyId: `EMP${seq}`, department: 'CS' });
  }

  async function makeStudent() {
    return User.create({ name: `Student ${++seq}`, email: uniqueEmail('student'), googleId: `g-${seq}`, role: 'student', studentId: `AP2022${seq}` });
  }

  async function makeProject(term: any, track: any, faculty: any) {
    return Project.create({
      projectId: `PRJ-${++seq}`, title: `Project ${seq}`, brief: 'Brief', description: 'Full description',
      termId: term._id, trackId: track._id, projectTypeId: track.projectTypeId, department: 'CS',
      facultyId: faculty._id, facultyName: faculty.name, facultyIdNumber: faculty.facultyId, status: 'assigned',
    });
  }

  it('faculty performance: grading progress, meetings, offline count, MoM submissions', async () => {
    const projectType = await ProjectType.create({ code: `T${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
    const term = await createTerm({ academicYear: '2026-27', name: `Term-${++seq}`, sequence: 1, startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15') });
    const track = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(), dom: DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
    });

    const faculty = await makeFaculty();
    const studentA = await makeStudent();
    const studentB = await makeStudent();
    const projectA = await makeProject(term, track, faculty);
    const projectB = await makeProject(term, track, faculty);

    await Enrollment.create({ userId: studentA._id, termId: term._id, trackId: track._id, status: 'active', applicationPath: 'solo', projectId: projectA._id, facultyId: faculty._id });
    await Enrollment.create({ userId: studentB._id, termId: term._id, trackId: track._id, status: 'active', applicationPath: 'solo', projectId: projectB._id, facultyId: faculty._id });

    // Only studentA has a complete, published evaluation
    await StudentEvaluation.create({
      studentId: studentA._id, projectId: projectA._id, facultyId: faculty._id, termId: term._id, trackId: track._id,
      components: [{ componentKey: 'review-1', kind: 'internal', conduct: 18, convert: 18 }],
      isPublished: true,
    });

    await MeetingLog.create({
      type: 'supervisor', studentId: studentA._id, projectId: projectA._id, termId: term._id, trackId: track._id,
      facultyId: faculty._id, createdBy: faculty._id, attendees: [{ studentId: studentA._id, present: true }],
      mode: 'in-person', meetingDate: new Date(), startedAt: new Date(), status: 'mom-submitted', momPdfUrl: 'https://example.com/mom.pdf',
    });
    await MeetingLog.create({
      type: 'supervisor', studentId: studentB._id, projectId: projectB._id, termId: term._id, trackId: track._id,
      facultyId: faculty._id, createdBy: faculty._id, attendees: [{ studentId: studentB._id, present: false }],
      mode: 'online', meetingDate: new Date(), startedAt: new Date(), status: 'scheduled',
    });

    const rows = await getFacultyPerformance(track._id.toString());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      facultyId: faculty._id.toString(),
      studentsAssigned: 2,
      meetingsScheduled: 2,
      meetingsCompleted: 1, // only the mom-submitted one
      offlineMeetings: 1,
      momSubmitted: 1,
      evaluationsComplete: 1,
      evaluationsPublished: 1,
      gradingProgressPct: 50, // 1 of 2 students graded
    });
  });

  it('student performance: attendance, MoM meetings, and evaluation total per student', async () => {
    const projectType = await ProjectType.create({ code: `T${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
    const term = await createTerm({ academicYear: '2026-27', name: `Term-${++seq}`, sequence: 1, startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15') });
    const track = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(), dom: DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
    });
    const faculty = await makeFaculty();
    const student = await makeStudent();
    const project = await makeProject(term, track, faculty);

    await Enrollment.create({ userId: student._id, termId: term._id, trackId: track._id, status: 'active', applicationPath: 'solo', projectId: project._id, facultyId: faculty._id });
    await StudentEvaluation.create({
      studentId: student._id, projectId: project._id, facultyId: faculty._id, termId: term._id, trackId: track._id,
      components: [{ componentKey: 'review-1', kind: 'internal', conduct: 16, convert: 16 }],
      isPublished: false,
    });
    await MeetingLog.create({
      type: 'supervisor', studentId: student._id, projectId: project._id, termId: term._id, trackId: track._id,
      facultyId: faculty._id, createdBy: faculty._id, attendees: [{ studentId: student._id, present: true }],
      mode: 'online', meetingDate: new Date(), startedAt: new Date(), status: 'mom-submitted', momPdfUrl: 'https://example.com/mom.pdf',
    });

    const rows = await getStudentPerformance(track._id.toString());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      studentId: student._id.toString(), regNo: student.studentId,
      meetingsAttended: 1, momMeetings: 1, evaluationPublished: false, total: 16,
    });
  });

  it('mark distribution: correct mean/stddev/bins for a known set of scores', async () => {
    const projectType = await ProjectType.create({ code: `T${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
    const term = await createTerm({ academicYear: '2026-27', name: `Term-${++seq}`, sequence: 1, startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15') });
    const track = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(), dom: DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
    });
    const faculty = await makeFaculty();

    // Scores out of convertedWeight=20: 10, 20 -> mean 15, population stddev 5
    const scores = [10, 20];
    for (const score of scores) {
      const student = await makeStudent();
      const project = await makeProject(term, track, faculty);
      await StudentEvaluation.create({
        studentId: student._id, projectId: project._id, facultyId: faculty._id, termId: term._id, trackId: track._id,
        components: [{ componentKey: 'review-1', kind: 'internal', conduct: score, convert: score }],
        isPublished: true,
      });
    }

    const dist = await getMarkDistribution(track._id.toString(), 'review-1');
    expect(dist.componentName).toBe('Review-1');
    expect(dist.count).toBe(2);
    expect(dist.mean).toBe(15);
    expect(dist.stddev).toBe(5);
    expect(dist.min).toBe(10);
    expect(dist.max).toBe(20);
    expect(dist.bins).toHaveLength(10);
    expect(dist.bins.reduce((s, b) => s + b.count, 0)).toBe(2);
    expect(dist.gaussian.length).toBeGreaterThan(0);
  });

  it('mark distribution rejects an unknown component with a typed error', async () => {
    const projectType = await ProjectType.create({ code: `T${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
    const term = await createTerm({ academicYear: '2026-27', name: `Term-${++seq}`, sequence: 1, startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15') });
    const track = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(), dom: DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
    });
    await expect(getMarkDistribution(track._id.toString(), 'nonexistent')).rejects.toThrow(AnalyticsError);
  });

  it('term comparison aggregates across an archived and an active term for the same project type', async () => {
    const projectType = await ProjectType.create({ code: `T${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
    const faculty = await makeFaculty();

    // Term 1: archived, avg total 10
    const term1 = await createTerm({ academicYear: '2024-25', name: 'Odd', sequence: 1, startDate: new Date('2024-07-01'), endDate: new Date('2024-12-15') });
    const track1 = await addTrack(term1._id.toString(), {
      projectTypeId: projectType._id.toString(), dom: DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
    });
    const student1 = await makeStudent();
    const project1 = await makeProject(term1, track1, faculty);
    await StudentEvaluation.create({
      studentId: student1._id, projectId: project1._id, facultyId: faculty._id, termId: term1._id, trackId: track1._id,
      components: [{ componentKey: 'review-1', kind: 'internal', conduct: 10, convert: 10 }], isPublished: true,
    });
    await activateTerm(term1._id.toString());
    await archiveTerm(term1._id.toString());

    // Term 2: active, avg total 20
    const term2 = await createTerm({ academicYear: '2026-27', name: 'Odd', sequence: 1, startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15') });
    const track2 = await addTrack(term2._id.toString(), {
      projectTypeId: projectType._id.toString(), dom: DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
    });
    const student2 = await makeStudent();
    const project2 = await makeProject(term2, track2, faculty);
    await StudentEvaluation.create({
      studentId: student2._id, projectId: project2._id, facultyId: faculty._id, termId: term2._id, trackId: track2._id,
      components: [{ componentKey: 'review-1', kind: 'internal', conduct: 20, convert: 20 }], isPublished: false,
    });

    const rows = await getTermComparison(projectType._id.toString());
    expect(rows).toHaveLength(2);
    const t1Row = rows.find(r => r.termId === term1._id.toString())!;
    const t2Row = rows.find(r => r.termId === term2._id.toString())!;
    expect(t1Row).toMatchObject({ academicYear: '2024-25', status: 'archived', studentCount: 1, avgTotal: 10, publishedPct: 100 });
    expect(t2Row).toMatchObject({ academicYear: '2026-27', status: 'draft', studentCount: 1, avgTotal: 20, publishedPct: 0 });
  });
});
