import { Submission, ISubmission } from '../models/Submission';
import { GroupSubmission } from '../models/GroupSubmission';
import { Group } from '../models/Group';
import { TermTrack } from '../models/TermTrack';
import { Enrollment } from '../models/Enrollment';
import { Window } from '../models/Window';
import { Project } from '../models/Project';
import { isWindowActive } from './windowService';
import mongoose, { Schema } from 'mongoose';
import { logger } from '../utils/logger';

// Atomic per-(track, component) sequence for submission IDs (9B.1) — mirrors
// projectIdService's counter so concurrent submissions can never collide.
interface ISubmissionIdCounter extends mongoose.Document {
  trackId: mongoose.Types.ObjectId;
  componentKey: string;
  seq: number;
}

const SubmissionIdCounterSchema = new Schema<ISubmissionIdCounter>({
  trackId: { type: Schema.Types.ObjectId, ref: 'TermTrack', required: true },
  componentKey: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});
SubmissionIdCounterSchema.index({ trackId: 1, componentKey: 1 }, { unique: true });

const SubmissionIdCounter = mongoose.model<ISubmissionIdCounter>('SubmissionIdCounter', SubmissionIdCounterSchema);

/**
 * External grading data is never shown to students, full stop — not gated by
 * release state, just categorically excluded (GD5, mirrors
 * studentEvaluationService's equivalent strip). Internal faculty grade/
 * comments only surface once `isGradeReleased` (the same flag
 * `/control/grades/release-final` flips) is true — a direct API call must
 * see the same released/unreleased state the UI already gates rendering on,
 * not the raw document.
 */
function stripExternalGradeFieldsForStudent<T extends {
  isGradeReleased?: boolean;
  facultyGrade?: number;
  externalGrade?: number;
  finalGrade?: number;
  facultyComments?: string;
  externalComments?: string;
}>(submission: T): T {
  const released = !!submission.isGradeReleased;
  return {
    ...submission,
    externalGrade: undefined,
    externalComments: undefined,
    facultyGrade: released ? submission.facultyGrade : undefined,
    finalGrade: released ? submission.finalGrade : undefined,
    facultyComments: released ? submission.facultyComments : undefined,
  };
}

export interface CreateSubmissionData {
  groupId?: string; // For group submissions
  studentId?: string; // For solo submissions
  /** Track the submission belongs to; required for solo submissions (groups carry their own) */
  trackId?: string;
  /** DOM component key from the track (replaces the old hardcoded assessment types) */
  componentKey: string;
  githubUrl: string;
  presentationUrl?: string;
  comments?: string;
  submittedBy: string;
  reportFile?: {
    url: string;
    name: string;
    size: number;
    contentType: string;
    storagePath: string; // Storage object key
  };
  presentationFile?: {
    url: string;
    name: string;
    size: number;
    contentType: string;
    storagePath: string; // Storage object key
  };
  metadata?: {
    ipAddress: string;
    userAgent: string;
  };
}

export class SubmissionService {
  /**
   * Check if user can submit for a group
   */
  static async canUserSubmit(userId: string, groupId: string): Promise<{
    canSubmit: boolean;
    reason?: string;
  }> {
    try {
      // Check if group exists
      const group = await Group.findById(groupId).populate('leaderId', '_id name email');
      if (!group) {
        return { canSubmit: false, reason: 'Group not found' };
      }

      // Check if user is a member of the group
      const memberIds = group.members.map((m: mongoose.Types.ObjectId) => m.toString());
      const isMember = memberIds.includes(userId);

      if (!isMember) {
        logger.debug('Member check failed:', {
          userId,
          memberIds,
          leaderId: group.leaderId.toString()
        });
        return { canSubmit: false, reason: 'You are not a member of this group' };
      }

      // Check if user is the group leader - handle both populated and non-populated cases
      const leaderIdStr = typeof group.leaderId === 'object' && group.leaderId._id
        ? group.leaderId._id.toString()
        : group.leaderId.toString();

      const isLeader = leaderIdStr === userId;
      if (!isLeader) {
        logger.debug('Leader check failed:', {
          userId,
          leaderId: leaderIdStr,
          match: leaderIdStr === userId
        });
        return { canSubmit: false, reason: 'Only the group leader can submit' };
      }

      // Check if group already has a submission
      const objectId = new mongoose.Types.ObjectId(groupId);
      const existingSubmission = await Submission.findOne({ groupId: objectId });
      if (existingSubmission) {
        return { canSubmit: false, reason: 'Group has already submitted' };
      }

      return { canSubmit: true };
    } catch (error) {
      logger.error('Error in canUserSubmit:', error);
      return { canSubmit: false, reason: 'Error checking eligibility' };
    }
  }

