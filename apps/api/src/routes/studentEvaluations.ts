import express from 'express';
import mongoose from 'mongoose';
import { StudentEvaluationService } from '../services/studentEvaluationService';
import { authenticate } from '../middleware/auth';
import { rbacGuard } from '../middleware/rbac';
import { validateRequest } from '../middleware/validation';
import { audit } from '../services/auditService';
import { logger } from '../utils/logger';
import Joi from 'joi';

const router: express.Router = express.Router();

const objectIdValidator = (value: any, helpers: any) => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    return helpers.error('any.invalid');
  }
  return value;
};

// Component scores are DOM-driven (P1): the componentKey references the track's
// DOM and the valid score range comes from that component's conductedMarks.
const updateScoreSchema = Joi.object({
  studentId: Joi.string().required().custom(objectIdValidator),
  groupId: Joi.string().allow(null, '').optional().custom((value: any, helpers: any) => {
    if (value && !mongoose.Types.ObjectId.isValid(value)) {
      return helpers.error('any.invalid');
    }
    return value;
  }),
  componentKey: Joi.string().pattern(/^[a-z0-9][a-z0-9-]*$/).max(50).required(),
  conductScore: Joi.number().min(0).when('absent', { is: true, then: Joi.optional(), otherwise: Joi.required() }),
  comments: Joi.string().max(1000).allow('').optional(),
  absent: Joi.boolean().optional(),
  absentReason: Joi.string().max(500).allow('', null).when('absent', { is: true, then: Joi.string().max(500).required() })
});

/**
 * PUT /api/student-evaluations/score
 * Update one DOM-component score for a student (replaces the old
 * /internal/score + /external/score pair, which hardcoded CLA components).
 */
router.put(
  '/score',
  authenticate,
  rbacGuard('faculty', 'coordinator', 'admin'),
  validateRequest(updateScoreSchema),
  async (req, res) => {
    try {
      const { studentId, groupId, componentKey, conductScore, comments, absent, absentReason } = req.body;
      const facultyId = req.user!.id;

      const result = await StudentEvaluationService.updateComponentScore(
        new mongoose.Types.ObjectId(studentId),
        groupId ? new mongoose.Types.ObjectId(groupId) : null,
        componentKey,
        conductScore ?? 0,
        new mongoose.Types.ObjectId(facultyId),
        req.user!.role,
        comments,
        absent,
        absentReason
      );

      await audit({
        req,
        action: 'student-evaluation.score-update',
        entity: 'StudentEvaluation',
        entityId: result._id,
        termId: result.termId,
        after: { studentId, componentKey, conductScore, absent, absentReason },
      });

      res.json({
        success: true,
        message: `Score for ${componentKey} updated successfully`,
        data: result
      });

    } catch (error) {
      logger.error('Error updating student component score:', error);

      if (error instanceof Error) {
        if (error.message.includes('not found')) {
          return res.status(404).json({ success: false, message: error.message });
        }

        if (error.message.includes('not authorized') ||
          error.message.includes('must be between') ||
          error.message.includes('must be assigned') ||
          error.message.includes('not a member') ||
          error.message.includes('absentReason is required')) {
          return res.status(400).json({ success: false, message: error.message });
        }

        if (error.message.includes('published')) {
          return res.status(403).json({ success: false, message: error.message });
        }

        return res.status(500).json({
          success: false,
          message: error.message || 'Failed to update student score'
        });
      }

      res.status(500).json({ success: false, message: 'Failed to update student score' });
    }
  }
);

/**
 * GET /api/student-evaluations/faculty
 * Get student evaluations for faculty grading (with DOM components attached)
 */
router.get(
  '/faculty',
  authenticate,
  rbacGuard('faculty', 'coordinator', 'admin'),
  async (req, res) => {
    try {
      const facultyId = req.user!.id;
      const { trackId } = req.query;

      const evaluations = await StudentEvaluationService.getFacultyStudentEvaluations(
        new mongoose.Types.ObjectId(facultyId),
        trackId as string | undefined
      );

      res.json({
        success: true,
        data: evaluations,
        message: evaluations.length === 0 ? 'No student evaluations are available yet.' : undefined
      });

    } catch (error) {
      logger.error('Error getting faculty student evaluations:', error);
      res.status(500).json({ success: false, message: 'Failed to get student evaluations' });
    }
  }
);

/**
 * GET /api/student-evaluations/submissions
 * Get submissions with student evaluation data for faculty assessment page
 */
router.get(
  '/submissions',
  authenticate,
  rbacGuard('faculty', 'coordinator', 'admin'),
  async (req, res) => {
    try {
      const facultyId = req.user!.id;

      const { submissions, assignedGroupCount, assignedSoloCount } = await StudentEvaluationService.getSubmissionsWithEvaluations(
        new mongoose.Types.ObjectId(facultyId)
      );

      res.json({
        success: true,
        data: {
          submissions,
          assignedGroupCount,
          assignedSoloCount
        },
        message: submissions.length === 0 ? 'No submissions are available yet.' : undefined
      });

    } catch (error) {
      logger.error('Error getting submissions with evaluations:', error);
      res.status(500).json({ success: false, message: 'Failed to get submissions' });
    }
  }
);

/**
 * GET /api/student-evaluations/my
 * Get student's own evaluations
 */
