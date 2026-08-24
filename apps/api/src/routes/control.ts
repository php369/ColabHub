import { Router, Request, Response } from 'express';
import { logger } from '../utils/logger';
import { authenticate } from '../middleware/auth';
import { Window } from '../models/Window';
import { Submission } from '../models/Submission';
import { Project } from '../models/Project';
import { ProjectType } from '../models/ProjectType';
import { Application } from '../models/Application';
import { Group } from '../models/Group';
import { User } from '../models/User';
import { WindowService } from '../services/windowService';
import { StudentEvaluationService } from '../services/studentEvaluationService';
import { StudentEvaluation } from '../models/StudentEvaluation';
import { MeetingLog } from '../models/MeetingLog';
import { Panel } from '../models/Panel';
import { getTrackGradeReleaseEligibility } from '../services/gradeReleaseEligibilityService';
import { audit } from '../services/auditService';
import { getTermIdsForInstitute, getInstituteIdForTrack } from '../services/instituteService';
import { getInstituteTrackHealth } from '../services/instituteTrackHealthService';
import mongoose from 'mongoose';

const router: Router = Router();

/**
 * Middleware to check if user is coordinator or admin
 */
const isCoordinatorOrAdmin = (req: Request, res: Response, next: Function) => {
  if (req.user!.role === 'admin' || req.user!.role === 'institute-admin' || req.user!.isCoordinator) {
    next();
  } else {
    res.status(403).json({ message: 'Only coordinators and admins can access this resource' });
  }
};

/**
 * Read-only variant for the two stats endpoints the view-only institute-wide
 * dashboard (D11, P8) also needs — never applied to a mutating route.
 */
const isCoordinatorAdminOrViewOnly = (req: Request, res: Response, next: Function) => {
  if (req.user!.role === 'admin' || req.user!.role === 'institute-admin' || req.user!.role === 'view-only' || req.user!.isCoordinator) {
    next();
  } else {
    res.status(403).json({ message: 'Only coordinators, admins, and view-only accounts can access this resource' });
  }
};

/**
 * G8: resolves an institute filter for `Window`-family queries. Admin passes
 * an explicit `?instituteId=` (their ControlPanel picker selection) or none
 * at all (cross-institute, matching G6's "stays global" precedent for the
 * admin home dashboard); every other role is hard-pinned to their own
 * session institute regardless of what the client sends.
 */
async function resolveWindowScopeInstituteId(req: Request): Promise<string | undefined> {
  if (req.user?.role === 'admin') {
    return req.query.instituteId as string | undefined;
  }
  return req.user?.instituteId;
}

/**
 * @route   GET /api/v1/control/windows
 * @desc    Get all windows
 * @access  Private (Coordinator, Admin)
 */
router.get('/windows', authenticate, isCoordinatorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { trackId, termId, windowType, isActive } = req.query;

    // Update window statuses before fetching
    await WindowService.updateWindowStatuses();

    const query: any = {};
    if (trackId) query.trackId = trackId;
    if (termId) query.termId = termId;
    if (windowType) query.windowType = windowType;
    if (isActive !== undefined) query.isActive = isActive === 'true';

    // G8: a caller pinned to one institute (or an admin who picked one) never
    // sees another institute's windows — trackId/termId alone don't imply
    // ownership, so this is scoped independently of whichever filter above
    // is (or isn't) present.
    const scopeInstituteId = await resolveWindowScopeInstituteId(req);
    if (scopeInstituteId) {
      if (trackId) {
        const owningInstituteId = await getInstituteIdForTrack(trackId as string);
        if (owningInstituteId !== scopeInstituteId) {
          return res.json({ success: true, data: [] });
        }
      } else {
        const termIds = await getTermIdsForInstitute(scopeInstituteId);
        if (termId) {
          if (!termIds.includes(termId as string)) {
            return res.json({ success: true, data: [] });
          }
        } else {
          query.termId = { $in: termIds };
        }
      }
    }

    const windows = await Window.find(query)
      .populate('createdBy', 'name email')
      .sort({ startDate: -1 });

    res.json({
      success: true,
      data: windows
    });
  } catch (error: any) {
    logger.error('Get windows error:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'GET_WINDOWS_FAILED',
        message: 'Failed to get windows'
      }
    });
  }
});

