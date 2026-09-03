import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { optionalAuth } from '../middleware/auth';
import { getEffectiveSystemConfig } from '../services/systemConfigService';
import { getMomVerificationInfo, MeetingError } from '../services/meetingService';
import { getInstituteByIdCached } from '../services/instituteService';
import { isSmsOtpActive } from '../services/smsOtpAdapter';
import { lookupIndianPincode, lookupInternationalPostcode } from '../services/addressLookupService';
import { isOnboardingEnabled } from '../services/platformOnboardingConfigService';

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
      // once real MSG91 credentials + an approved template exist — ships
      // disabled (step invisible, no gate) otherwise, per the plan's
      // explicit "don't silently let onboarding proceed as if verified" rule.
      mobileVerificationEnabled: isSmsOtpActive(),
      mobileCountryCode: institute?.mobileCountryCode,
    },
  });
}));

/**
 * Self-serve onboarding master switch, for the logged-out funnel entry points (`/enroll` and the
 * token wizard) — they render a "paused" state instead of the tier picker / auto-start when this
 * is false. Unauthenticated; returns only the single boolean. Fails open (see
 * platformOnboardingConfigService) so a DB blip never wrongly gates the funnel.
 */
router.get('/onboarding-status', asyncHandler(async (_req: Request, res: Response) => {
  res.json({ success: true, data: { enabled: await isOnboardingEnabled() } });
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

/**
 * Address autofill (MD12: tax is computed off the addressee's state, so onboarding/billing
 * address forms resolve state+city from a PIN code instead of free-typed text). Unauthenticated —
 * used on the public onboarding wizard before an account exists; the input is a strict 6-digit
 * PIN, and the upstream call is best-effort (see addressLookupService.ts), so this can't be used
 * as an open passthrough proxy for arbitrary requests.
 */
router.get('/address-lookup/in/:pincode', asyncHandler(async (req: Request, res: Response) => {
  const result = await lookupIndianPincode(req.params.pincode);
  res.json({ success: true, data: result });
}));

/**
 * Same as above for every non-India country, backed by Zippopotam.us. `country` is validated as a
 * 2-letter code shape only (not checked against the ISO list here — the frontend's country picker
 * already constrains it; an unrecognized code just resolves to `found: false` upstream).
 */
router.get('/address-lookup/intl', asyncHandler(async (req: Request, res: Response) => {
  const country = typeof req.query.country === 'string' ? req.query.country : '';
  const postcode = typeof req.query.postcode === 'string' ? req.query.postcode : '';
  const result = await lookupInternationalPostcode(country, postcode);
  res.json({ success: true, data: result });
}));

export default router;