router.get(
  '/my',
  authenticate,
  rbacGuard('student'),
  async (req, res) => {
    try {
      const studentId = req.user!.id;

      const evaluations = await StudentEvaluationService.getStudentOwnEvaluation(
        new mongoose.Types.ObjectId(studentId)
      );

      res.json({
        success: true,
        evaluations: evaluations
      });

    } catch (error) {
      logger.error('Error getting student own evaluation:', error);
      res.status(500).json({ success: false, message: 'Failed to get evaluations' });
    }
  }
);

/**
 * GET /api/student-evaluations/faculty/:facultyId
 * Get evaluations assigned to faculty for grading
 */
router.get(
  '/faculty/:facultyId',
  authenticate,
  rbacGuard('faculty', 'coordinator', 'admin'),
  async (req, res) => {
    try {
      const { facultyId } = req.params;
      const { trackId } = req.query;

      if (!mongoose.Types.ObjectId.isValid(facultyId)) {
        return res.status(400).json({ success: false, message: 'Invalid faculty ID' });
      }

      // Faculty can only view their own evaluations, coordinators/admins can view any
      if (req.user!.role === 'faculty' && req.user!.id !== facultyId) {
        return res.status(403).json({ success: false, message: 'Can only view your own evaluations' });
      }

      const evaluations = await StudentEvaluationService.getFacultyStudentEvaluations(
        new mongoose.Types.ObjectId(facultyId),
        trackId as string | undefined
      );

      res.json({
        success: true,
        data: evaluations,
        message: evaluations.length === 0 ? 'No student evaluations are available yet.' : undefined
      });

    } catch (error) {
      logger.error('Error getting faculty student evaluations:', error);
      res.status(500).json({ success: false, message: 'Failed to get student evaluations' });
    }
  }
);

/**
 * GET /api/student-evaluations/external-assignments/:facultyId
 * Get evaluations assigned to external faculty (legacy — replaced by P6 panels)
 */
router.get(
  '/external-assignments/:facultyId',
  authenticate,
  rbacGuard('faculty', 'coordinator', 'admin'),
  async (req, res) => {
    try {
      const { facultyId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(facultyId)) {
        return res.status(400).json({ success: false, message: 'Invalid faculty ID' });
      }

      // Faculty can only view their own assignments, coordinators/admins can view any
      if (req.user!.role === 'faculty' && req.user!.id !== facultyId) {
        return res.status(403).json({
          success: false,
          message: 'Can only view your own external evaluator assignments'
        });
      }

      const assignments = await StudentEvaluationService.getExternalEvaluatorAssignmentsForFaculty(
        new mongoose.Types.ObjectId(facultyId)
      );

      res.json({
        success: true,
        data: assignments,
        message: assignments.length > 0
          ? `Found ${assignments.length} external evaluator assignments`
          : 'You have not been assigned as an external evaluator for any projects yet.'
      });

    } catch (error) {
      logger.error('Error getting external evaluator assignments:', error);
      res.status(500).json({ success: false, message: 'Failed to get external evaluator assignments' });
    }
  }
);

/**
 * PUT /api/student-evaluations/publish
 * Bulk publish or unpublish student evaluations
 */
router.put(
  '/publish',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  async (req, res) => {
    try {
      const { evaluationIds, isPublished } = req.body;

      // Validate input
      if (!Array.isArray(evaluationIds) || evaluationIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'evaluationIds must be a non-empty array'
        });
      }

      if (typeof isPublished !== 'boolean') {
        return res.status(400).json({
          success: false,
          message: 'isPublished must be a boolean'
        });
      }

      // Validate all evaluation IDs
      for (const id of evaluationIds) {
        if (!mongoose.Types.ObjectId.isValid(id)) {
          return res.status(400).json({
            success: false,
            message: `Invalid evaluation ID: ${id}`
          });
        }
      }

      const result = await StudentEvaluationService.setPublishStatus(
        evaluationIds,
        isPublished,
        new mongoose.Types.ObjectId(req.user!.id)
      );

      await audit({
        req,
        action: isPublished ? 'student-evaluation.publish' : 'student-evaluation.unpublish',
        entity: 'StudentEvaluation',
        after: { evaluationIds, updated: result.updated },
      });

      res.json({
        success: true,
        message: `${result.updated} evaluation(s) ${isPublished ? 'published' : 'unpublished'} successfully`,
        data: { updated: result.updated }
      });

    } catch (error) {
      logger.error('Error updating evaluation publication status:', error);
      res.status(500).json({ success: false, message: 'Failed to update evaluation publication status' });
    }
  }
);

/**
 * GET /api/student-evaluations/released-count
 * Get count of released evaluations for a track
 */
router.get(
  '/released-count',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  async (req, res) => {
    try {
      const { trackId } = req.query;

      if (!trackId || !mongoose.Types.ObjectId.isValid(trackId as string)) {
        return res.status(400).json({
          success: false,
          message: 'A valid trackId is required'
        });
      }

      const count = await StudentEvaluationService.getReleasedCount(trackId as string);

      res.json({
        success: true,
        data: { count }
      });

    } catch (error) {
      logger.error('Error getting released evaluations count:', error);
      res.status(500).json({ success: false, message: 'Failed to get released evaluations count' });
    }
  }
);

/**
 * GET /api/student-evaluations/coordinator/overview
 * Get evaluation overview for coordinator management
 */
router.get(
  '/coordinator/overview',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  async (req, res) => {
    try {
      const { trackId } = req.query;
      const result = await StudentEvaluationService.getCoordinatorOverview(
        trackId as string | undefined
      );

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      logger.error('Error getting coordinator evaluation overview:', error);
      res.status(500).json({ success: false, message: 'Failed to get evaluation overview' });
    }
  }
);

export default router;