/**
 * @route   POST /api/v1/control/windows
 * @desc    Create a new window
 * @access  Private (Coordinator, Admin)
 */
router.post('/windows', authenticate, isCoordinatorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { windowType, trackId, componentKey, startDate, endDate } = req.body;

    // Validate required fields — windows are keyed by track + optional DOM component (P1)
    if (!windowType || !trackId || !startDate || !endDate) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_REQUIRED_FIELDS',
          message: 'windowType, trackId, startDate and endDate are required'
        }
      });
    }

    // Validate dates
    if (new Date(endDate) <= new Date(startDate)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_DATES',
          message: 'End date must be after start date'
        }
      });
    }

    // The track must exist and the componentKey (if any) must be in its DOM
    const { TermTrack } = await import('../models/TermTrack');
    const track = await TermTrack.findById(trackId);
    if (!track) {
      return res.status(404).json({
        success: false,
        error: { code: 'TRACK_NOT_FOUND', message: 'Track not found' }
      });
    }
    // G8: a coordinator (or view-only-adjacent isCoordinator caller) can only
    // create windows on their own institute's tracks — admin is cross-institute.
    if (req.user!.role !== 'admin') {
      const owningInstituteId = await getInstituteIdForTrack(trackId);
      if (!owningInstituteId || owningInstituteId !== req.user!.instituteId) {
        return res.status(404).json({
          success: false,
          error: { code: 'TRACK_NOT_FOUND', message: 'Track not found' }
        });
      }
    }
    if (componentKey && !track.dom.components.some(c => c.key === componentKey)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_COMPONENT_KEY',
          message: `Component "${componentKey}" is not in this track's DOM`
        }
      });
    }

    // Check for overlapping windows
    const query: any = {
      windowType,
      trackId,
      $or: [
        { startDate: { $lte: new Date(endDate) }, endDate: { $gte: new Date(startDate) } }
      ]
    };

    // Only add componentKey to query if it's provided
    if (componentKey) {
      query.componentKey = componentKey;
    } else {
      query.componentKey = { $in: [null, undefined] };
    }

    const overlapping = await Window.findOne(query);

    if (overlapping) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'WINDOW_OVERLAP',
          message: 'Window overlaps with existing window'
        }
      });
    }

    const window = new Window({
      windowType,
      termId: track.termId,
      trackId: track._id,
      componentKey,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      createdBy: new mongoose.Types.ObjectId(req.user!.id)
    });

    await window.save();

    res.status(201).json({
      success: true,
      message: 'Window created successfully',
      data: window
    });
  } catch (error: any) {
    logger.error('Create window error:', error);
    logger.error('Error details:', {
      name: error.name,
      message: error.message,
      stack: error.stack
    });
    res.status(400).json({
      success: false,
      error: {
        code: 'CREATE_WINDOW_FAILED',
        message: error.message || 'Failed to create window'
      }
    });
  }
});

/**
 * @route   PUT /api/v1/control/windows/:id
 * @desc    Update a window
 * @access  Private (Coordinator, Admin)
 */
router.put('/windows/:id', authenticate, isCoordinatorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = req.body;

    const window = await Window.findById(req.params.id);
    if (!window) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'WINDOW_NOT_FOUND',
          message: 'Window not found'
        }
      });
    }

    // G8: same cross-institute gate as creation, resolved via the window's own trackId.
    if (req.user!.role !== 'admin') {
      const owningInstituteId = await getInstituteIdForTrack(window.trackId.toString());
      if (!owningInstituteId || owningInstituteId !== req.user!.instituteId) {
        return res.status(404).json({
          success: false,
          error: { code: 'WINDOW_NOT_FOUND', message: 'Window not found' }
        });
      }
    }

    // Validate dates if provided
    if (startDate && endDate && new Date(endDate) <= new Date(startDate)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_DATES',
          message: 'End date must be after start date'
        }
      });
    }

    if (startDate) window.startDate = new Date(startDate);
    if (endDate) window.endDate = new Date(endDate);

    await window.save();

    res.json({
      success: true,
      message: 'Window updated successfully',
      data: window
    });
  } catch (error: any) {
    logger.error('Update window error:', error);
    res.status(400).json({
      success: false,
      error: {
        code: 'UPDATE_WINDOW_FAILED',
        message: error.message || 'Failed to update window'
      }
    });
  }
});



