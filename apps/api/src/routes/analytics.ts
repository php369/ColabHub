import express, { Request, Response } from 'express';
import mongoose from 'mongoose';
import { authenticate } from '../middleware/auth';
import { rbacGuard } from '../middleware/rbac';
import { asyncHandler } from '../middleware/errorHandler';
import { requireTrackInInstitute } from '../middleware/instituteScopeGuard';
import { ProjectType } from '../models/ProjectType';
import {
  getFacultyPerformance,
  getStudentPerformance,
  getMarkDistribution,
  getTermComparison,
  AnalyticsError,
} from '../services/analyticsService';

/**
 * Phase 8 admin analytics — coordinator + admin. Everything is track/DOM
 * scoped; nothing institution-specific is hardcoded.
 */
const router: express.Router = express.Router();

function validTrackId(req: Request, res: Response): boolean {
  if (!mongoose.Types.ObjectId.isValid(req.params.trackId)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_TRACK_ID', message: 'Invalid track ID' } });
    return false;
  }
  return true;
}

function handleError(res: Response, error: unknown) {
  if (error instanceof AnalyticsError) {
    return res.status(404).json({ success: false, error: { code: error.code, message: error.message } });
  }
  throw error;
}

const trackIdFromParams = (req: Request) => req.params.trackId;

router.get('/tracks/:trackId/faculty-performance', authenticate, rbacGuard('coordinator', 'admin', 'view-only'), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  try {
    const data = await getFacultyPerformance(req.params.trackId);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error);
  }
}));

router.get('/tracks/:trackId/student-performance', authenticate, rbacGuard('coordinator', 'admin', 'view-only'), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  const data = await getStudentPerformance(req.params.trackId);
  res.json({ success: true, data });
}));

router.get('/tracks/:trackId/mark-distribution', authenticate, rbacGuard('coordinator', 'admin', 'view-only'), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  const { componentKey, facultyId } = req.query;
  if (typeof componentKey !== 'string' || !componentKey) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_COMPONENT_KEY', message: 'componentKey query param is required' } });
  }
  try {
    const data = await getMarkDistribution(req.params.trackId, componentKey, typeof facultyId === 'string' ? facultyId : undefined);
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error);
  }
}));

router.get('/project-types/:projectTypeId/term-comparison', authenticate, rbacGuard('coordinator', 'admin', 'view-only'), asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.projectTypeId)) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_PROJECT_TYPE_ID', message: 'Invalid project type ID' } });
  }
  // ProjectType is institute-scoped now: a non-admin caller may only compare a
  // type their own institute owns — a foreign or unknown id 404s rather than
  // returning an empty comparison. Admin is cross-institute (GD8).
  const projectType = await ProjectType.findById(req.params.projectTypeId).select('instituteId').lean();
  if (!projectType || (req.user!.role !== 'admin' && projectType.instituteId?.toString() !== req.user!.instituteId)) {
    return res.status(404).json({ success: false, error: { code: 'PROJECT_TYPE_NOT_FOUND', message: 'Project type not found' } });
  }
  const instituteId = req.user!.role === 'admin' ? undefined : req.user!.instituteId;
  const data = await getTermComparison(req.params.projectTypeId, instituteId);
  res.json({ success: true, data });
}));

export default router;
