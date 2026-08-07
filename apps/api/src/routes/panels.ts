import express from 'express';
import mongoose from 'mongoose';
import Joi from 'joi';
import { authenticate } from '../middleware/auth';
import { rbacGuard } from '../middleware/rbac';
import { validateRequest } from '../middleware/validation';
import { requireTrackInInstitute } from '../middleware/instituteScopeGuard';
import { PanelService, PanelServiceError } from '../services/panelService';
import { logger } from '../utils/logger';

/**
 * P6 — external evaluation panel routes (D8/D9).
 * Formation/assignment/publish/export: coordinator + admin.
 * Post-publish swap/move edits: admin only (enforced in the service).
 * Marks entry + sync view: panelists. Student home view: published only.
 */

const router: express.Router = express.Router();

const objectIdValidator = (value: any, helpers: any) => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    return helpers.error('any.invalid');
  }
  return value;
};

function actorContext(req: express.Request) {
  return {
    actor: { userId: req.user!.id, email: req.user!.email, role: req.user!.role },
    role: req.user!.role,
    instituteId: req.user!.instituteId,
    req,
  };
}

function handleError(res: express.Response, error: unknown, fallback: string) {
  if (error instanceof PanelServiceError) {
    const statusByCode: Record<string, number> = {
      TRACK_NOT_FOUND: 404,
      PANEL_NOT_FOUND: 404,
      ASSIGNMENT_NOT_FOUND: 404,
      MEMBER_NOT_FOUND: 404,
      ADMIN_ONLY_POST_PUBLISH: 403,
      NOT_PANELIST: 403,
      EVALUATION_PUBLISHED: 403,
      PANELS_EXIST: 409,
      PANELS_PUBLISHED: 409,
      MARKS_EXIST: 409,
      ALREADY_MEMBER: 409,
      SELF_EVALUATION_CONFLICT: 409,
    };
    const status = statusByCode[error.code] ?? 400;
    return res.status(status).json({
      success: false,
      error: { code: error.code, message: error.message, timestamp: new Date().toISOString() },
    });
  }
  logger.error(fallback, error);
  return res.status(500).json({
    success: false,
    error: { code: 'PANEL_ERROR', message: fallback, timestamp: new Date().toISOString() },
  });
}

const trackIdParam = Joi.object({
  trackId: Joi.string().required().custom(objectIdValidator),
});

/** G8: shared trackId extractor for `requireTrackInInstitute` across every `/tracks/:trackId*` route below. */
const trackIdFromParams = (req: express.Request) => req.params.trackId;

// ---------------------------------------------------------------------------
// Coordinator / admin — formation, assignment, publish, tooling, export
// ---------------------------------------------------------------------------

/** POST /api/v1/panels/tracks/:trackId/form — tier-based panel formation */
router.post(
  '/tracks/:trackId/form',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  requireTrackInInstitute(trackIdFromParams),
  validateRequest(Joi.object({ force: Joi.boolean().optional() })),
  async (req, res) => {
    try {
      const { error } = trackIdParam.validate(req.params);
      if (error) return res.status(400).json({ success: false, message: 'Invalid track ID' });

      const panels = await PanelService.formPanels(req.params.trackId, actorContext(req), {
        force: !!req.body.force,
      });
      res.status(201).json({
        success: true,
        message: `${panels.length} panel(s) formed`,
        data: panels,
      });
    } catch (error) {
      handleError(res, error, 'Failed to form panels');
    }
  }
);