  /**
   * Get submissions for a user (both solo and group submissions)
   */
  static async getSubmissionsForUser(userId: string): Promise<any[]> {
    // 1. Find solo submissions where studentId matches the user
    const soloSubmissions = await Submission.find({ studentId: userId })
      .populate('projectId')
      .populate('facultyId')
      .populate('submittedBy')
      .sort({ submittedAt: -1 });

    // 2. Find all groups where user is a member
    const groups = await Group.find({ members: userId });
    const groupIds = groups.map(g => g._id);

    // 3. Find group submissions for these groups
    const groupSubmissions = groupIds.length > 0
      ? await Submission.find({ groupId: { $in: groupIds } })
        .populate('groupId')
        .populate('submittedBy')
        .sort({ submittedAt: -1 })
      : [];

    // 4. Combine and sort by submission date
    const allSubmissions = [...soloSubmissions, ...groupSubmissions];
    allSubmissions.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

    // Student-facing route (GET /submissions/my, rbacGuard('student')) — never
    // ship raw grade fields; see stripExternalGradeFieldsForStudent.
    return allSubmissions.map(s => stripExternalGradeFieldsForStudent(s.toObject()));
  }

  /**
   * Get submission by group ID
   */
  static async getSubmissionByGroupId(groupId: string): Promise<ISubmission | null> {
    // Convert string to ObjectId for proper comparison
    const objectId = new mongoose.Types.ObjectId(groupId);
    return await Submission.findOne({ groupId: objectId })
      .populate('groupId')
      .populate('submittedBy');
  }

  /**
   * Get submissions for faculty review
   */
  static async getSubmissionsForFaculty(facultyId: string): Promise<ISubmission[]> {
    try {
      // Find submissions where faculty is directly assigned
      const directSubmissions = await Submission.find({ facultyId })
        .populate({
          path: 'groupId',
          populate: {
            path: 'assignedProjectId',
            model: 'Project',
            select: 'title projectId type brief facultyName'
          }
        })
        .populate({
          path: 'studentId',
          populate: {
            path: 'assignedProjectId',
            model: 'Project',
            select: 'title projectId type brief facultyName'
          }
        })
        .populate('projectId', 'title projectId projectType')
        .populate('submittedBy', 'name email')
        .sort({ submittedAt: -1 });

      // Also find submissions through project assignments
      const projects = await Project.find({ facultyId });
      const projectIds = projects.map(p => p._id);

      const projectSubmissions = await Submission.find({
        projectId: { $in: projectIds },
        facultyId: { $ne: facultyId } // Avoid duplicates
      })
        .populate({
          path: 'groupId',
          populate: {
            path: 'assignedProjectId',
            model: 'Project',
            select: 'title projectId type brief facultyName'
          }
        })
        .populate({
          path: 'studentId',
          populate: {
            path: 'assignedProjectId',
            model: 'Project',
            select: 'title projectId type brief facultyName'
          }
        })
        .populate('projectId', 'title projectId projectType')
        .populate('submittedBy', 'name email')
        .sort({ submittedAt: -1 });

      // Combine and deduplicate
      const allSubmissions = [...directSubmissions, ...projectSubmissions];
      const uniqueSubmissions = allSubmissions.filter((submission, index, self) =>
        index === self.findIndex(s => s._id.toString() === submission._id.toString())
      );

      return uniqueSubmissions;
    } catch (error) {
      logger.error('Error fetching faculty submissions:', error);
      return [];
    }
  }

