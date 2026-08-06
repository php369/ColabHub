/**
 * Phase 1 domain remodel tests: term plan flow (create → track → DOM →
 * finalize/lock, D3/D4), Enrollment-based track resolution (D2), the D14
 * project-ID generator, the new role model, DOM-driven evaluation scoring,
 * and track-rule-driven group formation.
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
import { Window } from '../../models/Window';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import {
  createTerm,
  addTrack,
  updateTrack,
  finalizeTrack,
  archiveTrack,
  archiveTerm,
  TermPlanError,
} from '../../services/termPlanService';
import { generateProjectId, findUnknownTokens, nextSequence } from '../../services/projectIdService';
import { uploadStudentEligibility, uploadViewOnlyEmails } from '../../services/eligibilityUploadService';
import { getActiveEnrollments, isEnrolledInTrack, getEnrolledEmailsForTrack } from '../../services/enrollmentService';
import { checkUserAuthorization } from '../../services/authService';
import { StudentEvaluationService } from '../../services/studentEvaluationService';
import { createGroup, joinGroup } from '../../services/groupService';

const CLASSIC_DOM = {
  components: [
    { key: 'cla-1', name: 'CLA-1', kind: 'internal' as const, conductedMarks: 20, convertedWeight: 10, order: 1 },
    { key: 'cla-2', name: 'CLA-2', kind: 'internal' as const, conductedMarks: 30, convertedWeight: 15, order: 2 },
    { key: 'cla-3', name: 'CLA-3', kind: 'internal' as const, conductedMarks: 50, convertedWeight: 25, order: 3 },
    { key: 'external', name: 'External', kind: 'external' as const, conductedMarks: 100, convertedWeight: 50, order: 4 },
  ],
  gradingMode: 'internal-external' as const,
  internalSplit: 50,
  externalSplit: 50,
};

let seq = 0;
const uniqueEmail = (prefix: string) => `${prefix}${++seq}@srmap.edu.in`;

async function seedTermAndTrack() {
  const projectType = await ProjectType.create({ code: `T${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
  const term = await createTerm({
    academicYear: '2026-27',
    name: `Term-${++seq}`,
    sequence: 1,
    startDate: new Date('2026-07-01'),
    endDate: new Date('2026-12-15'),
  });
  const track = await addTrack(term._id.toString(), {
    projectTypeId: projectType._id.toString(),
    dom: CLASSIC_DOM as any,
    groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
  });
  return { projectType, term, track };
}

describe('P1 core domain remodel', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      SystemConfig.deleteMany({}),
      User.deleteMany({}),
      ProjectType.deleteMany({}),
      Term.deleteMany({}),
      TermTrack.deleteMany({}),
      Enrollment.deleteMany({}),
      Group.deleteMany({}),
      Project.deleteMany({}),
      StudentEvaluation.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({
      instituteId: process.env.TEST_INSTITUTE_ID,
      instituteName: 'Test University',
      allowedEmailDomains: ['srmap.edu.in'],
      allowlistEmails: [],
    });
    invalidateSystemConfigCache();
  });

  describe('term plan flow (D3/D4)', () => {
    it('creates a term, adds a track with a DOM, and finalizes it', async () => {
      const { track } = await seedTermAndTrack();
      expect(track.domLocked).toBe(false);
      expect(track.dom.components).toHaveLength(4);

      const finalized = await finalizeTrack(track._id.toString());
      expect(finalized.domLocked).toBe(true);
      expect(finalized.status).toBe('finalized');
    });

    it('rejects DOM edits after finalization — even direct model writes (D4)', async () => {
      const { track } = await seedTermAndTrack();
      await finalizeTrack(track._id.toString());

      // Service level
      await expect(
        updateTrack(track._id.toString(), { dom: CLASSIC_DOM as any })
      ).rejects.toThrow(TermPlanError);

      // Model level (bypassing the service entirely)
      const doc = await TermTrack.findById(track._id);
      doc!.dom.components[0].conductedMarks = 999;
      doc!.markModified('dom');
      await expect(doc!.save()).rejects.toThrow(/locked/i);
    });

    it('validates the DOM structure (duplicate keys, splits, grading mode)', async () => {
      const { term, projectType } = await seedTermAndTrack();
      const otherType = await ProjectType.create({ code: 'OTHER', label: 'Other' });

      // Duplicate component keys
      await expect(addTrack(term._id.toString(), {
        projectTypeId: otherType._id.toString(),
        dom: {
          ...CLASSIC_DOM,
          components: [CLASSIC_DOM.components[0], CLASSIC_DOM.components[0]],
        } as any,
      })).rejects.toThrow(/unique/i);

      // Splits must sum to 100
      await expect(addTrack(term._id.toString(), {
        projectTypeId: otherType._id.toString(),
        dom: { ...CLASSIC_DOM, internalSplit: 60, externalSplit: 60 } as any,
      })).rejects.toThrow(/100/);

      // internal-only cannot contain external components
      await expect(addTrack(term._id.toString(), {
        projectTypeId: otherType._id.toString(),
        dom: { ...CLASSIC_DOM, gradingMode: 'internal-only' } as any,
      })).rejects.toThrow(/internal-only/);

      // One track per (term, projectType)
      await expect(addTrack(term._id.toString(), {
        projectTypeId: projectType._id.toString(),
        dom: CLASSIC_DOM as any,
      })).rejects.toThrow(/already exists/);
    });

    it('cannot finalize an empty DOM; archive is the D4 escape hatch', async () => {
      const { term } = await seedTermAndTrack();
      const emptyType = await ProjectType.create({ code: 'EMPTY', label: 'Empty' });
      const emptyTrack = await addTrack(term._id.toString(), { projectTypeId: emptyType._id.toString() });

      await expect(finalizeTrack(emptyTrack._id.toString())).rejects.toThrow(/no DOM components/i);

      const archived = await archiveTrack(emptyTrack._id.toString());
      expect(archived.status).toBe('archived');
    });

    it('archiving a term archives its tracks (make legacy)', async () => {
      const { term, track } = await seedTermAndTrack();
      await archiveTerm(term._id.toString());

      const reloadedTerm = await Term.findById(term._id);
      const reloadedTrack = await TermTrack.findById(track._id);
      expect(reloadedTerm!.status).toBe('archived');
      expect(reloadedTrack!.status).toBe('archived');
    });
  });

  describe('roles + enrollment resolution (D2/D10/D11)', () => {
    it('User accepts only the new base roles', async () => {
      await expect(User.create({
        googleId: 'g-old-role',
        email: uniqueEmail('old'),
        role: 'idp-student' as any,
      })).rejects.toThrow();

      const viewer = await User.create({
        googleId: 'g-viewer',
        email: uniqueEmail('dean'),
        role: 'view-only',
      });
      expect(viewer.role).toBe('view-only');
    });

    it('coordinator surfaces as an effective role from the faculty flag', async () => {
      const email = uniqueEmail('coord');
      await User.create({
        googleId: 'g-coord',
        email,
        role: 'faculty',
        isCoordinator: true,
      });
      const result = await checkUserAuthorization(email);
      expect(result.isAuthorized).toBe(true);
      expect(result.role).toBe('coordinator');
    });

    it('eligibility upload maps students → (term, track) Enrollments, idempotently', async () => {
      const { term, track } = await seedTermAndTrack();
      const emails = [uniqueEmail('stu'), uniqueEmail('stu')];

      const first = await uploadStudentEligibility(emails, term._id.toString(), track._id.toString(), 'admin');
      expect(first.success).toBe(2);
      expect(first.enrolled).toBe(2);

      // Re-upload: no duplicate enrollments
      const second = await uploadStudentEligibility(emails, term._id.toString(), track._id.toString(), 'admin');
      expect(second.success).toBe(2);
      expect(second.enrolled).toBe(0);
      expect(await Enrollment.countDocuments({})).toBe(2);

      // Track resolves via Enrollment, not role
      const user = await User.findOne({ email: emails[0] });
      expect(user!.role).toBe('student');
      expect(await isEnrolledInTrack(user!._id, track._id)).toBe(true);

      // Term is draft → activate it, then active enrollments resolve
      const { activateTerm } = await import('../../services/termPlanService');
      await activateTerm(term._id.toString());
      const active = await getActiveEnrollments(user!._id);
      expect(active).toHaveLength(1);
      expect(active[0].trackId._id.toString()).toBe(track._id.toString());
    });

    it('reports enrolled emails per track for eligibility re-upload checks', async () => {
      const { term, track } = await seedTermAndTrack();
      const otherProjectType = await ProjectType.create({ code: `OT${++seq}`, label: 'Other Test Type' });
      const otherTrack = await addTrack(term._id.toString(), {
        projectTypeId: otherProjectType._id.toString(),
        dom: CLASSIC_DOM as any,
        groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
      });
      const emails = [uniqueEmail('stu'), uniqueEmail('stu')];

      await uploadStudentEligibility(emails, term._id.toString(), track._id.toString(), 'admin');
      await uploadStudentEligibility([uniqueEmail('stu')], term._id.toString(), otherTrack._id.toString(), 'admin');

      const roster = await getEnrolledEmailsForTrack(track._id.toString());
      expect(roster.sort()).toEqual([...emails].sort());

      const otherRoster = await getEnrolledEmailsForTrack(otherTrack._id.toString());
      expect(otherRoster).toHaveLength(1);
      expect(otherRoster[0]).not.toBe(emails[0]);
      expect(otherRoster[0]).not.toBe(emails[1]);
    });

    it('rejects emails outside the configured domain', async () => {
      const { term, track } = await seedTermAndTrack();
      const result = await uploadStudentEligibility(
        ['outsider@gmail.com'], term._id.toString(), track._id.toString(), 'admin'
      );
      expect(result.success).toBe(0);
      expect(result.failed).toBe(1);
    });

    it('provisions view-only users via the new upload category (D11)', async () => {
      const email = uniqueEmail('hod');
      const result = await uploadViewOnlyEmails([email], 'admin', process.env.TEST_INSTITUTE_ID as string);
      expect(result.success).toBe(1);
      const user = await User.findOne({ email });
      expect(user!.role).toBe('view-only');
    });
  });

  describe('project ID generator (D14)', () => {
    it('renders the default token pattern', async () => {
      const { track } = await seedTermAndTrack();
      const projectType = await ProjectType.findById(track.projectTypeId);
      const id = await generateProjectId(track, { batchYear: '2022', facultyIdNumber: '20125' });
      expect(id).toBe(`${projectType!.code}_2022_20125_1`);
    });

    it('increments SEQ per (track, faculty) atomically', async () => {
      const { track } = await seedTermAndTrack();
      const results = await Promise.all(
        Array.from({ length: 5 }, () => nextSequence(track._id, 'F-1'))
      );
      expect([...results].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);

      // Different faculty gets an independent counter
      expect(await nextSequence(track._id, 'F-2')).toBe(1);
    });

    it('rejects unknown tokens', () => {
      expect(findUnknownTokens('{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}')).toEqual([]);
      expect(findUnknownTokens('{TYPE}_{BOGUS}')).toEqual(['BOGUS']);
    });
  });

  describe('DOM-driven evaluation scoring', () => {
    async function seedGradedContext() {
      const { term, track } = await seedTermAndTrack();
      const faculty = await User.create({
        googleId: 'g-fac', email: uniqueEmail('fac'), role: 'faculty', facultyId: 'F100',
      });
      const student = await User.create({
        googleId: 'g-stu', email: uniqueEmail('stu'), role: 'student', studentId: `S${seq}`,
      });
      const project = await Project.create({
        projectId: `P-${seq}`,
        title: 'T', brief: 'B',
        termId: term._id, trackId: track._id, projectTypeId: track.projectTypeId,
        department: 'CSE',
        facultyId: faculty._id, facultyName: 'Fac', facultyIdNumber: 'F100',
        status: 'assigned',
      });
      const group = await Group.create({
        groupId: `GRP-${seq}`, groupCode: `AB${1000 + seq}`.slice(0, 6).padEnd(6, 'X'),
        leaderId: student._id, members: [student._id],
        termId: term._id, trackId: track._id,
        status: 'approved',
        assignedProjectId: project._id, assignedFacultyId: faculty._id,
      });
      // GD3: updateComponentScore now enforces the assessment window server-side.
      for (const component of CLASSIC_DOM.components) {
        await Window.create({
          windowType: 'assessment', termId: term._id, trackId: track._id, componentKey: component.key,
          startDate: new Date('2020-01-01'), endDate: new Date('2030-01-01'), createdBy: faculty._id,
        });
      }
      return { term, track, faculty, student, project, group };
    }

    it('computes convert + totals from the DOM weights', async () => {
      const { faculty, student, group } = await seedGradedContext();

      // CLA-1: 15/20 → 7.5/10
      let evaluation = await StudentEvaluationService.updateComponentScore(
        student._id, group._id, 'cla-1', 15, faculty._id, 'faculty'
      );
      const cla1 = evaluation.components.find(c => c.componentKey === 'cla-1');
      expect(cla1!.convert).toBe(7.5);

      // CLA-2: 30/30 → 15
      evaluation = await StudentEvaluationService.updateComponentScore(
        student._id, group._id, 'cla-2', 30, faculty._id, 'faculty'
      );
      expect(evaluation.totalInternal).toBe(22.5);

      // External: 80/100 → 40 (kind: external). Since P6 external marks are
      // owned by the panel engine; only the admin override enters them here.
      evaluation = await StudentEvaluationService.updateComponentScore(
        student._id, group._id, 'external', 80, faculty._id, 'admin'
      );
      expect(evaluation.totalExternal).toBe(40);
      expect(evaluation.total).toBe(62.5);
    });

    it('rejects out-of-range scores and unknown components', async () => {
      const { faculty, student, group } = await seedGradedContext();

      await expect(StudentEvaluationService.updateComponentScore(
        student._id, group._id, 'cla-1', 25, faculty._id, 'faculty'
      )).rejects.toThrow(/between 0 and 20/);

      await expect(StudentEvaluationService.updateComponentScore(
        student._id, group._id, 'cla-9', 10, faculty._id, 'faculty'
      )).rejects.toThrow(/not found in this track's DOM/);
    });

    it('blocks edits after publication', async () => {
      const { faculty, student, group } = await seedGradedContext();
      const evaluation = await StudentEvaluationService.updateComponentScore(
        student._id, group._id, 'cla-1', 10, faculty._id, 'faculty'
      );
      await StudentEvaluationService.setPublishStatus([evaluation._id.toString()], true, faculty._id);

      await expect(StudentEvaluationService.updateComponentScore(
        student._id, group._id, 'cla-1', 12, faculty._id, 'faculty'
      )).rejects.toThrow(/published/);
    });
  });

  describe('track-rule-driven groups', () => {
    it('requires an active enrollment to create a group; enforces maxSize from track rules', async () => {
      const { term, track } = await seedTermAndTrack();

      const outsider = await User.create({ googleId: 'g-x', email: uniqueEmail('x'), role: 'student' });
      await expect(createGroup({ leaderId: outsider._id, trackId: track._id }))
        .rejects.toThrow(/not enrolled/);

      // Enroll 4 students; track maxSize is 3
      const students = [];
      for (let i = 0; i < 4; i++) {
        const s = await User.create({ googleId: `g-m${i}-${seq}`, email: uniqueEmail('m'), role: 'student' });
        await Enrollment.create({ userId: s._id, termId: term._id, trackId: track._id, status: 'active' });
        students.push(s);
      }

      const group = await createGroup({ leaderId: students[0]._id, trackId: track._id });
      await joinGroup(students[1]._id, group.groupCode, track._id);
      await joinGroup(students[2]._id, group.groupCode, track._id);
      await expect(joinGroup(students[3]._id, group.groupCode, track._id))
        .rejects.toThrow(/full/i);

      // Membership recorded on the enrollment, not the User document
      const enrollment = await Enrollment.findOne({ userId: students[1]._id, trackId: track._id });
      expect(enrollment!.groupId!.toString()).toBe(group._id.toString());
    });
  });
});