/**
 * @route   POST /api/v1/control/grades/release
 * @desc    Release grades for a project type and assessment
 * @access  Private (Coordinator, Admin)
 */
router.post('/grades/release', authenticate, isCoordinatorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { trackId, componentKey } = req.body;

    if (!trackId) {
      return res.status(400).json({ message: 'trackId is required' });
    }

    const query: any = {
      trackId,
      isGraded: true,
      isGradeReleased: false
    };

    if (componentKey) {
      query.componentKey = componentKey;
    }

    const result = await Submission.updateMany(query, { isGradeReleased: true });

    res.json({
      success: true,
      message: `Released grades for ${result.modifiedCount} submissions`,
      data: { count: result.modifiedCount }
    });
  } catch (error: any) {
    logger.error('Release grades error:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'RELEASE_GRADES_FAILED',
        message: 'Failed to release grades'
      }
    });
  }
});

/**
 * @route   GET /api/v1/control/grades/eligibility
 * @desc    Whether a track's entire assessment cycle (every DOM component's
 *          submission + assessment windows, internal and external alike) has
 *          closed — the gate for /grades/release-final. Drives the Grade
 *          Release page's UI; the release route itself re-checks this
 *          server-side rather than trusting a disabled button.
 * @access  Private (Coordinator, Admin)
 */
router.get('/grades/eligibility', authenticate, isCoordinatorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { trackId } = req.query;

    if (!trackId || typeof trackId !== 'string' || !mongoose.Types.ObjectId.isValid(trackId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_TRACK_ID',
          message: 'A valid trackId is required'
        }
      });
    }

    const eligibility = await getTrackGradeReleaseEligibility(trackId);
    res.json({ success: true, data: eligibility });
  } catch (error: any) {
    logger.error('Grade release eligibility check failed:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'ELIGIBILITY_CHECK_FAILED',
        message: 'Failed to compute grade-release eligibility'
      }
    });
  }
});

/**
 * @route   POST /api/v1/control/grades/release-final
 * @desc    Release final grades for all students in a project type
 * @access  Private (Coordinator, Admin)
 */
router.post('/grades/release-final', authenticate, isCoordinatorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { trackId } = req.body;

    if (!trackId || !mongoose.Types.ObjectId.isValid(trackId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_TRACK_ID',
          message: 'A valid trackId is required'
        }
      });
    }

    // Server-side enforcement (D-standing rule: server validation is the
    // source of truth) — the whole assessment cycle must be closed before
    // grades make sense to release, not just "the DOM is finalized."
    const eligibility = await getTrackGradeReleaseEligibility(trackId);
    if (!eligibility.eligible) {
      const blocking = eligibility.components.filter(
        c => c.submissionWindowStatus !== 'closed' || c.assessmentWindowStatus !== 'closed'
      );
      return res.status(400).json({
        success: false,
        error: {
          code: 'ASSESSMENT_CYCLE_NOT_COMPLETE',
          message: 'Final grades cannot be released until every assessment component\'s submission and assessment windows have closed.',
          details: { components: blocking }
        }
      });
    }

    // Release final grades for all student evaluations on this track
    const result = await StudentEvaluation.updateMany(
      {
        trackId,
        isPublished: false
      },
      {
        isPublished: true,
        publishedAt: new Date(),
        publishedBy: new mongoose.Types.ObjectId(req.user!.id)
      }
    );

    // Also release grades for graded submissions on this track
    const submissionResult = await Submission.updateMany(
      {
        trackId,
        isGraded: true,
        isGradeReleased: false
      },
      {
        isGradeReleased: true
      }
    );

    const totalReleased = result.modifiedCount + submissionResult.modifiedCount;

    await audit({
      req,
      action: 'student-evaluation.release-final',
      entity: 'StudentEvaluation',
      entityId: trackId,
      after: { totalReleased, studentEvaluations: result.modifiedCount, legacySubmissions: submissionResult.modifiedCount },
    });

    res.json({
      success: true,
      message: `Released final grades for ${totalReleased} evaluations on this track`,
      data: {
        count: totalReleased,
        studentEvaluations: result.modifiedCount,
        legacySubmissions: submissionResult.modifiedCount
      }
    });
  } catch (error: any) {
    logger.error('Release final grades error:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'RELEASE_FINAL_GRADES_FAILED',
        message: 'Failed to release final grades'
      }
    });
  }
});