  /**
   * Update submission
   */
  static async updateSubmission(
    submissionId: string,
    userId: string,
    updates: Partial<CreateSubmissionData>
  ): Promise<ISubmission> {
    const submission = await Submission.findById(submissionId);

    if (!submission) {
      throw new Error('Submission not found');
    }

    // Verify user is the one who submitted
    if (submission.submittedBy.toString() !== userId) {
      throw new Error('Unauthorized to update this submission');
    }

    // Update allowed fields
    if (updates.comments !== undefined) {
      submission.comments = updates.comments;
    }

    await submission.save();
    return submission;
  }
  /**
   * Create a new submission
   */
  static async createSubmission(data: CreateSubmissionData): Promise<ISubmission> {
    let group: any = null;
    let trackId: mongoose.Types.ObjectId;
    let projectId: mongoose.Types.ObjectId | undefined;
    let facultyId: mongoose.Types.ObjectId | undefined;

    if (data.groupId) {
      // Group submission — the group carries its term/track
      group = await Group.findById(data.groupId).populate('assignedProjectId').populate('assignedFacultyId');
      if (!group) {
        throw new Error('Group not found');
      }

      // Validate submitter is group leader
      if (group.leaderId.toString() !== data.submittedBy) {
        throw new Error('Only group leader can submit');
      }

      // Check if submission already exists for this DOM component
      const groupObjectId = new mongoose.Types.ObjectId(data.groupId);
      const existingSubmission = await Submission.findOne({
        groupId: groupObjectId,
        componentKey: data.componentKey
      });
      if (existingSubmission) {
        throw new Error(`Group has already submitted for ${data.componentKey}`);
      }

      trackId = group.trackId;
    } else if (data.studentId) {
      // Solo submission — the track comes from the student's enrollment
      const studentObjectId = new mongoose.Types.ObjectId(data.studentId);

      // Validate submitter is the student
      if (data.studentId !== data.submittedBy) {
        throw new Error('You can only submit for yourself');
      }

      if (!data.trackId) {
        throw new Error('trackId is required for solo submissions');
      }

      const enrollment = await Enrollment.findOne({
        userId: studentObjectId,
        trackId: data.trackId,
        status: 'active'
      });
      if (!enrollment) {
        throw new Error('You are not enrolled in this track');
      }

      // Check if submission already exists for this DOM component
      const existingSubmission = await Submission.findOne({
        studentId: studentObjectId,
        trackId: data.trackId,
        componentKey: data.componentKey
      });
      if (existingSubmission) {
        throw new Error(`You have already submitted for ${data.componentKey}`);
      }

      trackId = new mongoose.Types.ObjectId(data.trackId);
    } else {
      throw new Error('Either groupId or studentId is required');
    }

    // Resolve the DOM component from the track (validates the key and gives us the kind)
    const track = await TermTrack.findById(trackId);
    if (!track) {
      throw new Error('Track not found');
    }
    const component = track.dom.components.find(c => c.key === data.componentKey);
    if (!component) {
      throw new Error(`Unknown assessment component "${data.componentKey}" for this track`);
    }

    // GD3: enforce the submission window server-side. Checked here (after
    // trackId is resolved from the group or the student's enrollment) rather
    // than as route middleware, since the route only carries a bare trackId
    // for solo submissions — group submissions resolve it from the group,
    // and duplicating that resolution in middleware risks it disagreeing
    // with the resolution above.
    if (!(await isWindowActive('submission', trackId, data.componentKey))) {
      throw new Error(`The submission window for "${component.name}" is currently closed`);
    }

    // Get project and faculty details
    if (group) {
      // Group submission - get project details from group
      if (group.assignedProjectId) {
        const project = group.assignedProjectId as any;
        projectId = project._id;
        facultyId = project.facultyId;
      }

      if (group.assignedFacultyId) {
        facultyId = (group.assignedFacultyId as any)._id || group.assignedFacultyId;
      }
    } else {
      // Solo submission - project details will be assigned later by coordinator
      // For now, we'll use placeholder values
    }

    // If no project or faculty assigned, create a placeholder
    // This allows submissions before formal project assignment
    if (!projectId) {
      // Create a temporary project ID - in production, you'd want to handle this differently
      projectId = new mongoose.Types.ObjectId();
    }

    if (!facultyId) {
      // Use a placeholder faculty ID - in production, coordinator would assign later
      facultyId = new mongoose.Types.ObjectId();
    }

    // Generate unique submission ID
    const submissionId = await this.generateSubmissionId(trackId, data.componentKey);

    // Create submission
    const submissionData: any = {
      submissionId,
      projectId,
      termId: track.termId,
      trackId: track._id,
      componentKey: component.key,
      componentKind: component.kind,
      githubLink: data.githubUrl,
      reportUrl: data.reportFile?.url || '',
      pptUrl: data.presentationUrl || data.presentationFile?.url || '',
      submittedBy: data.submittedBy,
      facultyId,
    };

    // Add either groupId or studentId
    if (data.groupId) {
      submissionData.groupId = data.groupId;
    } else {
      submissionData.studentId = data.studentId;
    }

    // Add additional fields
    submissionData.submittedAt = new Date();
    submissionData.comments = data.comments;
    submissionData.metadata = data.metadata;
    submissionData.isFrozen = true;
    submissionData.isGraded = false;
    submissionData.isGradeReleased = false;

    const submission = new Submission(submissionData);
    await submission.save();

    // Update group status to frozen after submission (only for group submissions)
    if (data.groupId && group && group.status !== 'frozen') {
      group.status = 'frozen';
      await group.save();
      logger.debug(`Group ${group._id} status updated to frozen after submission`);
    }

    return submission;
  }

