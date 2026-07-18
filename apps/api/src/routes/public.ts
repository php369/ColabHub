import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { getEffectiveSystemConfig } from '../services/systemConfigService';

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

export default router;