/**
 * @route   POST /api/v1/control/windows/update-statuses
 * @desc    Update isActive status for all windows based on current time
 * @access  Private (Coordinator, Admin)
 */
router.post('/windows/update-statuses', authenticate, isCoordinatorOrAdmin, async (req: Request, res: Response) => {
  try {
    const result = await WindowService.updateWindowStatuses();

    res.json({
      success: true,
      message: `Updated ${result.updated} window statuses`,
      data: result
    });
  } catch (error: any) {
    logger.error('Update window statuses error:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'UPDATE_STATUSES_FAILED',
        message: 'Failed to update window statuses'
      }
    });
  }
});




/**
 * @route   GET /api/v1/control/scheduler/status
 * @desc    Get scheduler service status
 * @access  Private (Coordinator, Admin)
 */
router.get('/scheduler/status', authenticate, isCoordinatorOrAdmin, async (_req: Request, res: Response) => {
  try {
    const { getJobsStatus } = await import('../worker/jobs');
    const status = getJobsStatus();

    res.json({
      success: true,
      data: status
    });
  } catch (error: any) {
    logger.error('Get scheduler status error:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'GET_SCHEDULER_STATUS_FAILED',
        message: 'Failed to get scheduler status'
      }
    });
  }
});

/**
 * @route   GET /api/v1/control/stats
 * @desc    Get dashboard statistics
 * @access  Private (Coordinator, Admin)
 */