/** POST /api/v1/panels/tracks/:trackId/assign — distribute + schedule units */
router.post(
  '/tracks/:trackId/assign',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  requireTrackInInstitute(trackIdFromParams),
  validateRequest(Joi.object({
    dates: Joi.array().items(Joi.date().iso()).min(1).max(30).required(),
    minutesPerUnit: Joi.number().integer().min(5).max(120).optional(),
    slotMinutes: Joi.number().integer().min(30).max(360).optional(),
  })),
  async (req, res) => {
    try {
      const { error } = trackIdParam.validate(req.params);
      if (error) return res.status(400).json({ success: false, message: 'Invalid track ID' });

      const assignments = await PanelService.autoAssign(req.params.trackId, actorContext(req), {
        dates: (req.body.dates as string[]).map(d => new Date(d)),
        minutesPerUnit: req.body.minutesPerUnit,
        slotMinutes: req.body.slotMinutes,
      });
      res.status(201).json({
        success: true,
        message: `${assignments.length} assignment(s) created`,
        data: assignments,
      });
    } catch (error) {
      handleError(res, error, 'Failed to auto-assign panels');
    }
  }
);

/** GET /api/v1/panels/tracks/:trackId — panels + assignments overview */
router.get(
  '/tracks/:trackId',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  requireTrackInInstitute(trackIdFromParams),
  async (req, res) => {
    try {
      const { error } = trackIdParam.validate(req.params);
      if (error) return res.status(400).json({ success: false, message: 'Invalid track ID' });

      const overview = await PanelService.getTrackOverview(req.params.trackId);
      res.json({ success: true, data: overview });
    } catch (error) {
      handleError(res, error, 'Failed to load panel overview');
    }
  }
);

/** GET /api/v1/panels/tracks/:trackId/conflicts — must always return [] */
router.get(
  '/tracks/:trackId/conflicts',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  requireTrackInInstitute(trackIdFromParams),
  async (req, res) => {
    try {
      const conflicts = await PanelService.findSelfEvaluationConflicts(req.params.trackId);
      res.json({ success: true, data: conflicts });
    } catch (error) {
      handleError(res, error, 'Failed to check conflicts');
    }
  }
);

/** POST /api/v1/panels/tracks/:trackId/publish — make assignments visible to students */
router.post(
  '/tracks/:trackId/publish',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  requireTrackInInstitute(trackIdFromParams),
  async (req, res) => {
    try {
      const { error } = trackIdParam.validate(req.params);
      if (error) return res.status(400).json({ success: false, message: 'Invalid track ID' });

      const result = await PanelService.publish(req.params.trackId, actorContext(req));
      res.json({
        success: true,
        message: `${result.panels} panel(s) published`,
        data: result,
      });
    } catch (error) {
      handleError(res, error, 'Failed to publish panels');
    }
  }
);

/** PATCH /api/v1/panels/:panelId/members — swap a panelist (admin-only post-publish) */
router.patch(
  '/:panelId/members',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  validateRequest(Joi.object({
    oldFacultyId: Joi.string().required().custom(objectIdValidator),
    newFacultyId: Joi.string().required().custom(objectIdValidator),
  })),
  async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.panelId)) {
        return res.status(400).json({ success: false, message: 'Invalid panel ID' });
      }
      const panel = await PanelService.swapPanelist(
        req.params.panelId,
        req.body.oldFacultyId,
        req.body.newFacultyId,
        actorContext(req)
      );
      res.json({ success: true, message: 'Panel member swapped', data: panel });
    } catch (error) {
      handleError(res, error, 'Failed to swap panel member');
    }
  }
);

/** PATCH /api/v1/panels/assignments/:assignmentId — move panel/date/slot (admin-only post-publish) */
router.patch(
  '/assignments/:assignmentId',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  validateRequest(Joi.object({
    panelId: Joi.string().optional().custom(objectIdValidator),
    date: Joi.date().iso().optional(),
    slot: Joi.string().valid('forenoon', 'afternoon').optional(),
  }).min(1)),
  async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.assignmentId)) {
        return res.status(400).json({ success: false, message: 'Invalid assignment ID' });
      }
      const assignment = await PanelService.moveAssignment(
        req.params.assignmentId,
        {
          panelId: req.body.panelId,
          date: req.body.date ? new Date(req.body.date) : undefined,
          slot: req.body.slot,
        },
        actorContext(req)
      );
      res.json({ success: true, message: 'Assignment updated', data: assignment });
    } catch (error) {
      handleError(res, error, 'Failed to move assignment');
    }
  }
);