  /**
   * Get submission by ID
   */
  static async getSubmissionById(submissionId: string): Promise<ISubmission | null> {
    return await Submission.findById(submissionId)
      .populate('groupId')
      .populate('studentId')
      .populate('projectId')
      .populate('facultyId')
      .populate('submittedBy');
  }

  /**
   * Get submissions for a group
   */
  static async getGroupSubmissions(groupId: string): Promise<ISubmission[]> {
    return await Submission.find({ groupId })
      .populate('projectId')
      .populate('facultyId')
      .sort({ submittedAt: -1 });
  }

  /**
   * Get submissions for a student
   */
  static async getStudentSubmissions(studentId: string): Promise<ISubmission[]> {
    return await Submission.find({ studentId })
      .populate('projectId')
      .populate('facultyId')
      .sort({ submittedAt: -1 });
  }

  /**
   * Get submissions for faculty to grade
   */
  static async getFacultySubmissions(facultyId: string): Promise<ISubmission[]> {
    return await Submission.find({ facultyId })
      .populate('groupId')
      .populate('studentId')
      .populate('projectId')
      .populate('submittedBy')
      .sort({ submittedAt: -1 });
  }

  /**
   * Grade a submission (faculty)
   */
  static async gradeFacultySubmission(
    submissionId: string,
    facultyId: string,
    grade: number
  ): Promise<ISubmission> {
    const submission = await Submission.findById(submissionId);

    if (!submission) {
      throw new Error('Submission not found');
    }

    if (submission.facultyId.toString() !== facultyId) {
      throw new Error('Unauthorized to grade this submission');
    }

    if (grade < 0 || grade > 100) {
      throw new Error('Grade must be between 0 and 100');
    }

    submission.facultyGrade = grade;
    await submission.save();

    return submission;
  }

  // Legacy gradeExternalSubmission removed in P6 — external marks are entered
  // by panelists via panelService.enterMark and averaged into StudentEvaluation.

  /**
   * Release grades for a track (coordinator only)
   */
  static async releaseGrades(
    trackId: string | mongoose.Types.ObjectId,
    componentKey?: string
  ): Promise<number> {
    const query: any = {
      trackId,
      isGraded: true,
      isGradeReleased: false
    };

    if (componentKey) {
      query.componentKey = componentKey;
    }

    const result = await Submission.updateMany(
      query,
      { isGradeReleased: true }
    );

    return result.modifiedCount;
  }

  /**
   * Check if submission window is open
   */
  static async checkSubmissionWindow(
    trackId: string | mongoose.Types.ObjectId,
    componentKey: string
  ): Promise<boolean> {
    const now = new Date();

    const window = await Window.findOne({
      windowType: 'submission',
      trackId,
      componentKey,
      startDate: { $lte: now },
      endDate: { $gte: now }
    });

    return !!window;
  }

