import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { getEffectiveSystemConfig } from '../services/systemConfigService';
import { getMomVerificationInfo, MeetingError } from '../services/meetingService';

const router: Router = Router();

/**
 * Unauthenticated, institution-branding-only surface for public pages (legal
 * pages, landing page) that must render correctly logged-out (Phase 5L, D1).
 * Deliberately returns only display-safe fields — never allowedEmailDomains,
 * allowlistEmails, or featureToggles.
 */
router.get('/institute-info', asyncHandler(async (_req: Request, res: Response) => {
  const config = await getEffectiveSystemConfig();
  res.json({
    success: true,
    data: {
      instituteName: config.instituteName,
      instituteShortName: config.instituteShortName,
      logoUrl: config.logoUrl,
      supportEmail: config.supportEmail,
      allowedEmailDomains: config.allowedEmailDomains,
    },
  });
}));

/**
 * QR-code verification portal for cryptographically signed MoM PDFs (D28/Phase 10).
 * Unauthenticated on purpose — reachable by anyone holding a printed/exported copy. Returns only
 * enough to confirm the document was issued by this system; never meeting content, student names,
 * or project details (see getMomVerificationInfo's own comment for the reasoning).
 */
router.get('/verify/:docId', asyncHandler(async (req: Request, res: Response) => {
  try {
    const info = await getMomVerificationInfo(req.params.docId);
    res.json({ success: true, data: info });
  } catch (error) {
    if (error instanceof MeetingError) {
      return res.status(404).json({ success: false, error: { code: error.code, message: 'No signed document was found for this ID' } });
    }
    throw error;
  }
}));

export default router;
