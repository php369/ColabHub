import mongoose from 'mongoose';
import { StudentEvaluation, IStudentEvaluation } from '../models/StudentEvaluation';
import { Group } from '../models/Group';
import { Enrollment } from '../models/Enrollment';
import { TermTrack, ITermTrack, IDomComponent } from '../models/TermTrack';
import { Submission } from '../models/Submission';
import { GroupSubmission } from '../models/GroupSubmission';
import { isWindowActive } from './windowService';
import { logger } from '../utils/logger';

/**
 * Student evaluation service (P1 rewrite): fully DOM-driven.
 *
 * The old service hardcoded SRM's CLA-1/CLA-2/CLA-3 + External structure and its
 * conversion tables (20→10, 30→15, 50→25, 100→50). All of that is now data on the
 * track's DOM: each component defines conductedMarks and convertedWeight, and the
 * conversion is a single formula:
 *
 *   convert = conduct * convertedWeight / conductedMarks   (1-decimal rounded)
 *
 * Evaluations are keyed by (studentId, projectId) and carry termId/trackId.
 */

const round1 = (n: number) => Math.round(n * 10) / 10;

function computeConvert(component: IDomComponent, conduct: number): number {
  if (conduct < 0 || conduct > component.conductedMarks) {
    throw new Error(
      `${component.name} score must be between 0 and ${component.conductedMarks}`
    );
  }
  return Math.min(
    component.convertedWeight,
    round1(conduct * component.convertedWeight / component.conductedMarks)
  );
}

export class StudentEvaluationService {

  /**
   * Update one DOM component score for a student. Creates the evaluation
   * document on first grade. Range and conversion come from the track's DOM.
   */
  static async updateComponentScore(
    studentId: mongoose.Types.ObjectId,
    groupId: mongoose.Types.ObjectId | null,
    componentKey: string,
    conductScore: number,
    facultyId: mongoose.Types.ObjectId,
    requesterRole: string,
    comments?: string,
    absent?: boolean,
    absentReason?: string
  ): Promise<IStudentEvaluation> {
    if (absent && !absentReason?.trim()) {
      throw new Error('absentReason is required when marking a student absent');
    }
    // Resolve the grading context (project + track) from the group or the
    // student's enrollment — never from the student's role.
    let projectId: mongoose.Types.ObjectId | undefined;
    let assignedFacultyId: mongoose.Types.ObjectId | undefined;
    let trackId: mongoose.Types.ObjectId | undefined;

    if (groupId) {
      const group = await Group.findById(groupId);
      if (!group) throw new Error('Group not found');
      const isMember = group.members.some(m => m.toString() === studentId.toString());
      if (!isMember) throw new Error('Student is not a member of this group');
      if (!group.assignedProjectId) throw new Error('Group must be assigned to a project before grading');
      projectId = group.assignedProjectId;
      assignedFacultyId = group.assignedFacultyId;
      trackId = group.trackId;
    } else {
      const enrollment = await Enrollment.findOne({
        userId: studentId,
        status: 'active',
        projectId: { $exists: true },
      });
      if (!enrollment || !enrollment.projectId) {
        throw new Error('Student must be assigned to a project before grading');
      }
      projectId = enrollment.projectId;
      assignedFacultyId = enrollment.facultyId;
      trackId = enrollment.trackId;
    }

    const track = await TermTrack.findById(trackId);
    if (!track) throw new Error('Track not found');

    const component = track.dom.components.find(c => c.key === componentKey);
    if (!component) {
      throw new Error(`Assessment component "${componentKey}" not found in this track's DOM`);
    }

    // External components are owned by the P6 panel engine (3 panelist marks,
    // auto-averaged). Only admin may override them through this path.
    if (component.kind === 'external' && requesterRole !== 'admin') {
      throw new Error('External marks are entered by evaluation panels, not through internal grading');
    }

    // GD3: enforce the assessment window server-side, after the structural/
    // role checks above so a wrong-role attempt still gets that error rather
    // than a misleading "window closed" (checked here — after trackId is
    // resolved from the group or the student's active enrollment — rather
    // than as route middleware, since the route only ever receives
    // studentId/groupId, never a bare trackId, so a pre-route check would
    // have to duplicate this exact resolution).
    if (!(await isWindowActive('assessment', trackId, componentKey))) {
      throw new Error(`The assessment window for "${component.name}" is currently closed`);
    }

    // Only the assigned faculty (or coordinator/admin) may grade
    const isPrivileged = requesterRole === 'coordinator' || requesterRole === 'admin';
    if (!isPrivileged && assignedFacultyId && assignedFacultyId.toString() !== facultyId.toString()) {
      throw new Error('You are not authorized to grade this student');
    }

    const convert = absent ? 0 : computeConvert(component, conductScore);
    const finalConduct = absent ? 0 : conductScore;

    let evaluation = await StudentEvaluation.findOne({ studentId, projectId });

    if (evaluation && evaluation.isPublished) {
      throw new Error('Cannot modify a published evaluation');
    }

    if (!evaluation) {
      evaluation = new StudentEvaluation({
        studentId,
        groupId: groupId ?? undefined,
        projectId,
        facultyId: assignedFacultyId ?? facultyId,
        termId: track.termId,
        trackId: track._id,
        components: [],
      });
    }

    const existing = evaluation.components.find(c => c.componentKey === componentKey);
    if (existing) {
      existing.conduct = finalConduct;
      existing.convert = convert;
      existing.kind = component.kind;
      if (comments !== undefined) existing.comments = comments;
      existing.absent = !!absent;
      existing.absentReason = absent ? absentReason : undefined;
      evaluation.markModified('components');
    } else {
      evaluation.components.push({
        componentKey,
        kind: component.kind,
        conduct: finalConduct,
        convert,
        comments,
        absent: !!absent,
        absentReason: absent ? absentReason : undefined,
      });
    }

    await evaluation.save(); // totals recomputed by the model hook
    logger.info(`Score updated: student=${studentId} component=${componentKey} conduct=${finalConduct} absent=${!!absent} by=${facultyId}`);
    return evaluation;
  }