  /**
   * Generate unique submission ID via an atomic counter (9B.1 readiness sweep
   * item 2 — the old `countDocuments + 1` produced duplicate IDs under
   * deadline-burst concurrency; same upsert+$inc pattern as projectIdService).
   */
  private static async generateSubmissionId(
    trackId: string | mongoose.Types.ObjectId,
    componentKey: string
  ): Promise<string> {
    const prefix = `SUB-${componentKey.toUpperCase()}`;
    const counter = await SubmissionIdCounter.findOneAndUpdate(
      { trackId, componentKey },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );

    let seq = counter.seq;
    if (seq === 1) {
      // Freshly created counter on a track that may already hold pre-counter
      // submissions: continue their sequence instead of restarting at 1.
      const existing = await Submission.countDocuments({ trackId, componentKey });
      if (existing >= seq) {
        const bumped = await SubmissionIdCounter.findOneAndUpdate(
          { trackId, componentKey },
          { $max: { seq: existing + 1 } },
          { new: true }
        );
        seq = bumped?.seq ?? existing + 1;
      }
    }

    return `${prefix}-${String(seq).padStart(5, '0')}`;
  }

  /**
   * Get all submissions for a student (both solo and group submissions), optionally filtered by assessment type
   */
  static async getAllStudentSubmissions(studentId: string, componentKey?: string): Promise<any[]> {
    try {
      const allSubmissions: any[] = [];

      // Build query for DOM-component filtering
      const assessmentQuery = componentKey ? { componentKey } : {};

      // 1. Get solo submissions from Submission model
      const soloSubmissions = await Submission.find({
        studentId,
        ...assessmentQuery
      })
        .populate('projectId')
        .populate('facultyId')
        .sort({ submittedAt: -1 })
        .lean();

      // Transform solo submissions to consistent format. This is the
      // student-facing method (GET /submissions/student/:studentId, called
      // for the caller's own id) — strip external grading data the same way
      // getSubmissionsForUser does; see stripExternalGradeFieldsForStudent.
      soloSubmissions.forEach(submission => {
        allSubmissions.push(stripExternalGradeFieldsForStudent({
          _id: submission._id,
          submissionType: 'solo',
          componentKey: submission.componentKey,
          componentKind: submission.componentKind,
          githubLink: submission.githubLink,
          reportUrl: submission.reportUrl,
          pptUrl: submission.pptUrl || submission.presentationUrl,
          submittedAt: submission.submittedAt,
          submittedBy: submission.submittedBy,
          isGraded: submission.isGraded,
          isGradeReleased: submission.isGradeReleased,
          facultyGrade: submission.facultyGrade,
          externalGrade: submission.externalGrade,
          finalGrade: submission.finalGrade,
          facultyComments: submission.facultyComments,
          externalComments: submission.externalComments,
          projectId: submission.projectId,
          facultyId: submission.facultyId,
          comments: submission.comments
        }));
      });

      // 2. Get group submissions from GroupSubmission model
      // First find groups where the student is a member
      const userGroups = await Group.find({
        members: studentId
      }).select('_id').lean();

      if (userGroups.length > 0) {
        const groupIds = userGroups.map(group => group._id);

        // Build query for group submissions with DOM-component filtering
        const groupQuery: any = { groupId: { $in: groupIds } };
        if (componentKey) {
          groupQuery.componentKey = componentKey;
        }

        const groupSubmissions = await GroupSubmission.find(groupQuery)
          .populate('submittedBy', 'name email')
          .populate('groupId')
          .sort({ submittedAt: -1 })
          .lean();

        // Transform group submissions to consistent format
        groupSubmissions.forEach(submission => {
          allSubmissions.push({
            _id: submission._id,
            submissionType: 'group',
            componentKey: submission.componentKey,
            githubLink: submission.githubUrl,
            reportUrl: submission.reportFile?.url,
            pptUrl: submission.presentationFile?.url || submission.presentationUrl,
            submittedAt: submission.submittedAt,
            submittedBy: submission.submittedBy,
            groupId: submission.groupId,
            isGraded: false, // GroupSubmissions don't have grading yet
            isGradeReleased: false,
            comments: submission.comments
          });
        });
      }

      // Sort all submissions by submission date (most recent first)
      allSubmissions.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

      return allSubmissions;
    } catch (error) {
      logger.error('Error fetching all student submissions:', error);
      return [];
    }
  }

