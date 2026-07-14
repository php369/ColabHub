import { Router, Request, Response } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { ReportError, getReportContext, previewReport, submitReport, ReportSubject } from '../services/reportService';
import { logger } from '../utils/logger';

const router: Router = Router();

/**
 * LaTeX report pipeline routes (P5, item 29). Mounted at /api/v1/reports.
 * Thin — all logic lives in reportService.ts, mirroring the P4 MoM routes.
 */

const STATUS_BY_CODE: Record<string, number> = {
  TRACK_NOT_FOUND: 404, GROUP_NOT_FOUND: 404, COMPONENT_NOT_FOUND: 404,
  NOT_AUTHORIZED: 403, NOT_GROUP_LEADER: 403,
  WINDOW_CLOSED: 423,
  REPORT_TEMPLATE_NOT_CONFIGURED: 400, REPORT_FIELD_REQUIRED: 400,
  REPORT_FIELD_TOO_SHORT: 400, REPORT_FIELD_TOO_LONG: 400, MISSING_SUBJECT: 400,
};

function handleError(res: Response, error: unknown, fallbackCode: string) {
  if (error instanceof ReportError) {
    const status = STATUS_BY_CODE[error.code] ?? 400;
    return res.status(status).json({ success: false, error: { code: error.code, message: error.message } });
  }
  logger.error(`Report route error (${fallbackCode}):`, error);
  return res.status(500).json({ success: false, error: { code: fallbackCode, message: 'Something went wrong' } });
}

function subjectFromQuery(req: Request): ReportSubject {
  const { trackId, componentKey, groupId, studentId } = req.query as Record<string, string | undefined>;
  return {
    trackId: trackId ?? '',
    componentKey: componentKey ?? '',
    groupId,
    studentId,
    requesterId: req.user!.id,
  };
}

function subjectFromBody(req: Request): ReportSubject {
  const { trackId, componentKey, groupId, studentId } = req.body ?? {};
  return {
    trackId: trackId ?? '',
    componentKey: componentKey ?? '',
    groupId,
    studentId,
    requesterId: req.user!.id,
  };
}

router.get('/context', authenticate, authorize('student'), async (req: Request, res: Response) => {
  try {
    const context = await getReportContext(subjectFromQuery(req));
    res.json({ success: true, data: context });
  } catch (error) {
    handleError(res, error, 'FETCH_REPORT_CONTEXT_FAILED');
  }
});

router.post('/preview', authenticate, authorize('student'), async (req: Request, res: Response) => {
  try {
    const pdf = await previewReport(subjectFromBody(req), req.body?.fieldValues ?? {});
    res.setHeader('Content-Type', 'application/pdf');
    res.send(pdf);
  } catch (error) {
    handleError(res, error, 'REPORT_PREVIEW_FAILED');
  }
});

router.post('/submit', authenticate, authorize('student'), async (req: Request, res: Response) => {
  try {
    const { githubUrl, presentationUrl, comments, fieldValues } = req.body ?? {};
    if (!githubUrl) {
      return res.status(400).json({ success: false, error: { code: 'MISSING_REQUIRED_FIELDS', message: 'GitHub URL is required' } });
    }
    const submission = await submitReport(
      subjectFromBody(req),
      { githubUrl, presentationUrl, comments, fieldValues: fieldValues ?? {} },
      { userId: req.user!.id, email: req.user!.email, role: req.user!.role },
      {
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
        userAgent: req.get('User-Agent') || 'unknown',
      }
    );
    res.status(201).json({ success: true, data: submission, message: 'Report submitted successfully' });
  } catch (error) {
    handleError(res, error, 'REPORT_SUBMIT_FAILED');
  }
});

export default router;