/** GET /api/v1/panels/tracks/:trackId/export?kind=panels|assignments — CSV */
router.get(
  '/tracks/:trackId/export',
  authenticate,
  rbacGuard('coordinator', 'admin'),
  requireTrackInInstitute(trackIdFromParams),
  async (req, res) => {
    try {
      const kind = req.query.kind === 'panels' ? 'panels' : 'assignments';
      const csv = await PanelService.exportCsv(req.params.trackId, kind);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="panel-${kind}-${req.params.trackId}.csv"`);
      res.send(csv);
    } catch (error) {
      handleError(res, error, 'Failed to export CSV');
    }
  }
);

// ---------------------------------------------------------------------------
// Faculty — duties + marks
// ---------------------------------------------------------------------------

/** GET /api/v1/panels/my-duties — the caller's panel memberships + schedule */
router.get(
  '/my-duties',
  authenticate,
  rbacGuard('faculty', 'coordinator', 'admin'),
  async (req, res) => {
    try {
      const duties = await PanelService.getFacultyDuties(req.user!.id);
      res.json({
        success: true,
        data: duties,
        message: duties.length === 0 ? 'You are not assigned to any evaluation panel yet.' : undefined,
      });
    } catch (error) {
      handleError(res, error, 'Failed to load panel duties');
    }
  }
);

/** GET /api/v1/panels/assignments/:assignmentId/marks — all 3 panelists' marks (sync view) */
router.get(
  '/assignments/:assignmentId/marks',
  authenticate,
  rbacGuard('faculty', 'coordinator', 'admin'),
  async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.assignmentId)) {
        return res.status(400).json({ success: false, message: 'Invalid assignment ID' });
      }
      const data = await PanelService.getAssignmentMarks(
        req.params.assignmentId,
        req.user!.id,
        req.user!.role
      );
      res.json({ success: true, data });
    } catch (error) {
      handleError(res, error, 'Failed to load assignment marks');
    }
  }
);

/** PUT /api/v1/panels/marks — one panelist's independent mark for one student (D8) */
router.put(
  '/marks',
  authenticate,
  rbacGuard('faculty', 'coordinator', 'admin'),
  validateRequest(Joi.object({
    assignmentId: Joi.string().required().custom(objectIdValidator),
    studentId: Joi.string().required().custom(objectIdValidator),
    componentKey: Joi.string().pattern(/^[a-z0-9][a-z0-9-]*$/).max(50).required(),
    conduct: Joi.number().min(0).required(),
    comments: Joi.string().max(1000).allow('').optional(),
  })),
  async (req, res) => {
    try {
      const result = await PanelService.enterMark({
        assignmentId: req.body.assignmentId,
        studentId: req.body.studentId,
        componentKey: req.body.componentKey,
        conduct: req.body.conduct,
        comments: req.body.comments || undefined,
        panelistId: req.user!.id,
        ctx: actorContext(req),
      });
      res.json({
        success: true,
        message: 'Mark saved',
        data: {
          mark: result.mark,
          average: result.average,
          marksEntered: result.marksEntered,
        },
      });
    } catch (error) {
      handleError(res, error, 'Failed to save mark');
    }
  }
);

// ---------------------------------------------------------------------------
// Student — published assignment on the home page
// ---------------------------------------------------------------------------

/** GET /api/v1/panels/my-assignment — null until published */
router.get(
  '/my-assignment',
  authenticate,
  rbacGuard('student'),
  async (req, res) => {
    try {
      const view = await PanelService.getStudentPanelView(req.user!.id);
      res.json({ success: true, data: view });
    } catch (error) {
      handleError(res, error, 'Failed to load panel assignment');
    }
  }
);

export default router;
