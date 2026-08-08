import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { Institute, IInstitute } from '../models/Institute';
import { SystemConfig } from '../models/SystemConfig';
import { audit } from '../services/auditService';
import { logger } from '../utils/logger';
import { config } from '../config/environment';
import {
  invalidateInstituteCache,
  buildIdFormatPattern,
  getInstituteFleetStats,
  generateDnsVerificationToken,
  getDnsVerificationStatus,
  isDnsVerificationComplete,
  runDnsVerificationCheck,
  DNS_VERIFICATION_TXT_PREFIX,
} from '../services/instituteService';
import {
  invalidateSystemConfigCache,
  DEFAULT_RESEARCH_AREAS,
  BOOTSTRAP_DEFAULTS,
} from '../services/systemConfigService';
import { getTurnstileVerifier } from '../services/turnstileService';
import { isMobileVerificationRouteAvailable } from '../services/whatsappOtpAdapter';
import { requestInstitutePocOtp, verifyInstitutePocOtp, toIndianE164, InstitutePocOtpError } from '../services/institutePocOtpService';
import { pocOtpSendRateLimiter, dnsVerifyRateLimiter } from '../middleware/userRateLimit';

/**
 * Institute Enrolment admin flow (G2). Two audiences:
 *  - /admin/* — authenticated admin: list institutes, generate an
 *    enrollment-request link, approve/reject a submitted request.
 *  - /onboarding/:token/* — unauthenticated, reachable by anyone holding the
 *    shareable link an admin generated (same trust model as /public/verify/:docId).
 */

const router: Router = Router();

// Standard RFC-1035-style hostname check — used for both a bare domain
// (emailDomains) and as the domain half of a full email address below.
// Mirrored client-side in apps/web/src/utils/emailValidation.ts.
const DOMAIN_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;
// http(s) URL whose host is a valid domain, optional port/path/query/hash.
// Mirrored client-side in apps/web/src/utils/urlValidation.ts.
const WEBSITE_REGEX = /^https?:\/\/[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}(?::\d+)?(?:[/?#]\S*)?$/;

// Mask characters: # digit, @ letter, * digit-or-letter, anything else literal (see instituteService.buildIdFormatPattern).
const idFormatInputSchema = z.object({
  mask: z.string().trim().min(1).max(30).regex(/^\S+$/, 'No spaces allowed'),
  example: z.string().trim().min(1).max(50),
}).refine(
  (data) => new RegExp(buildIdFormatPattern(data.mask)).test(data.example),
  { message: 'Example does not match the format you described', path: ['example'] },
);

const countRangeSchema = z.object({
  min: z.number().int().min(0),
  max: z.number().int().min(0),
}).refine((data) => data.max >= data.min, { message: 'Max must be at least min', path: ['max'] });

const submitSchema = z.object({
  name: z.string().trim().min(1).max(200),
  shortName: z.string().trim().min(1).max(50),
  website: z.string().trim().max(500).regex(WEBSITE_REGEX, 'Enter a full URL, e.g. https://university.edu'),
  emailDomains: z.array(z.string().trim().toLowerCase().regex(DOMAIN_REGEX, 'Enter a valid domain')).min(1).max(20),
  expectedStudentCount: countRangeSchema,
  expectedFacultyCount: countRangeSchema,
  pointOfContact: z.object({
    name: z.string().trim().min(1).max(200),
    email: z.string().trim().toLowerCase().max(200).regex(EMAIL_REGEX, 'Enter a valid email address'),
    phone: z.string().trim().min(1).max(30),
  }),
  studentIdFormat: idFormatInputSchema,
  facultyIdFormat: idFormatInputSchema,
  timezone: z.string().trim().min(1).max(100),
  // G13: country calling code for WhatsApp OTP delivery.
  mobileCountryCode: z.string().trim().regex(/^\+\d{1,4}$/, 'Must look like "+91"'),
  // Not a user-filled field — supplied automatically by the Turnstile widget
  // in the browser. Stays optional at the schema level so the log-only
  // verifier (no TURNSTILE_SECRET configured) can still be exercised in
  // tests, which don't run a real widget.
  turnstileToken: z.string().optional(),
}).strict();

/**
 * GET /institutes/admin — list all institutes (any status), newest first.
 */
router.get('/admin', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  const institutes = await Institute.find({}).sort({ createdAt: -1 });
  res.json({ success: true, data: { institutes } });
}));

