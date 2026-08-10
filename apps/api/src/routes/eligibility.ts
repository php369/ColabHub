import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import {
  uploadStudentEligibility,
  uploadFacultyEmails,
  uploadViewOnlyEmails,
  parseEmailCSV
} from '../services/eligibilityUploadService';
import { getEnrolledEmailsForTrack } from '../services/enrollmentService';
import { getInstituteIdForTrack } from '../services/instituteService';
import { asyncHandler } from '../middleware/errorHandler';
import { audit } from '../services/auditService';
import { logger } from '../utils/logger';

/**
 * M1/MD7: this route file is now institute-admin-reachable too. Admin passes
 * an explicit instituteId (cross-institute by design, GD8); every other role
 * (including institute-admin) is hard-pinned to its own session institute
 * regardless of what the request body claims — mirrors terms.ts/control.ts's
 * resolveWindowScopeInstituteId precedent. Never trust a body-supplied
 * instituteId from a non-admin caller.
 */
function resolveUploadInstituteId(req: Request, bodyInstituteId?: string): string | undefined {
  return req.user?.role === 'admin' ? bodyInstituteId : req.user?.instituteId;
}

const router: Router = Router();

const objectIdParamSchema = z.object({
  trackId: z.string().regex(/^[a-f\d]{24}$/i, 'A valid trackId is required'),
});

// Validation schemas (P1: student rows map to a term + track, D2;
// 'view-only' is the new provisioning category, D11)
const studentUploadSchema = z.object({
  csvData: z.string().min(1, 'CSV data is required'),
  termId: z.string().regex(/^[a-f\d]{24}$/i, 'A valid termId is required'),
  trackId: z.string().regex(/^[a-f\d]{24}$/i, 'A valid trackId is required'),
  /** G5: the admin's selected institute — cross-checked against the term's own instituteId. */
  instituteId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

const rosterUploadSchema = z.object({
  csvData: z.string().min(1, 'CSV data is required'),
  /** G5: faculty/view-only rows have no term to derive an institute from. Optional
   * (falls back to the sole institute while only one exists — see eligibilityUploadService). */
  instituteId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

/**
 * POST /eligibility/upload
 * Upload student emails for a specific (term, track) — creates Enrollments
 */
router.post('/upload', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const adminId = req.user!.id;

  // Validate request body
  const validationResult = studentUploadSchema.safeParse(req.body);
  if (!validationResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: validationResult.error.errors
      }
    });
  }

  const { csvData, termId, trackId } = validationResult.data;
  const instituteId = resolveUploadInstituteId(req, validationResult.data.instituteId);

  try {
    // Parse CSV to extract emails
    const emails = parseEmailCSV(csvData);

    if (emails.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'NO_EMAILS_FOUND',
          message: 'No valid emails found in CSV'
        }
      });
    }

    // Upload emails → users + enrollments
    const result = await uploadStudentEligibility(emails, termId, trackId, adminId, instituteId);

    await audit({
      req,
      action: 'eligibility.upload-students',
      entity: 'Enrollment',
      termId,
      after: { trackId, totalProcessed: emails.length, ...result, errors: result.errors.slice(0, 20) },
    });

    logger.info(`Student eligibility upload completed: ${result.success} success, ${result.failed} failed`);

    res.json({
      success: true,
      data: {
        ...result,
        termId,
        trackId,
        totalProcessed: emails.length
      }
    });

  } catch (error: any) {
    logger.error('Failed to upload student eligibility:', error);
    const known = ['Term not found', 'Track not found in this term', 'selected institute'].some(m => error?.message?.includes(m))
      || error?.message?.includes('archived');
    res.status(known ? 400 : 500).json({
      success: false,
      error: {
        code: 'UPLOAD_FAILED',
        message: known ? error.message : 'Failed to upload student eligibility'
      }
    });
  }
}));

/**
 * POST /eligibility/faculty/upload
 * Upload faculty emails
 */
router.post('/faculty/upload', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const adminId = req.user!.id;

  // Validate request body
  const validationResult = rosterUploadSchema.safeParse(req.body);
  if (!validationResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: validationResult.error.errors
      }
    });
  }

  const { csvData } = validationResult.data;
  const instituteId = resolveUploadInstituteId(req, validationResult.data.instituteId);

  try {
    // Parse CSV to extract emails
    const emails = parseEmailCSV(csvData);

    if (emails.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'NO_EMAILS_FOUND',
          message: 'No valid emails found in CSV'
        }
      });
    }

    // Upload emails
    const result = await uploadFacultyEmails(emails, adminId, instituteId);

    await audit({
      req,
      action: 'eligibility.upload-faculty',
      entity: 'User',
      after: { totalProcessed: emails.length, ...result, errors: result.errors.slice(0, 20) },
    });

    logger.info(`Faculty eligibility upload completed: ${result.success} success, ${result.failed} failed`);

    res.json({
      success: true,
      data: {
        ...result,
        totalProcessed: emails.length
      }
    });

  } catch (error) {
    logger.error('Failed to upload faculty eligibility:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'UPLOAD_FAILED',
        message: 'Failed to upload faculty eligibility'
      }
    });
  }
}));

/**
 * POST /eligibility/view-only/upload
 * Upload view-only (deans/HODs) emails — new provisioning category (D11)
 */
router.post('/view-only/upload', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const adminId = req.user!.id;

  const validationResult = rosterUploadSchema.safeParse(req.body);
  if (!validationResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: validationResult.error.errors
      }
    });
  }

  const { csvData } = validationResult.data;
  const instituteId = resolveUploadInstituteId(req, validationResult.data.instituteId);

  try {
    const emails = parseEmailCSV(csvData);

    if (emails.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'NO_EMAILS_FOUND',
          message: 'No valid emails found in CSV'
        }
      });
    }

    const result = await uploadViewOnlyEmails(emails, adminId, instituteId);

    await audit({
      req,
      action: 'eligibility.upload-view-only',
      entity: 'User',
      after: { totalProcessed: emails.length, ...result, errors: result.errors.slice(0, 20) },
    });

    logger.info(`View-only eligibility upload completed: ${result.success} success, ${result.failed} failed`);

    res.json({
      success: true,
      data: {
        ...result,
        totalProcessed: emails.length
      }
    });

  } catch (error) {
    logger.error('Failed to upload view-only eligibility:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'UPLOAD_FAILED',
        message: 'Failed to upload view-only eligibility'
      }
    });
  }
}));

/**
 * GET /eligibility/track-roster/:trackId
 * Emails already actively enrolled in this track — the admin upload UI uses
 * this to flag re-uploads against the specific (term, track) selected, since
 * track membership lives in Enrollment, not the flat User.role (D2).
 */
router.get('/track-roster/:trackId', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const validationResult = objectIdParamSchema.safeParse(req.params);
  if (!validationResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'A valid trackId is required',
        details: validationResult.error.errors
      }
    });
  }

  const { trackId } = validationResult.data;

  // M1: institute-admin (never admin, cross-institute by design) is pinned
  // to its own institute — 404, not 403, mirrors terms.ts's precedent.
  if (req.user!.role !== 'admin') {
    const owningInstituteId = await getInstituteIdForTrack(trackId);
    if (!owningInstituteId || owningInstituteId !== req.user!.instituteId) {
      return res.status(404).json({
        success: false,
        error: { code: 'TRACK_NOT_FOUND', message: 'Track not found' },
      });
    }
  }

  const emails = await getEnrolledEmailsForTrack(trackId);

  res.json({
    success: true,
    data: { trackId, emails }
  });
}));

export default router;