  /**
   * Get evaluations gradeable by a faculty member, optionally filtered by track.
   * Includes the track DOM so grading UIs can render components dynamically.
   */
  static async getFacultyStudentEvaluations(
    facultyId: mongoose.Types.ObjectId,
    trackId?: string
  ): Promise<any[]> {
    try {
      const groupQuery: any = {
        assignedFacultyId: facultyId,
        assignedProjectId: { $exists: true },
      };
      if (trackId) groupQuery.trackId = trackId;

      const groups = await Group.find(groupQuery)
        .populate('members', 'name email studentId')
        .populate('assignedProjectId', 'title projectId')
        .populate('trackId');

      // Solo students: enrollments assigned to this faculty
      const enrollmentQuery: any = {
        facultyId,
        projectId: { $exists: true },
        status: 'active',
        groupId: { $exists: false },
      };
      if (trackId) enrollmentQuery.trackId = trackId;

      const soloEnrollments = await Enrollment.find(enrollmentQuery)
        .populate('userId', 'name email studentId')
        .populate('projectId', 'title projectId')
        .populate('trackId');

      const results: any[] = [];

      for (const group of groups) {
        const track = group.trackId as unknown as ITermTrack | null;
        for (const member of group.members as any[]) {
          const evaluation = await StudentEvaluation.findOne({
            studentId: member._id,
            projectId: (group.assignedProjectId as any)?._id ?? group.assignedProjectId,
          });
          results.push({
            student: member,
            group: { _id: group._id, groupCode: group.groupCode, groupName: group.groupName },
            project: group.assignedProjectId,
            trackId: track?._id ?? group.trackId,
            domComponents: track?.dom?.components ?? [],
            evaluation,
          });
        }
      }

      for (const enrollment of soloEnrollments) {
        const track = enrollment.trackId as unknown as ITermTrack | null;
        const evaluation = await StudentEvaluation.findOne({
          studentId: (enrollment.userId as any)._id,
          projectId: (enrollment.projectId as any)?._id ?? enrollment.projectId,
        });
        results.push({
          student: enrollment.userId,
          group: null,
          project: enrollment.projectId,
          trackId: track?._id ?? enrollment.trackId,
          domComponents: track?.dom?.components ?? [],
          evaluation,
        });
      }

      return results;
    } catch (error) {
      logger.error('Error getting faculty student evaluations:', error);
      return [];
    }
  }

  /**
   * Submissions + evaluation state for the faculty assessment page.
   */
  static async getSubmissionsWithEvaluations(
    facultyId: mongoose.Types.ObjectId
  ): Promise<{ submissions: any[]; assignedGroupCount: number; assignedSoloCount: number }> {
    try {
      const groups = await Group.find({ assignedFacultyId: facultyId })
        .populate('members', 'name email studentId')
        .populate('assignedProjectId', 'title projectId')
        .lean();

      const groupIds = groups.map(g => g._id);

      const [submissions, groupSubmissions] = await Promise.all([
        Submission.find({
          $or: [
            { facultyId },
            ...(groupIds.length ? [{ groupId: { $in: groupIds } }] : []),
          ],
        })
          .populate('groupId')
          .populate('studentId', 'name email studentId')
          .populate('submittedBy', 'name email')
          .sort({ submittedAt: -1 })
          .lean(),
        groupIds.length
          ? GroupSubmission.find({ groupId: { $in: groupIds } })
              .populate('groupId')
              .populate('submittedBy', 'name email')
              .sort({ submittedAt: -1 })
              .lean()
          : Promise.resolve([] as any[]),
      ]);

      const soloCount = await Enrollment.countDocuments({
        facultyId,
        status: 'active',
        projectId: { $exists: true },
        groupId: { $exists: false },
      });

      const combined = [
        ...submissions.map(s => ({ source: 'submission', ...s })),
        ...(groupSubmissions as any[]).map(s => ({ source: 'group-submission', ...s })),
      ];

      return {
        submissions: combined,
        assignedGroupCount: groups.length,
        assignedSoloCount: soloCount,
      };
    } catch (error) {
      logger.error('Error getting submissions with evaluations:', error);
      return { submissions: [], assignedGroupCount: 0, assignedSoloCount: 0 };
    }
  }