router.get('/stats', authenticate, isCoordinatorAdminOrViewOnly, async (req: Request, res: Response) => {
  try {
    const { trackId } = req.query;
    const query: any = trackId ? { trackId } : {};

    // G8: admin's own dashboard home deliberately keeps this endpoint
    // cross-institute when no scope is picked (G6 precedent) — every other
    // role (coordinator, view-only) is hard-pinned to its own institute
    // regardless of what the client sends. `Project`/`Group`/`Application`/
    // `MeetingLog` carry a denormalized `instituteId` (G1); `Window`/
    // `StudentEvaluation`/`Submission` don't, so those are scoped via their
    // `termId` against the institute's own terms instead.
    const scopeInstituteId = req.user!.role === 'admin'
      ? (req.query.instituteId as string | undefined)
      : req.user!.instituteId;

    let institutePart: any = {};
    let termScopedPart: any = {};
    let meetingLogInstitutePart: any = {};
    if (scopeInstituteId) {
      if (trackId) {
        const owningInstituteId = await getInstituteIdForTrack(trackId as string);
        if (owningInstituteId !== scopeInstituteId) {
          return res.status(404).json({
            success: false,
            error: { code: 'TRACK_NOT_FOUND', message: 'Track not found' }
          });
        }
        // trackId already proves institute ownership — no extra filter needed.
      } else {
        institutePart = { instituteId: scopeInstituteId };
        meetingLogInstitutePart = { instituteId: scopeInstituteId };
        const termIds = await getTermIdsForInstitute(scopeInstituteId);
        termScopedPart = { termId: { $in: termIds } };
      }
    }

    const scopedProjectQuery = { ...query, ...institutePart };
    const scopedGroupQuery = { ...query, ...institutePart };
    const scopedApplicationQuery = { ...query, ...institutePart };
    const scopedWindowQuery = { ...query, ...termScopedPart };
    const scopedEvaluationQuery = { ...query, ...termScopedPart };
    const meetingLogQuery = query.trackId
      ? { trackId: query.trackId }
      : meetingLogInstitutePart;

    // Get counts
    const [
      totalProjects,
      totalGroups,
      totalApplications,
      pendingApplications,
      activeWindows,
      // New stats data sources
      groupsWithMembers,
      allEvaluationsCount,
      completedEvaluationsCount,
      allMeetingsCount,
      completedMeetingsCount,
      upcomingWindows
    ] = await Promise.all([
      Project.countDocuments(scopedProjectQuery),
      Group.countDocuments(scopedGroupQuery),
      Application.countDocuments(scopedApplicationQuery),
      Application.countDocuments({ ...scopedApplicationQuery, status: 'pending' }),
      Window.countDocuments({ ...scopedWindowQuery, isActive: true }),
      // Fetch groups to calculate average size (only need members array length)
      Group.find(scopedGroupQuery).select('members'),
      // Evaluation stats
      StudentEvaluation.countDocuments(scopedEvaluationQuery),
      StudentEvaluation.countDocuments({ ...scopedEvaluationQuery, isPublished: true }),
      // Meeting stats
      MeetingLog.countDocuments(meetingLogQuery),
      // P4 status machine: 'ended'/'mom-submitted'/'approved'/'rejected' all mean the meeting took place
      MeetingLog.countDocuments({ ...meetingLogQuery, status: { $in: ['ended', 'mom-submitted', 'approved', 'rejected'] } }),
      // Upcoming deadlines (next 14 days)
      Window.find({
        ...scopedWindowQuery,
        $or: [
          { isActive: true },
          { startDate: { $lte: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) } }
        ],
        endDate: { $gte: new Date() }
      }).sort({ endDate: 1 }).select('windowType trackId componentKey endDate startDate')
    ]);

    // Calculate Average Group Size
    const totalStudentsInGroups = groupsWithMembers.reduce((acc, group) => acc + (group.members?.length || 0), 0);
    const averageGroupSize = totalGroups > 0 ? Number((totalStudentsInGroups / totalGroups).toFixed(1)) : 0;

    // Calculate Evaluation Progress
    const evaluationProgress = {
      completed: completedEvaluationsCount,
      total: allEvaluationsCount,
      percentage: allEvaluationsCount > 0 ? Math.round((completedEvaluationsCount / allEvaluationsCount) * 100) : 0
    };

    // Calculate Meeting Completion Rate
    const meetingCompletionRate = {
      completed: completedMeetingsCount,
      total: allMeetingsCount,
      percentage: allMeetingsCount > 0 ? Math.round((completedMeetingsCount / allMeetingsCount) * 100) : 0
    };

    // Format Upcoming Deadlines
    // Format Upcoming Deadlines
    const upcomingDeadlines = upcomingWindows.map(window => {
      const now = new Date();
      const startDate = new Date(window.startDate);
      const isUpcoming = startDate > now;
      const targetDate = isUpcoming ? window.startDate : window.endDate;
      const daysLeft = Math.ceil((new Date(targetDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

      return {
        _id: window._id,
        title: `${window.componentKey ? `${window.componentKey} ` : ''}${window.windowType.replace(/([A-Z])/g, ' $1').trim()}`,
        date: targetDate, // Uses start date if upcoming, end date if active
        startDate: window.startDate,
        status: isUpcoming ? 'upcoming' as const : 'active' as const,
        daysLeft: daysLeft
      };
    });

    // Get project breakdown (by project type reference — types are config rows).
    // Resolves the projectType's own code/label rather than exposing the raw
    // ObjectId grouping key to the frontend.
    const projectsByType = await Project.aggregate([
      { $match: scopedProjectQuery },
      { $group: { _id: '$projectTypeId', count: { $sum: 1 } } },
      {
        $lookup: {
          from: ProjectType.collection.name,
          localField: '_id',
          foreignField: '_id',
          as: 'projectType'
        }
      },
      { $unwind: { path: '$projectType', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          count: 1,
          code: '$projectType.code',
          label: '$projectType.label'
        }
      }
    ]);

    // Get application breakdown
    const applicationsByStatus = await Application.aggregate([
      { $match: scopedApplicationQuery },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    // Get submission breakdown (by DOM component) — Submission has no
    // denormalized instituteId, so it's scoped the same termId-$in way as
    // Window/StudentEvaluation above.
    const submissionsByAssessment = await Submission.aggregate([
      { $match: query.trackId ? { trackId: query.trackId } : termScopedPart },
      { $group: { _id: '$componentKey', count: { $sum: 1 } } }
    ]);

    res.json({
      success: true,
      data: {
        overview: {
          totalProjects,
          totalGroups,
          totalApplications,
          pendingApplications,
          activeWindows,
          averageGroupSize,
          evaluationProgress,
          meetingCompletionRate,
          upcomingDeadlines
        },
        breakdown: {
          projectsByType,
          applicationsByStatus,
          submissionsByAssessment
        }
      }
    });
  } catch (error: any) {
    logger.error('Get stats error:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'GET_STATS_FAILED',
        message: 'Failed to get statistics'
      }
    });
  }
});

/**
 * @route   GET /api/v1/control/track-health
 * @desc    Institute-wide, per-active-track lifecycle rollup (proposal /
 *          application / submission / evaluation / meetings) — the shared
 *          Home dashboard for institute-admin and coordinator. Both roles
 *          have identical institute-wide scope (isCoordinator carries no
 *          per-track assignment), so unlike /stats there's no admin
 *          cross-institute fallback: this is a heavier roster×component
 *          aggregation, and no in-scope caller invokes it as admin.
 * @access  Private (Coordinator, Institute-Admin, Admin)
 */
router.get('/track-health', authenticate, isCoordinatorOrAdmin, async (req: Request, res: Response) => {
  try {
    const scopeInstituteId = req.user!.role === 'admin'
      ? (req.query.instituteId as string | undefined)
      : req.user!.instituteId;

    if (!scopeInstituteId) {
      return res.status(400).json({
        success: false,
        error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' }
      });
    }

    const data = await getInstituteTrackHealth(scopeInstituteId);
    res.json({ success: true, data });
  } catch (error: any) {
    logger.error('Get track health error:', error);
    res.status(500).json({
      success: false,
      error: { code: 'GET_TRACK_HEALTH_FAILED', message: 'Failed to get track health' }
    });
  }
});

/**
 * @route   GET /api/v1/control/users/stats
 * @desc    Get user statistics
 * @access  Private (Coordinator, Admin)
 */
router.get('/users/stats', authenticate, isCoordinatorAdminOrViewOnly, async (req: Request, res: Response) => {
  try {
    // M1/MD7: this endpoint is now institute-admin-reachable, and was
    // previously unscoped (a pre-existing cross-institute leak for
    // coordinator/view-only too) — admin stays cross-institute (G6
    // precedent), every other role pinned to its own institute. `User`
    // carries instituteId directly; `Panel` doesn't (only termId), so it's
    // scoped via the institute's own term ids, same as /stats above.
    const scopeInstituteId = req.user!.role === 'admin' ? undefined : req.user!.instituteId;
    const scopeQuery = scopeInstituteId ? { instituteId: scopeInstituteId } : {};
    const panelFilter = scopeInstituteId ? { termId: { $in: await getTermIdsForInstitute(scopeInstituteId) } } : {};
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      totalStudents,
      totalFaculty,
      totalCoordinators,
      totalExternalEvaluators,
      totalAdmins,
      recentSignups
    ] = await Promise.all([
      User.countDocuments(scopeQuery),
      User.countDocuments({ ...scopeQuery, role: 'student' }),
      User.countDocuments({ ...scopeQuery, role: 'faculty' }),
      User.countDocuments({ ...scopeQuery, isCoordinator: true }),
      // Panelists (P6): distinct faculty currently sitting on any evaluation panel
      Panel.distinct('members.facultyId', panelFilter).then(ids => ids.length),
      User.countDocuments({ ...scopeQuery, role: 'admin' }),
      // Institute-admin's "recent activity" widget — last 7 days, own institute only.
      User.countDocuments({ ...scopeQuery, createdAt: { $gte: sevenDaysAgo } })
    ]);

    res.json({
      totalUsers,
      totalStudents,
      totalFaculty,
      totalCoordinators,
      totalExternalEvaluators,
      totalAdmins,
      recentSignups
    });
  } catch (error: any) {
    logger.error('Get user stats error:', error);
    res.status(500).json({ message: 'Failed to get user statistics' });
  }
});

// Legacy external-evaluator management endpoints removed in P1.
// The external evaluation engine is rebuilt as tier-based panels in Phase 6 (D8/D9).

export default router;