/**
 * GET /institutes/admin/fleet-stats — G6's cross-institute breakdown for the
 * admin home page: per-institute user/term counts, distinct from
 * /control/stats' single cross-institute total.
 */
router.get('/admin/fleet-stats', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  const stats = await getInstituteFleetStats();
  res.json({ success: true, data: { stats } });
}));

/**
 * POST /institutes/admin/generate-link — creates a pending Institute row with
 * a fresh unguessable token and returns the shareable public form link. No
 * fields are pre-filled: the institute's own point of contact fills in every
 * detail on the public form (task list, G2).
 */
const generateLinkSchema = z.object({
  name: z.string().trim().min(1).max(200),
  expectedContactEmail: z.string().trim().email().max(200).optional(),
  // GD12: admin-toggled per link, defaults off, not editable after generation
  // (the DNS token is generated alongside it).
  requireDnsVerification: z.boolean().optional(),
}).strict();

router.post('/admin/generate-link', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = generateLinkSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'A university name is required', details: parsed.error.errors },
    });
  }

  const token = crypto.randomBytes(24).toString('hex');
  const requireDnsVerification = parsed.data.requireDnsVerification === true;

  const institute = await Institute.create({
    name: parsed.data.name,
    expectedContactEmail: parsed.data.expectedContactEmail,
    status: 'pending',
    enrollmentToken: token,
    requireDnsVerification,
    dnsVerificationToken: requireDnsVerification ? generateDnsVerificationToken() : undefined,
  });

  await audit({
    req,
    action: 'institute.generate-link',
    entity: 'Institute',
    entityId: institute._id,
    after: { status: institute.status, requireDnsVerification },
  });

  res.status(201).json({
    success: true,
    data: {
      institute,
      link: `${config.FRONTEND_URL}/institute-onboarding/${token}`,
    },
  });
}));

/**
 * POST /institutes/admin/:id/approve — the received request becomes an
 * active tenant: provisions its SystemConfig from the institute's OWN
 * submitted values (never BOOTSTRAP_DEFAULTS, which are SRM-AP literals),
 * then invalidates both caches so the tenant is immediately login-capable
 * (G0/G1's prerequisite note: no write path called these before G2).
 */
router.post('/admin/:id/approve', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (institute.status !== 'pending' || !institute.submittedAt) {
    return res.status(400).json({
      success: false,
      error: { code: 'NOT_YET_SUBMITTED', message: 'This institute has not submitted its enrollment request yet' },
    });
  }
  // GD12/G14: the server-side boundary, not just the admin UI's disabled
  // button (same pattern as the grade-release eligibility gate, GD4
  // addendum) — set-coverage against emailDomains, re-derived here rather
  // than trusted from a stale dnsVerifiedAt.
  if (!isDnsVerificationComplete(institute)) {
    const unverifiedDomains = getDnsVerificationStatus(institute).filter(s => !s.verified).map(s => s.domain);
    return res.status(400).json({
      success: false,
      error: {
        code: 'DNS_VERIFICATION_REQUIRED',
        message: 'This institute has not verified ownership of every submitted domain yet',
        unverifiedDomains,
      },
    });
  }

  const before = { status: institute.status };

  // SystemConfig is provisioned BEFORE the status flip: if this create threw
  // after the flip, the institute would already be 'active' (and therefore
  // resolvable/login-capable) with no config doc, and getEffectiveSystemConfig
  // would silently serve it BOOTSTRAP_DEFAULTS — i.e. SRM-AP's own branding —
  // for every request until someone noticed. Failing before any state change
  // is strictly safer than an active tenant with no config.
  await SystemConfig.create({
    instituteId: institute._id,
    instituteName: institute.name,
    instituteShortName: institute.shortName,
    logoUrl: institute.logoUrl,
    timezone: institute.timezone,
    supportEmail: institute.pointOfContact?.email,
    allowedEmailDomains: institute.emailDomains,
    projectIdPatternDefault: BOOTSTRAP_DEFAULTS.projectIdPatternDefault,
    researchAreas: DEFAULT_RESEARCH_AREAS,
  });

  institute.status = 'active';
  institute.approvedAt = new Date();
  institute.approvedBy = new mongoose.Types.ObjectId(req.user!.id);
  await institute.save();

  invalidateInstituteCache();
  invalidateSystemConfigCache(institute._id);

  await audit({
    req,
    action: 'institute.approve',
    entity: 'Institute',
    entityId: institute._id,
    before,
    after: { status: institute.status },
  });

  res.json({ success: true, data: { institute } });
}));