  /**
   * Get all submissions for faculty review (both solo and group submissions)
   */
  static async getAllSubmissionsForFaculty(facultyId: string): Promise<any[]> {
    try {
      const allSubmissions: any[] = [];

      // 1. Get solo submissions from Submission model
      const soloSubmissions = await SubmissionService.getSubmissionsForFaculty(facultyId);

      // Transform solo submissions
      soloSubmissions.forEach(submission => {
        allSubmissions.push({
          _id: submission._id,
          submissionType: 'solo',
          componentKey: submission.componentKey,
          componentKind: submission.componentKind,
          githubLink: submission.githubLink,
          reportUrl: submission.reportUrl,
          pptUrl: submission.pptUrl || submission.presentationUrl,
          submittedAt: submission.submittedAt,
          submittedBy: submission.submittedBy,
          studentId: submission.studentId,
          isGraded: submission.isGraded,
          isGradeReleased: submission.isGradeReleased,
          facultyGrade: submission.facultyGrade,
          externalGrade: submission.externalGrade,
          finalGrade: submission.finalGrade,
          facultyComments: submission.facultyComments,
          externalComments: submission.externalComments,
          projectId: submission.projectId,
          facultyId: submission.facultyId,
          comments: submission.comments
        });
      });

      // 2. Get group submissions where faculty is assigned to the group's project
      // Find groups assigned to this faculty
      const facultyGroups = await Group.find({ assignedFacultyId: facultyId })
        .populate('members.user', 'name email studentId')
        .populate('assignedProjectId', 'title projectId type brief facultyName'); // Populate project details

      if (facultyGroups.length > 0) {
        const groupIds = facultyGroups.map(group => group._id);

        const groupSubmissions = await GroupSubmission.find({
          groupId: { $in: groupIds }
        })
          .populate('submittedBy', 'name email')
          .populate({
            path: 'groupId',
            populate: {
              path: 'assignedProjectId',
              model: 'Project',
              select: 'title projectId type brief facultyName'
            }
          })
          .sort({ submittedAt: -1 });

        // Transform group submissions
        groupSubmissions.forEach(submission => {
          const group = facultyGroups.find(g => g._id.toString() === submission.groupId._id.toString());

          allSubmissions.push({
            _id: submission._id,
            submissionType: 'group',
            componentKey: submission.componentKey,
            githubLink: submission.githubUrl,
            reportUrl: submission.reportFile?.url,
            presentationUrl: submission.presentationFile?.url || submission.presentationUrl,
            submittedAt: submission.submittedAt,
            submittedBy: submission.submittedBy,
            groupId: {
              _id: submission.groupId._id,
              groupCode: group?.groupCode,
              members: group?.members,
              assignedProjectId: group?.assignedProjectId
            },
            isGraded: false, // GroupSubmissions don't have grading yet
            isGradeReleased: false,
            comments: submission.comments,
            // Include project info directly for easier access
            projectId: group?.assignedProjectId
          });
        });
      }

      // Sort all submissions by submission date (most recent first)
      allSubmissions.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

      return allSubmissions;
    } catch (error) {
      logger.error('Error fetching all faculty submissions:', error);
      return [];
    }
  }
  /**
   * Get submission statistics
   */
  static async getSubmissionStats(trackId?: string | mongoose.Types.ObjectId) {
    const query = trackId ? { trackId: new mongoose.Types.ObjectId(trackId.toString()) } : {};

    const total = await Submission.countDocuments(query);
    const graded = await Submission.countDocuments({ ...query, isGraded: true });
    const released = await Submission.countDocuments({ ...query, isGradeReleased: true });

    const byAssessment = await Submission.aggregate([
      { $match: query },
      { $group: { _id: '$componentKey', count: { $sum: 1 } } }
    ]);

    return {
      total,
      graded,
      released,
      pending: total - graded,
      byAssessment
    };
  }
}