  /**
   * Student's own (published) evaluations, DOM names attached. Internal marks
   * visibility respects the track's visibility toggle (D3). External marks/
   * comments are never shown to students, full stop — not gated by `visible`
   * or publish state, just categorically excluded (GD5). `total` is
   * redefined to mean internal-only for the student response (it used to be
   * `totalInternal + totalExternal`, which leaked the external contribution
   * by subtraction even though no external component was ever rendered).
   */
  static async getStudentOwnEvaluation(
    studentId: mongoose.Types.ObjectId
  ): Promise<any[]> {
    try {
      const evaluations = await StudentEvaluation.find({ studentId, isPublished: true })
        .populate('projectId', 'title projectId')
        .populate('facultyId', 'name email');

      const results: any[] = [];
      for (const evaluation of evaluations) {
        const track = await TermTrack.findById(evaluation.trackId);
        const visible = track?.visibility?.internalMarksVisibleToStudents ?? true;

        const components = evaluation.components
          .filter(c => c.kind === 'internal' && visible)
          .map(c => {
            const dom = track?.dom.components.find(d => d.key === c.componentKey);
            return {
              componentKey: c.componentKey,
              name: dom?.name ?? c.componentKey,
              kind: c.kind,
              conduct: c.conduct,
              convert: c.convert,
              conductedMarks: dom?.conductedMarks,
              convertedWeight: dom?.convertedWeight,
              comments: c.comments,
              absent: c.absent,
              absentReason: c.absent ? c.absentReason : undefined,
            };
          });

        results.push({
          _id: evaluation._id,
          project: evaluation.projectId,
          faculty: evaluation.facultyId,
          trackId: evaluation.trackId,
          components,
          totalInternal: visible ? evaluation.totalInternal : undefined,
          total: visible ? evaluation.totalInternal : undefined,
          publishedAt: evaluation.publishedAt,
        });
      }

      return results;
    } catch (error) {
      logger.error('Error getting student own evaluation:', error);
      return [];
    }
  }

  /**
   * Bulk publish/unpublish evaluations.
   */
  static async setPublishStatus(
    evaluationIds: string[],
    isPublished: boolean,
    publishedBy: mongoose.Types.ObjectId
  ): Promise<{ updated: number }> {
    const result = await StudentEvaluation.updateMany(
      { _id: { $in: evaluationIds } },
      {
        $set: {
          isPublished,
          ...(isPublished ? { publishedAt: new Date(), publishedBy } : {}),
        },
      }
    );
    return { updated: result.modifiedCount };
  }

  /**
   * Count of published evaluations on a track.
   */
  static async getReleasedCount(trackId: string): Promise<number> {
    return StudentEvaluation.countDocuments({ trackId, isPublished: true });
  }

  /**
   * Coordinator overview: publication/completeness stats, optionally per track.
   */
  static async getCoordinatorOverview(trackId?: string): Promise<{
    evaluations: any[];
    stats: { total: number; published: number; unpublished: number; complete: number; incomplete: number };
  }> {
    const query: any = trackId ? { trackId } : {};
    const evaluations = await StudentEvaluation.find(query)
      .populate('studentId', 'name email studentId')
      .populate('projectId', 'title projectId')
      .populate('facultyId', 'name email');

    let complete = 0;
    const trackCache = new Map<string, ITermTrack | null>();
    for (const evaluation of evaluations) {
      const key = evaluation.trackId.toString();
      if (!trackCache.has(key)) {
        trackCache.set(key, await TermTrack.findById(evaluation.trackId));
      }
      const track = trackCache.get(key) ?? null;
      const expected = track?.dom.components.length ?? 0;
      if (expected > 0 && evaluation.components.length >= expected) complete++;
    }

    const published = evaluations.filter(e => e.isPublished).length;
    return {
      evaluations,
      stats: {
        total: evaluations.length,
        published,
        unpublished: evaluations.length - published,
        complete,
        incomplete: evaluations.length - complete,
      },
    };
  }
}

export default StudentEvaluationService;