/**
 * POST /institutes/admin/:id/reject — clears the enrollment token so the
 * shareable link goes inert (plan: "link deactivates").
 */
router.post('/admin/:id/reject', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const schema = z.object({ reason: z.string().trim().min(1).max(1000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'A rejection reason is required' } });
  }

  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }

  const before = { status: institute.status };
  institute.status = 'rejected';
  institute.rejectionReason = parsed.data.reason;
  institute.enrollmentToken = undefined;
  await institute.save();

  await audit({
    req,
    action: 'institute.reject',
    entity: 'Institute',
    entityId: institute._id,
    before,
    after: { status: institute.status, rejectionReason: institute.rejectionReason },
  });

  res.json({ success: true, data: { institute } });
}));

/**
 * DELETE /institutes/admin/:id — revokes an unused enrollment link. Guarded
 * to `status==='pending' && !submittedAt` only (the inverse of the submit
 * route's own precondition): a row in this state can never have resolved a
 * login (getResolvableInstitutes() only considers approved/active) and can
 * never have had a SystemConfig created (that only happens in approve, which
 * itself requires submittedAt) — so it has zero dependents anywhere else in
 * the system. Anything past this state (submitted, approved, rejected) is
 * refused — this is not a general institute-deletion endpoint.
 */
router.delete('/admin/:id', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (institute.status !== 'pending' || institute.submittedAt) {
    return res.status(400).json({
      success: false,
      error: { code: 'NOT_DELETABLE', message: 'Only an unused, never-submitted enrollment link can be deleted' },
    });
  }

  await Institute.deleteOne({ _id: institute._id });
  invalidateInstituteCache();

  await audit({
    req,
    action: 'institute.delete',
    entity: 'Institute',
    entityId: institute._id,
    before: { name: institute.name, status: institute.status },
  });

  res.json({ success: true, data: { deleted: true } });
}));

/**
 * PATCH /institutes/admin/:id/mobile-country-code — G13's write path for the
 * only field WhatsApp OTP needs that G2's one-time enrollment form can't
 * backfill onto an already-approved institute (the form can't be resubmitted
 * once `submittedAt` is set, and there is no general institute-edit endpoint
 * yet). Narrowly scoped to this one field rather than a general PATCH.
 */
router.patch('/admin/:id/mobile-country-code', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const schema = z.object({
    mobileCountryCode: z.string().trim().regex(/^\+\d{1,4}$/, 'Must look like "+91"'),
  }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Must look like "+91"', details: parsed.error.errors },
    });
  }

  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }

  const before = { mobileCountryCode: institute.mobileCountryCode };
  institute.mobileCountryCode = parsed.data.mobileCountryCode;
  await institute.save();
  invalidateInstituteCache();

  await audit({
    req,
    action: 'institute.set-mobile-country-code',
    entity: 'Institute',
    entityId: institute._id,
    before,
    after: { mobileCountryCode: institute.mobileCountryCode },
  });

  res.json({ success: true, data: { institute } });
}));

/**
 * GET /institutes/onboarding/:token — unauthenticated. Returns only enough
 * for the public form to render the right state (blank form / already
 * submitted / rejected) — never leaks other institutes' data since the token
 * is unguessable (crypto.randomBytes(24)) and scoped to exactly one row.
 */
router.get('/onboarding/:token', asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findOne({ enrollmentToken: req.params.token });
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INVALID_TOKEN', message: 'This enrollment link is invalid or has expired' } });
  }

  res.json({
    success: true,
    data: {
      status: institute.status,
      submitted: !!institute.submittedAt,
      // Shown even pre-submission (the admin's own entry at generate-link
      // time) so whoever opens the link can immediately see which
      // institution it's meant for — a quick, visible sanity check against
      // a leaked/misdirected link, not a security boundary by itself.
      name: institute.name,
      rejectionReason: institute.rejectionReason,
      // Mirrors /public/institute-info's mobileVerificationEnabled — the
      // point-of-contact phone verification sub-step only renders once real
      // Meta credentials exist server-side, same "ships disabled" rule as G13.
      mobileVerificationEnabled: isMobileVerificationRouteAvailable(),
      // G14/GD12: the DNS challenge only has domains to show once the form
      // has been submitted (emailDomains is empty before that) — the wizard
      // itself never renders this, the "already submitted" branch does.
      requireDnsVerification: institute.requireDnsVerification,
      dnsVerificationTxtHost: DNS_VERIFICATION_TXT_PREFIX,
      // Gated on submittedAt, same as dnsVerificationStatus below — the
      // challenge only exists in the "submitted" branch of the frontend's
      // state machine, so this response shouldn't hand out the token any
      // earlier than the UI that uses it would ever render.
      dnsVerificationToken: institute.requireDnsVerification && institute.submittedAt ? institute.dnsVerificationToken : undefined,
      dnsVerificationStatus: institute.submittedAt ? getDnsVerificationStatus(institute) : [],
    },
  });
}));

