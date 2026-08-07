import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { optionalAuth } from '../middleware/auth';
import { getEffectiveSystemConfig } from '../services/systemConfigService';
import { getMomVerificationInfo, MeetingError } from '../services/meetingService';
import { getInstituteByIdCached } from '../services/instituteService';
import { isWhatsAppOtpActive } from '../services/whatsappOtpAdapter';

const router: Router = Router();

/**
 * Institution-branding surface for both public pages (legal, landing —
 * logged-out, Phase 5L, D1) and in-app chrome (Sidebar, Profile, Eligibility
 * Upload, onboarding modal — logged-in). `optionalAuth` (G0) resolves the
 * caller's own institute when a valid session is present, so a logged-in
 * user of institute B never sees institute A's branding/domains; a logged-out
 * caller falls back to the sole-institute behavior in getEffectiveSystemConfig.
 * Deliberately returns only display-safe fields — never allowedEmailDomains'
 * institute-internal siblings (allowlistEmails, featureToggles).
 */
router.get('/institute-info', optionalAuth, asyncHandler(async (req: Request, res: Response) => {
  const config = await getEffectiveSystemConfig(req.user?.instituteId);

  // G3: studentIdFormat/facultyIdFormat live on Institute, not SystemConfig —
  // only fetched (and only returned) for an authenticated caller with a
  // resolved instituteId, since this is consumed by the onboarding modal,
  // never the logged-out legal pages that share this endpoint.
  const institute = req.user?.instituteId ? await getInstituteByIdCached(req.user.instituteId) : null;

  res.json({
    success: true,
    data: {
      instituteName: config.instituteName,
      instituteShortName: config.instituteShortName,
      logoUrl: config.logoUrl,
      supportEmail: config.supportEmail,
      allowedEmailDomains: config.allowedEmailDomains,
      studentIdFormat: institute?.studentIdFormat,
      facultyIdFormat: institute?.facultyIdFormat,
      // G13: onboarding only renders the mandatory mobile-verification step
      // once real Meta credentials + an approved template exist — ships
      // disabled (step invisible, no gate) otherwise, per the plan's
      // explicit "don't silently let onboarding proceed as if verified" rule.
      mobileVerificationEnabled: isWhatsAppOtpActive(),
      mobileCountryCode: institute?.mobileCountryCode,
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