const pocOtpSendSchema = z.object({ phone: z.string().trim().regex(/^\d{10}$/, 'Enter a 10-digit mobile number') }).strict();
const pocOtpVerifySchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }).strict();

async function resolveInstituteByToken(token: string, res: Response): Promise<IInstitute | null> {
  const institute = await Institute.findOne({ enrollmentToken: token });
  if (!institute) {
    res.status(404).json({ success: false, error: { code: 'INVALID_TOKEN', message: 'This enrollment link is invalid or has expired' } });
    return null;
  }
  return institute;
}

/**
 * POST /institutes/onboarding/:token/mobile/send — WhatsApp OTP for the
 * point of contact's phone (G2 form enhancement). Unauthenticated by design,
 * same trust model as the rest of /onboarding/:token/* — the unguessable
 * token is the authorization. Rate-limited per-token+IP since this can
 * trigger a real WhatsApp send.
 */
router.post('/onboarding/:token/mobile/send', pocOtpSendRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  if (!isMobileVerificationRouteAvailable()) {
    return res.status(503).json({ success: false, error: { code: 'MOBILE_VERIFICATION_UNAVAILABLE', message: 'Mobile verification is not available yet' } });
  }
  const institute = await resolveInstituteByToken(req.params.token, res);
  if (!institute) return;

  const parsed = pocOtpSendSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Enter a 10-digit mobile number', details: parsed.error.errors } });
  }

  try {
    const phoneE164 = toIndianE164(parsed.data.phone);
    const result = await requestInstitutePocOtp(institute, phoneE164, req);
    res.json({ success: true, data: { sent: true, loggedOnly: result.loggedOnly } });
  } catch (error) {
    if (error instanceof InstitutePocOtpError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

router.post('/onboarding/:token/mobile/verify', asyncHandler(async (req: Request, res: Response) => {
  const institute = await resolveInstituteByToken(req.params.token, res);
  if (!institute) return;

  const parsed = pocOtpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Enter the 6-digit code', details: parsed.error.errors } });
  }

  try {
    await verifyInstitutePocOtp(institute, parsed.data.code, req);
    res.json({ success: true, data: { verified: true } });
  } catch (error) {
    if (error instanceof InstitutePocOtpError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

/**
 * POST /institutes/onboarding/:token/verify-dns — re-checks every unverified
 * domain's `_colabhub-verify.<domain>` TXT record. Unauthenticated (same
 * trust model as the rest of /onboarding/:token/*, the unguessable token is
 * the authorization) but rate-limited since each call triggers real DNS
 * lookups. Only meaningful post-submit (no domains exist before then) and
 * only when the link's requireDnsVerification toggle is on.
 * No Turnstile check here, deliberately — GD11 scopes Turnstile to exactly
 * two forms (the enrollment request and the onboarding modal), not every
 * unauthenticated route on this router; /mobile/send and /mobile/verify
 * (also real-network-triggering) follow the same precedent, relying on
 * dnsVerifyRateLimiter/pocOtpSendRateLimiter alone. Revisit if abuse is ever
 * observed against this specific route.
 */
router.post('/onboarding/:token/verify-dns', dnsVerifyRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const institute = await resolveInstituteByToken(req.params.token, res);
  if (!institute) return;

  if (!institute.requireDnsVerification) {
    return res.status(400).json({ success: false, error: { code: 'DNS_VERIFICATION_NOT_REQUIRED', message: 'This enrollment link does not require DNS verification' } });
  }
  if (!institute.submittedAt) {
    return res.status(400).json({ success: false, error: { code: 'NOT_YET_SUBMITTED', message: 'Submit the enrollment form before verifying domain ownership' } });
  }

  const status = await runDnsVerificationCheck(institute);

  await audit({
    action: 'institute.verify-dns',
    entity: 'Institute',
    entityId: institute._id,
    after: { dnsVerificationStatus: status, complete: isDnsVerificationComplete(institute) },
  });

  res.json({ success: true, data: { status, complete: isDnsVerificationComplete(institute) } });
}));

/**
 * POST /institutes/onboarding/:token/submit — the point-of-contact's one-shot
 * submission. Flips the row to the "received" state (derived: status stays
 * 'pending', submittedAt gets set — no separate status literal needed, see
 * task-list note in GENERALIZATION_PLAN.md G2). `studentIdFormat.pattern` /
 * `facultyIdFormat.pattern` are ALWAYS derived server-side from the submitted
 * mask, never taken from the request body directly — this endpoint has no
 * auth, so a client-supplied regex string would be a ReDoS vector.
 */
router.post('/onboarding/:token/submit', asyncHandler(async (req: Request, res: Response) => {
  const parsed = submitSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: parsed.error.errors },
    });
  }
  const data = parsed.data;

  const institute = await Institute.findOne({ enrollmentToken: req.params.token });
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INVALID_TOKEN', message: 'This enrollment link is invalid or has expired' } });
  }
  if (institute.status !== 'pending' || institute.submittedAt) {
    return res.status(409).json({ success: false, error: { code: 'ALREADY_SUBMITTED', message: 'This enrollment request has already been submitted' } });
  }

  const verified = await getTurnstileVerifier().verify(data.turnstileToken, req.ip);
  if (!verified) {
    return res.status(400).json({ success: false, error: { code: 'TURNSTILE_VERIFICATION_FAILED', message: 'Verification failed. Please try again.' } });
  }

  institute.name = data.name;
  institute.shortName = data.shortName;
  institute.website = data.website;
  institute.emailDomains = data.emailDomains;
  // Cast: same zod-refine-vs-strictNullChecks-off quirk as pointOfContact below —
  // countRangeSchema's .refine() widens the inferred type's fields to optional
  // even though min/max are both non-optional z.number() at runtime.
  institute.expectedStudentCount = data.expectedStudentCount as { min: number; max: number };
  institute.expectedFacultyCount = data.expectedFacultyCount as { min: number; max: number };
  // Same "compare, don't just overwrite" reasoning as G13's User.mobileVerified
  // reset bug: an earlier step in this same wizard (mobile/verify below) may
  // already have set pointOfContact.phoneVerified on this Institute doc — a
  // wholesale overwrite here would silently wipe it even when the phone
  // number never changed. Only keeps the flag when the number is unchanged.
  const phoneVerified = institute.pointOfContact?.phoneVerified === true
    && institute.pointOfContact?.phone === data.pointOfContact.phone;
  // Cast: apps/api's tsconfig.build.json runs with strict/strictNullChecks
  // off, which makes zod's inferred required-field types read as optional to
  // TS's structural check here — data.pointOfContact.name/.email are both
  // runtime-validated non-empty by submitSchema regardless.
  institute.pointOfContact = { ...data.pointOfContact, phoneVerified } as { name: string; email: string; phone?: string; phoneVerified?: boolean };
  institute.studentIdFormat = {
    mask: data.studentIdFormat.mask,
    pattern: buildIdFormatPattern(data.studentIdFormat.mask),
    example: data.studentIdFormat.example,
  };
  institute.facultyIdFormat = {
    mask: data.facultyIdFormat.mask,
    pattern: buildIdFormatPattern(data.facultyIdFormat.mask),
    example: data.facultyIdFormat.example,
  };
  institute.timezone = data.timezone;
  institute.mobileCountryCode = data.mobileCountryCode;
  institute.submittedAt = new Date();

  try {
    await institute.save();
  } catch (error: any) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        error: { code: 'DOMAIN_ALREADY_CLAIMED', message: 'One or more of these email domains is already registered to another institute' },
      });
    }
    logger.error('Institute enrollment submission failed:', error);
    throw error;
  }

  await audit({
    action: 'institute.submit-enrollment',
    entity: 'Institute',
    entityId: institute._id,
    after: { name: institute.name, emailDomains: institute.emailDomains },
  });

  res.json({ success: true, data: { status: institute.status, submitted: true } });
}));

export default router;
