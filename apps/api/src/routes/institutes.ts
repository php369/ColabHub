import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { requireOnboardingEnabled } from '../middleware/onboardingGate';
import { isOnboardingEnabled } from '../services/platformOnboardingConfigService';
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
  getEffectiveAccessState,
  DNS_VERIFICATION_TXT_PREFIX,
} from '../services/instituteService';
import { getPlatformOverview } from '../services/platformOverviewService';
import {
  invalidateSystemConfigCache,
  DEFAULT_RESEARCH_AREAS,
  BOOTSTRAP_DEFAULTS,
} from '../services/systemConfigService';
import { unlockInstituteIfDnsComplete } from '../services/instituteProvisioningService';
import { setCoordinatorFlag, CoordinatorFlagError } from '../services/adminService';
import { getTurnstileVerifier } from '../services/turnstileService';
import { isMobileVerificationRouteAvailable } from '../services/smsOtpAdapter';
import { requestInstitutePocOtp, verifyInstitutePocOtp, toIndianE164, InstitutePocOtpError } from '../services/institutePocOtpService';
import { requestInstitutePocEmailOtp, verifyInstitutePocEmailOtp, InstitutePocEmailOtpError } from '../services/institutePocEmailOtpService';
import { createCheckout, previewCheckout, confirmCheckout, CheckoutError } from '../services/paymentGateway/checkoutService';
import { approvePlanChange, PlanChangeError, type ApprovePlanChangeInput } from '../services/paymentGateway/planChangeService';
import { finalizeAuthorizedCheckout } from '../services/paymentGateway/webhookService';
import { gstinMatchesStateName, STANDARD_TIER_MONTHLY_PRICE_PAISE, STANDARD_SEAT_CAP, INSTITUTION_SEAT_MAX } from '../services/paymentGateway/pricingService';
import { sendNotification } from '../services/notifications/notificationService';
import { listTemplateKeys } from '../services/notifications/templates';
import { defaultChannelSeed } from '../services/notifications/channelPolicy';
import { matchesAnyDomain } from '../utils/emailDomain';
import { PUBLIC_EMAIL_PROVIDER_DOMAINS } from '../utils/publicEmailProviders';
import {
  canResumeSubscription,
  newResumeToken,
  EXPORT_GRANT_MS,
  isRetentionOpen,
  resolveFirstPaidCycleEndsAt,
} from '../services/paymentGateway/billingLifecycle';
import {
  pocOtpSendRateLimiter,
  dnsVerifyRateLimiter,
  meDnsVerifyRateLimiter,
  enrollmentStartRateLimiter,
  onboardingCheckoutRateLimiter,
  checkoutPreviewRateLimiter,
  checkoutConfirmRateLimiter,
} from '../middleware/userRateLimit';

function pocOtpErrorPayload(error: InstitutePocOtpError | InstitutePocEmailOtpError) {
  return {
    code: error.code,
    message: error.message,
    ...(error.retryAfterSeconds != null && { retryAfterSeconds: error.retryAfterSeconds }),
  };
}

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

// MD12: same shape/caps as Institute.ts's BillingAddressSchema.
const billingAddressInputSchema = z.object({
  line1: z.string().trim().min(1).max(300),
  line2: z.string().trim().max(300).optional(),
  city: z.string().trim().min(1).max(100),
  district: z.string().trim().max(100).optional(),
  state: z.string().trim().min(1).max(100),
  pin: z.string().trim().min(1).max(12),
  country: z.string().trim().max(100).optional(),
});

const submitSchema = z.object({
  name: z.string().trim().min(1).max(200),
  shortName: z.string().trim().min(1).max(50),
  website: z.string().trim().max(500).regex(WEBSITE_REGEX, 'Enter a full URL, e.g. https://university.edu'),
  emailDomains: z.array(z.string().trim().toLowerCase().regex(DOMAIN_REGEX, 'Enter a valid domain')).min(1).max(20),
  // Optional leftovers from older forms. No current path requires them.
  expectedStudentCount: countRangeSchema.optional(),
  expectedFacultyCount: countRangeSchema.optional(),
  // Institution-tier seats-required. Optional at the schema so Standard submits
  // aren't rejected for omitting it; requiredness + the >3000 floor are enforced below
  // from the institute's own requestedTier (never a client-supplied tier claim).
  seatLimit: z.number().int().optional(),
  pointOfContact: z.object({
    name: z.string().trim().min(1).max(200),
    email: z.string().trim().toLowerCase().max(200).regex(EMAIL_REGEX, 'Enter a valid email address'),
    phone: z.string().trim().min(1).max(30),
  }),
  studentIdFormat: idFormatInputSchema,
  facultyIdFormat: idFormatInputSchema,
  timezone: z.string().trim().min(1).max(100),
  // G13: country calling code for SMS OTP delivery.
  mobileCountryCode: z.string().trim().regex(/^\+\d{1,4}$/, 'Must look like "+91"'),
  // MD12: the reimbursement checkbox + its two conditional branches. Cross-field requiredness
  // (legalName/gstin/billingAddress when true, payerAddress when false) is enforced manually
  // below, not via zod .refine() — the resulting error needs a specific field path per branch.
  billToUniversity: z.boolean(),
  legalName: z.string().trim().max(200).optional(),
  gstin: z.string().trim().toUpperCase().max(15).regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Enter a valid 15-character GSTIN').optional(),
  billingAddress: billingAddressInputSchema.optional(),
  payerAddress: billingAddressInputSchema.optional(),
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
 * GET /institutes/admin/platform-overview — global admin home: revenue, growth,
 * institutes needing attention, and the sign-up funnel. Cross-institute by
 * definition.
 */
router.get('/admin/platform-overview', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  const overview = await getPlatformOverview();
  res.json({ success: true, data: overview });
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
    notificationChannels: defaultChannelSeed(listTemplateKeys()),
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

const setPriceAndApproveSchema = z.object({
  adminSetPriceRupees: z.number().positive(),
}).strict();

/**
 * POST /institutes/admin/:id/set-price-and-approve — MD3's Institution-tier happy path: the
 * platform owner prices a submitted request and emails the *same* enrollmentToken URL back to
 * the point of contact as a tokenized payment link (no new token — the onboarding wizard's own
 * GET /onboarding/:token response already resolves an Institution-tier row with a price set
 * straight to a payment step, see the wizard's tier-state branching). Distinct from the older
 * `/admin/:id/approve` above, which stays as the manual, payment-free override for pilots/comps
 * (task list: "retain a manual admin override") — this route is the new default path.
 */
router.post('/admin/:id/set-price-and-approve', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = setPriceAndApproveSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'A positive price (in rupees) is required', details: parsed.error.errors },
    });
  }

  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (institute.requestedTier !== 'institution') {
    return res.status(400).json({ success: false, error: { code: 'NOT_INSTITUTION_TIER', message: 'This route only applies to Institution-tier requests' } });
  }
  if (institute.status !== 'pending' || !institute.submittedAt) {
    return res.status(400).json({
      success: false,
      error: { code: 'NOT_YET_SUBMITTED', message: 'This institute has not submitted its enrollment request yet' },
    });
  }
  if (!institute.pointOfContact?.email) {
    return res.status(400).json({ success: false, error: { code: 'NO_CONTACT_EMAIL', message: 'This institute has no point-of-contact email on file' } });
  }

  const before = { adminSetPrice: institute.adminSetPrice };
  institute.adminSetPrice = Math.round(parsed.data.adminSetPriceRupees * 100);
  await institute.save();
  invalidateInstituteCache();

  await audit({
    req,
    action: 'institute.set-price-and-approve',
    entity: 'Institute',
    entityId: institute._id,
    before,
    after: { adminSetPrice: institute.adminSetPrice },
  });

  await sendNotification({
    email: institute.pointOfContact.email,
    templateKey: 'enrollment.payment-link',
    data: {
      instituteName: institute.name,
      amount: `Rs. ${(institute.adminSetPrice / 100).toLocaleString('en-IN')}`,
      link: `${config.FRONTEND_URL}/institute-onboarding/${institute.enrollmentToken}`,
    },
    channels: ['email'],
  });

  res.json({ success: true, data: { institute } });
}));

const approvePlanChangeSchema = z.object({
  adminSetPriceRupees: z.number().positive(),
  seatLimit: z.number().int().min(1).max(10_000_000).optional(),
}).strict();

/**
 * POST /institutes/admin/:id/approve-plan-change — MD20: the platform owner prices and approves
 * a live institute's Standard -> Institution upgrade request. Creates the per-institute Razorpay
 * Plan, stores the price on the institute (so `resolveInstitutionPlanId` and the promo-revert
 * path both read a real value), and notifies the institute-admin to authorize the new mandate.
 */
router.post('/admin/:id/approve-plan-change', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = approvePlanChangeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'A positive price (in rupees) is required', details: parsed.error.errors },
    });
  }
  try {
    const data = await approvePlanChange(req.params.id, parsed.data as ApprovePlanChangeInput);
    res.json({ success: true, data });
  } catch (error) {
    if (error instanceof PlanChangeError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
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
 * only field SMS OTP needs that G2's one-time enrollment form can't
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
 * POST /institutes/admin/:id/send-resume-link — platform-admin issues a public
 * checkout link so a locked-out institute can resume the same subscription
 * (and the same academic data) while the 1-month retention window is open.
 */
router.post('/admin/:id/send-resume-link', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (!canResumeSubscription(institute)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'RESUME_NOT_AVAILABLE',
        message: 'A resume link can only be issued while access is locked and academic data is still retained.',
      },
    });
  }
  const pocEmail = institute.pointOfContact?.email;
  if (!pocEmail) {
    return res.status(400).json({
      success: false,
      error: { code: 'NO_POINT_OF_CONTACT', message: 'This institute has no point-of-contact email on file.' },
    });
  }

  const { token, expiresAt } = newResumeToken();
  institute.resumeToken = token;
  institute.resumeTokenExpiresAt = expiresAt;
  await institute.save();

  const resumeUrl = `${config.FRONTEND_URL}/resume/${token}`;
  await sendNotification({
    email: pocEmail,
    templateKey: 'billing.resume-link',
    data: {
      instituteName: institute.name,
      pocName: institute.pointOfContact?.name ?? '',
      resumeUrl,
      expiresAt: expiresAt.toISOString(),
    },
    channels: ['email'],
  });

  await audit({
    req,
    action: 'billing.resume-link-sent',
    entity: 'Institute',
    entityId: institute._id,
    after: { expiresAt },
  });

  res.json({ success: true, data: { resumeUrl, expiresAt } });
}));

router.post('/admin/:id/approve-resume', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (!canResumeSubscription(institute)) {
    return res.status(400).json({
      success: false,
      error: { code: 'RESUME_NOT_AVAILABLE', message: 'Resume is only available while access is locked and academic data is still retained.' },
    });
  }
  const pocEmail = institute.pointOfContact?.email;
  if (!pocEmail) {
    return res.status(400).json({ success: false, error: { code: 'NO_POINT_OF_CONTACT', message: 'This institute has no point-of-contact email on file.' } });
  }
  const { token, expiresAt } = newResumeToken();
  institute.resumeToken = token;
  institute.resumeTokenExpiresAt = expiresAt;
  institute.resumeRequestedAt = undefined;
  await institute.save();
  const resumeUrl = `${config.FRONTEND_URL}/resume/${token}`;
  await sendNotification({
    email: pocEmail,
    templateKey: 'billing.resume-link',
    data: {
      instituteName: institute.name,
      pocName: institute.pointOfContact?.name ?? '',
      resumeUrl,
      expiresAt: expiresAt.toISOString(),
    },
    channels: ['email'],
  });
  await audit({ req, action: 'billing.resume-approved', entity: 'Institute', entityId: institute._id, after: { expiresAt } });
  res.json({ success: true, data: { resumeUrl, expiresAt } });
}));

router.post('/admin/:id/dismiss-resume', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  institute.resumeRequestedAt = undefined;
  await institute.save();
  await audit({ req, action: 'billing.resume-dismissed', entity: 'Institute', entityId: institute._id });
  res.json({ success: true, data: { dismissed: true } });
}));

router.post('/admin/:id/grant-export', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  if (!isRetentionOpen(institute)) {
    return res.status(400).json({
      success: false,
      error: { code: 'EXPORT_NOT_AVAILABLE', message: 'Export access can only be granted while academic data is still retained.' },
    });
  }
  const expiresAt = new Date(Date.now() + EXPORT_GRANT_MS);
  institute.exportGrantExpiresAt = expiresAt;
  institute.exportRequestedAt = undefined;
  await institute.save();
  invalidateInstituteCache();
  const pocEmail = institute.pointOfContact?.email;
  if (pocEmail) {
    await sendNotification({
      email: pocEmail,
      templateKey: 'generic',
      data: {
        subject: `Export access granted — ${institute.name}`,
        message: `You have 48 hours of access to Control Panel → Exports for ${institute.name}. Sign in with your institute-admin account. Access expires ${expiresAt.toISOString()}.`,
        instituteName: institute.name,
      },
      channels: ['email'],
    });
  }
  await audit({ req, action: 'billing.export-granted', entity: 'Institute', entityId: institute._id, after: { expiresAt } });
  res.json({ success: true, data: { expiresAt } });
}));

router.post('/admin/:id/dismiss-export', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  institute.exportRequestedAt = undefined;
  await institute.save();
  await audit({ req, action: 'billing.export-dismissed', entity: 'Institute', entityId: institute._id });
  res.json({ success: true, data: { dismissed: true } });
}));

router.post('/admin/:id/dns-bypass', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const institute = await Institute.findById(req.params.id);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  const accessState = getEffectiveAccessState(institute);
  if (accessState === 'active' || accessState === 'overdue' || institute.firstActivatedAt) {
    return res.status(400).json({
      success: false,
      error: { code: 'DNS_BYPASS_LOCKED', message: 'DNS bypass cannot be changed after the institute is active.' },
    });
  }
  const now = new Date();
  institute.requireDnsVerification = false;
  institute.dnsVerifiedAt = now;
  institute.dnsVerifications = (institute.emailDomains ?? []).map((domain) => ({ domain, verifiedAt: now }));
  if (institute.accessState === 'frozen-pending-dns') {
    institute.accessState = 'active';
    if (!institute.firstActivatedAt) institute.firstActivatedAt = now;
  }
  await institute.save();
  invalidateInstituteCache();
  await audit({
    req,
    action: 'institute.dns-bypass',
    entity: 'Institute',
    entityId: institute._id,
    after: { requireDnsVerification: false, accessState: institute.accessState },
  });
  res.json({ success: true, data: { institute } });
}));

const startSchema = z.object({
  tier: z.enum(['standard', 'institution']),
  turnstileToken: z.string().optional(),
}).strict();

/**
 * Institute.name is `required` at the schema level, but a self-serve row is created before the
 * visitor has typed anything — this stands in until /submit overwrites it with the real name.
 * It is an internal placeholder and must NEVER reach the client: GET /onboarding/:token strips
 * it (a visitor seeing "Welcome, (unnamed enrollment)" is exactly the kind of seam that costs
 * trust in the first ten seconds), and InstituteEnrolmentsPage renders such rows as
 * "Unnamed enrollment" itself rather than echoing this string.
 */
const SELF_SERVE_PLACEHOLDER_NAME = '(unnamed enrollment)';

/**
 * POST /institutes/onboarding/start — M2's self-serve replacement for
 * admin/generate-link: mints a fresh pending Institute row (placeholder
 * name, overwritten at /submit) and enrollment token with no admin
 * involvement, Turnstile-protected (GD11 extended to this new public
 * entry point) and IP-rate-limited since each call is a real row write.
 * `name` starts as a placeholder — the wizard's own "basics" step always
 * overwrites it at /submit, same as the admin-generated-link flow already did.
 */
router.post('/onboarding/start', requireOnboardingEnabled, enrollmentStartRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: parsed.error.errors },
    });
  }

  const verified = await getTurnstileVerifier().verify(parsed.data.turnstileToken, req.ip);
  if (!verified) {
    return res.status(400).json({ success: false, error: { code: 'TURNSTILE_VERIFICATION_FAILED', message: 'Verification failed. Please try again.' } });
  }

  // config/database.ts sets `retryWrites: true`: if this insert's *acknowledgment* is lost on
  // a flaky connection to Atlas, the driver automatically resends the identical insert
  // (same _id) — if the original actually landed, the resend surfaces as a normal 11000 even
  // though the write succeeded. Retrying with a brand-new random token on every 11000 (as an
  // earlier version of this route did) treats that as a real collision and blindly redoes the
  // insert instead of recovering it, which under a sustained connection blip just repeats the
  // same race on every attempt and eventually gives up with a false failure. Recover the
  // already-inserted row by its own token first; only mint a fresh one if it genuinely isn't
  // there (an actual — vanishingly unlikely — token collision, or an unrelated 11000).
  let institute: IInstitute | undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt < 3 && !institute; attempt++) {
    const candidateToken = crypto.randomBytes(24).toString('hex');
    try {
      institute = await Institute.create({
        name: SELF_SERVE_PLACEHOLDER_NAME,
        status: 'pending',
        enrollmentToken: candidateToken,
        requestedTier: parsed.data.tier,
        // M2/MD3: DNS ownership verification is now the paid-institute unlock mechanism
        // (frozen-pending-dns -> active), not just the legacy pre-payment admin-approve gate —
        // every self-serve row requires it, unlike admin-generated links (which default off).
        requireDnsVerification: true,
        dnsVerificationToken: generateDnsVerificationToken(),
      });
    } catch (error: any) {
      lastError = error;
      if (error?.code !== 11000) throw error;
      const alreadyInserted = await Institute.findOne({ enrollmentToken: candidateToken });
      if (alreadyInserted) {
        logger.warn('Institute enrollment-start hit a retryable-write duplicate-key on its own just-inserted row — recovered, not retried.');
        institute = alreadyInserted;
        break;
      }
      logger.warn(`Institute enrollment-start hit a duplicate-key retry on attempt ${attempt + 1}`);
    }
  }
  if (!institute) {
    logger.error('Institute enrollment-start failed after 3 duplicate-key retries:', lastError);
    return res.status(503).json({ success: false, error: { code: 'START_FAILED', message: 'Something went wrong starting your enrollment — please try again.' } });
  }

  await audit({
    req,
    action: 'institute.enrollment-start',
    entity: 'Institute',
    entityId: institute._id,
    after: { requestedTier: parsed.data.tier },
  });

  res.status(201).json({ success: true, data: { token: institute.enrollmentToken } });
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

  // Pause / refund a ₹0 hold capture if Razorpay authorized but webhooks were missed.
  if (institute.accessState === 'frozen-pending-dns' && institute.razorpaySubscriptionId) {
    void finalizeAuthorizedCheckout(institute.razorpaySubscriptionId).catch((error) => {
      logger.warn('Onboarding GET: could not reconcile authorized checkout', {
        instituteId: String(institute._id),
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  // Master switch (PlatformOnboardingConfig). Left as a payload field rather than a 403 on this
  // GET: the wizard needs data to render an honest "paused" state, and the reconciliation
  // side-effect above must still run for an in-flight, already-paid row.
  const onboardingPaused = !(await isOnboardingEnabled());

  res.json({
    success: true,
    data: {
      status: institute.status,
      submitted: !!institute.submittedAt,
      // Global-admin's onboarding master switch. Only the pre-submission wizard branch acts on
      // this — a row that already submitted or paid is past the gate and finishes normally.
      onboardingPaused,
      // Shown even pre-submission (the admin's own entry at generate-link
      // time) so whoever opens the link can immediately see which
      // institution it's meant for — a quick, visible sanity check against
      // a leaked/misdirected link, not a security boundary by itself.
      // A self-serve row has no real name yet, only the internal placeholder — withheld
      // entirely rather than shown, so the wizard renders its neutral copy instead.
      name: institute.name === SELF_SERVE_PLACEHOLDER_NAME ? undefined : institute.name,
      rejectionReason: institute.rejectionReason,
      // Mirrors /public/institute-info's mobileVerificationEnabled — the
      // point-of-contact phone verification sub-step only renders once real
      // MSG91 credentials exist server-side, same "ships disabled" rule as G13.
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
      // M2: tier-aware wizard branching + the payment/DNS state machine's public-facing shape.
      // `requestedTier` drives the wizard before a price exists; `plan` is unset until checkout
      // actually succeeds (checkoutService reads whichever of the two is set).
      requestedTier: institute.requestedTier,
      plan: institute.plan,
      accessState: institute.accessState,
      billingStatus: institute.billingStatus,
      // Institution-tier only: unset until the platform owner prices the deal (M2's
      // set-price-and-approve). Standard's fixed price is a platform constant, not per-row.
      adminSetPriceRupees: institute.adminSetPrice ? institute.adminSetPrice / 100 : undefined,
      standardTierMonthlyPriceRupees: STANDARD_TIER_MONTHLY_PRICE_PAISE / 100,
      pointOfContactEmailVerified: institute.pointOfContact?.emailVerified === true,
      // Checkout summary's "Contact information" panel — read-only display of what was already
      // collected/verified earlier in the wizard, never editable from the payment step itself.
      pointOfContactEmail: institute.pointOfContact?.email,
      pointOfContactPhone: institute.pointOfContact?.phone
        ? `${institute.mobileCountryCode ?? '+91'} ${institute.pointOfContact.phone}`
        : undefined,
      pointOfContactName: institute.pointOfContact?.name,
      // M2: so the payment step can show a read-only summary of what was collected on the
      // form, as a display-only panel.
      billToUniversity: institute.billToUniversity,
      legalName: institute.legalName,
      gstin: institute.gstin,
      billingAddress: institute.billingAddress,
      payerAddress: institute.payerAddress,
      // Seat copy on the payment step — Standard's cap is set at submit; Institution
      // stays uncapped and shows the expected range collected in the wizard.
      seatLimit: institute.seatLimit,
      expectedStudentCount: institute.expectedStudentCount,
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
 * POST /institutes/onboarding/:token/mobile/send — SMS OTP for the
 * point of contact's phone (G2 form enhancement). Unauthenticated by design,
 * same trust model as the rest of /onboarding/:token/* — the unguessable
 * token is the authorization. Rate-limited per-token+IP since this can
 * trigger a real SMS send.
 */
router.post('/onboarding/:token/mobile/send', requireOnboardingEnabled, pocOtpSendRateLimiter, asyncHandler(async (req: Request, res: Response) => {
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
    res.json({
      success: true,
      data: {
        sent: true,
        loggedOnly: result.loggedOnly,
        sendCount: result.sendCount,
        resendAfterSeconds: result.resendAfterSeconds,
        expiresAt: result.expiresAt,
      },
    });
  } catch (error) {
    if (error instanceof InstitutePocOtpError) {
      return res.status(error.statusCode).json({ success: false, error: pocOtpErrorPayload(error) });
    }
    throw error;
  }
}));

router.post('/onboarding/:token/mobile/verify', requireOnboardingEnabled, asyncHandler(async (req: Request, res: Response) => {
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
      return res.status(error.statusCode).json({ success: false, error: pocOtpErrorPayload(error) });
    }
    throw error;
  }
}));

const pocEmailOtpSendSchema = z.object({
  email: z.string().trim().toLowerCase().max(200).regex(EMAIL_REGEX, 'Enter a valid email address'),
}).strict();

/**
 * POST /institutes/onboarding/:token/email/send — MD10 email OTP for the
 * point of contact's email (both self-serve tiers). Same unauthenticated,
 * token-authorized, rate-limited shape as /mobile/send.
 */
router.post('/onboarding/:token/email/send', requireOnboardingEnabled, pocOtpSendRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const institute = await resolveInstituteByToken(req.params.token, res);
  if (!institute) return;

  const parsed = pocEmailOtpSendSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Enter a valid email address', details: parsed.error.errors } });
  }

  try {
    const result = await requestInstitutePocEmailOtp(institute, parsed.data.email, req);
    res.json({
      success: true,
      data: {
        sent: true,
        loggedOnly: result.loggedOnly,
        sendCount: result.sendCount,
        resendAfterSeconds: result.resendAfterSeconds,
        expiresAt: result.expiresAt,
      },
    });
  } catch (error) {
    if (error instanceof InstitutePocEmailOtpError) {
      return res.status(error.statusCode).json({ success: false, error: pocOtpErrorPayload(error) });
    }
    throw error;
  }
}));

router.post('/onboarding/:token/email/verify', requireOnboardingEnabled, asyncHandler(async (req: Request, res: Response) => {
  const institute = await resolveInstituteByToken(req.params.token, res);
  if (!institute) return;

  const parsed = pocOtpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Enter the 6-digit code', details: parsed.error.errors } });
  }

  try {
    await verifyInstitutePocEmailOtp(institute, parsed.data.code, req);
    res.json({ success: true, data: { verified: true } });
  } catch (error) {
    if (error instanceof InstitutePocEmailOtpError) {
      return res.status(error.statusCode).json({ success: false, error: pocOtpErrorPayload(error) });
    }
    throw error;
  }
}));

const onboardingCheckoutSchema = z.object({ promoCode: z.string().trim().max(40).optional() }).strict();

/**
 * POST /institutes/onboarding/:token/checkout/preview — read-only subtotal/discount/GST/total
 * quote for the checkout page's summary panel, so the breakdown is visible immediately instead of
 * only after the visitor clicks through to the real (subscription-minting) checkout call below.
 * Same token-authorized trust model as the rest of /onboarding/:token/*.
 */
router.post('/onboarding/:token/checkout/preview', requireOnboardingEnabled, checkoutPreviewRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const institute = await resolveInstituteByToken(req.params.token, res);
  if (!institute) return;

  const parsed = onboardingCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: parsed.error.errors } });
  }

  try {
    const result = await previewCheckout({ instituteId: String(institute._id), promoCode: parsed.data.promoCode });
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

/**
 * POST /institutes/onboarding/:token/checkout — M2's real handoff into M4's payment core,
 * replacing billing.ts's throwaway admin-only entry point. Public/token-authorized because no
 * institute-admin User exists yet at this point in the flow (that's created on payment success,
 * see instituteProvisioningService.ts) — createCheckout() itself is unaware of the caller's auth
 * shape, it only ever needs an instituteId.
 */
router.post('/onboarding/:token/checkout/confirm', checkoutConfirmRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const institute = await resolveInstituteByToken(req.params.token, res);
  if (!institute) return;
  try {
    const result = await confirmCheckout(String(institute._id));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

router.post('/onboarding/:token/checkout', requireOnboardingEnabled, onboardingCheckoutRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const institute = await resolveInstituteByToken(req.params.token, res);
  if (!institute) return;

  const parsed = onboardingCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: parsed.error.errors } });
  }

  try {
    const result = await createCheckout({ instituteId: String(institute._id), promoCode: parsed.data.promoCode });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof CheckoutError) {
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
  // M2/MD3: a self-serve institute that already paid unlocks frozen-pending-dns -> active right
  // here — a no-op for the legacy G2 pre-payment path (accessState is unset there).
  await unlockInstituteIfDnsComplete(institute);

  await audit({
    action: 'institute.verify-dns',
    entity: 'Institute',
    entityId: institute._id,
    after: { dnsVerificationStatus: status, complete: isDnsVerificationComplete(institute), accessState: institute.accessState },
  });

  res.json({ success: true, data: { status, complete: isDnsVerificationComplete(institute), accessState: institute.accessState } });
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
router.post('/onboarding/:token/submit', requireOnboardingEnabled, asyncHandler(async (req: Request, res: Response) => {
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

  // Institution collects a single all-roles seatLimit. Standard never sends one —
  // the cap is stamped below. A client-supplied seatLimit on Standard is ignored
  // so a tampered request cannot raise the 3,000 cap.
  if (institute.requestedTier === 'institution') {
    const seats = data.seatLimit;
    if (typeof seats !== 'number') {
      return res.status(400).json({
        success: false,
        error: { code: 'SEAT_LIMIT_REQUIRED', message: `Enter how many seats you need — more than ${STANDARD_SEAT_CAP.toLocaleString('en-IN')}.` },
      });
    }
    if (seats < 1) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Enter a valid seat count' },
      });
    }
    if (seats <= STANDARD_SEAT_CAP) {
      return res.status(400).json({
        success: false,
        error: { code: 'SEAT_LIMIT_TOO_LOW', message: `Institution is for more than ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats. Choose Standard for up to ${STANDARD_SEAT_CAP.toLocaleString('en-IN')}.` },
      });
    }
    if (seats > INSTITUTION_SEAT_MAX) {
      return res.status(400).json({
        success: false,
        error: { code: 'SEAT_LIMIT_TOO_HIGH', message: `Enter at most ${INSTITUTION_SEAT_MAX.toLocaleString('en-IN')} seats.` },
      });
    }
  }

  // A real institution has its own domain, never a public webmail/disposable provider — and
  // unlike most bad input here, a rejected-at-submit attempt never becomes a permanent row at
  // all: the abandoned-enrollment purge job deliberately never deletes a *submitted* row (a
  // submitted one is a real lead), so this is the only point that closes off "spam the form
  // with gmail.com" as a way to grow the database with rows nothing ever cleans up.
  const publicDomains = data.emailDomains.filter((d) => matchesAnyDomain(d, PUBLIC_EMAIL_PROVIDER_DOMAINS));
  if (publicDomains.length > 0) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'PUBLIC_EMAIL_DOMAIN_NOT_ALLOWED',
        message: `${publicDomains.join(', ')} ${publicDomains.length === 1 ? 'is' : 'are'} a public email provider, not an institutional domain. Enter your institution's own email domain.`,
        publicDomains,
      },
    });
  }

  // MD12: cross-field requiredness the schema itself can't express, plus the GSTIN-state
  // cross-check — surfaced as a specific inline error, not a silent acceptance or a 500.
  if (data.billToUniversity) {
    if (!data.legalName || !data.gstin || !data.billingAddress) {
      return res.status(400).json({
        success: false,
        error: { code: 'UNIVERSITY_DETAILS_INCOMPLETE', message: 'University legal name, GSTIN, and billing address are required' },
      });
    }
    if (!gstinMatchesStateName(data.gstin, data.billingAddress.state)) {
      return res.status(400).json({
        success: false,
        error: { code: 'GSTIN_STATE_MISMATCH', message: "The GSTIN's embedded state code does not match the billing address state — since state is derived from the PIN code, double-check the GSTIN" },
      });
    }
  } else if (!data.payerAddress) {
    return res.status(400).json({
      success: false,
      error: { code: 'PAYER_ADDRESS_MISSING', message: 'Your billing address is required' },
    });
  }

  // M2/MD10: self-serve enrollments (Standard + Institution) must complete POC
  // OTP before submit — legacy admin-generated links (no requestedTier) skip this.
  if (institute.requestedTier) {
    const pocEmail = data.pointOfContact.email.toLowerCase();
    if (institute.pointOfContact?.emailVerified !== true || institute.pointOfContact?.email?.toLowerCase() !== pocEmail) {
      return res.status(400).json({
        success: false,
        error: { code: 'POC_EMAIL_NOT_VERIFIED', message: 'Verify the point-of-contact email before submitting' },
      });
    }
    if (isMobileVerificationRouteAvailable()) {
      const phoneDigits = data.pointOfContact.phone.replace(/\D/g, '').slice(-10);
      const phoneE164 = phoneDigits.length === 10 ? toIndianE164(phoneDigits) : data.pointOfContact.phone;
      if (institute.pointOfContact?.phoneVerified !== true || institute.pointOfContact?.phone !== phoneE164) {
        return res.status(400).json({
          success: false,
          error: { code: 'POC_PHONE_NOT_VERIFIED', message: 'Verify the point-of-contact mobile number before submitting' },
        });
      }
    }
  }

  institute.name = data.name;
  institute.shortName = data.shortName;
  institute.website = data.website;
  institute.emailDomains = data.emailDomains;
  // Cast: same zod-refine-vs-strictNullChecks-off quirk noted below — countRangeSchema's
  // .refine() widens the inferred type's fields to optional even though min/max are both
  // non-optional z.number() at runtime, and the `if` above already guards presence.
  if (data.expectedStudentCount) institute.expectedStudentCount = data.expectedStudentCount as { min: number; max: number };
  if (data.expectedFacultyCount) institute.expectedFacultyCount = data.expectedFacultyCount as { min: number; max: number };
  // Same "compare, don't just overwrite" reasoning as G13's User.mobileVerified reset bug:
  // an earlier step in this same wizard (mobile/verify, email/verify below) may already have
  // set pointOfContact.phoneVerified/emailVerified on this Institute doc — a wholesale
  // overwrite here would silently wipe it even when the number/address never changed.
  const phoneVerified = institute.pointOfContact?.phoneVerified === true
    && institute.pointOfContact?.phone === data.pointOfContact.phone;
  const emailVerified = institute.pointOfContact?.emailVerified === true
    && institute.pointOfContact?.email === data.pointOfContact.email;
  // Cast: apps/api's tsconfig.build.json runs with strict/strictNullChecks
  // off, which makes zod's inferred required-field types read as optional to
  // TS's structural check here — data.pointOfContact.name/.email are both
  // runtime-validated non-empty by submitSchema regardless.
  institute.pointOfContact = { ...data.pointOfContact, phoneVerified, emailVerified } as { name: string; email: string; phone?: string; phoneVerified?: boolean; emailVerified?: boolean };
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
  institute.billToUniversity = data.billToUniversity;
  institute.legalName = data.billToUniversity ? data.legalName : undefined;
  institute.gstin = data.billToUniversity ? data.gstin : undefined;
  // Cast: same schema-optionality-vs-runtime-required quirk — the MD12 branch check above
  // (UNIVERSITY_DETAILS_INCOMPLETE/PAYER_ADDRESS_MISSING) already guarantees whichever address
  // is kept here is fully present.
  institute.billingAddress = data.billToUniversity ? (data.billingAddress as { line1: string; city: string; state: string; pin: string; line2?: string }) : undefined;
  institute.payerAddress = data.billToUniversity ? undefined : (data.payerAddress as { line1: string; city: string; state: string; pin: string; line2?: string });
  // MD6: Standard's form has no seats field — we always stamp the 3,000 cap here
  // (never a schema default, never a client-supplied number, so a tampered body
  // cannot raise it). Institution's cap is the seats-required figure collected above.
  if (institute.requestedTier === 'standard') {
    institute.seatLimit = STANDARD_SEAT_CAP;
  } else if (institute.requestedTier === 'institution') {
    institute.seatLimit = data.seatLimit;
  }
  institute.submittedAt = new Date();

  try {
    await institute.save();
  } catch (error: any) {
    if (error.code === 11000) {
      const healed = await tryReleaseStaleDomainClaim(data.emailDomains, institute._id);
      if (healed) {
        try {
          await institute.save();
        } catch (retryError: any) {
          if (retryError.code !== 11000) { logger.error('Institute enrollment submission retry failed:', retryError); throw retryError; }
          return res.status(409).json({
            success: false,
            error: { code: 'DOMAIN_ALREADY_CLAIMED', message: 'One or more of these email domains is already registered to another institute' },
          });
        }
      } else {
        return res.status(409).json({
          success: false,
          error: { code: 'DOMAIN_ALREADY_CLAIMED', message: 'One or more of these email domains is already registered to another institute' },
        });
      }
    } else {
      logger.error('Institute enrollment submission failed:', error);
      throw error;
    }
  }

  await audit({
    action: 'institute.submit-enrollment',
    entity: 'Institute',
    entityId: institute._id,
    after: { name: institute.name, emailDomains: institute.emailDomains },
  });

  // M2: self-serve only — an admin-generated link's recipient already has the link (the admin
  // sent it), and the legacy flow never reaches a payment step this email would need to survive
  // for. Awaited, not fire-and-forget: sendNotification's own contract is "never throws" (a
  // failed send must not fail the mutation that triggered it), so awaiting it costs nothing and
  // avoids an orphaned unhandled promise.
  if (institute.requestedTier && institute.pointOfContact?.email) {
    await sendNotification({
      email: institute.pointOfContact.email,
      templateKey: 'enrollment.resume-link',
      data: {
        instituteName: institute.name,
        link: `${config.FRONTEND_URL}/institute-onboarding/${institute.enrollmentToken}`,
      },
      channels: ['email'],
    });
  }

  res.json({ success: true, data: { status: institute.status, submitted: true } });
}));

/**
 * M2: a self-serve prospect's domain conflict is often not real contention — it's their own
 * earlier attempt that never paid. Distinguishes "claimed by a provisioned/paid institute" (a
 * real conflict, left alone) from "claimed by a self-serve row that was submitted 24h+ ago and
 * never reached an accessState" (abandoned, never paid) — deletes the latter and lets the
 * caller retry the save, instead of dead-ending a legitimate new prospect on someone else's
 * abandoned checkout. Deliberately narrow: only ever touches self-serve rows (requestedTier
 * set — i.e. created via /onboarding/start), never an admin-generated link someone is actively
 * using, and only once truly abandoned (accessState never got set at all, meaning payment never
 * succeeded even once).
 */
async function tryReleaseStaleDomainClaim(domains: string[], excludeId: mongoose.Types.ObjectId): Promise<boolean> {
  const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
  const conflicting = await Institute.findOne({
    _id: { $ne: excludeId },
    emailDomains: { $in: domains },
  });
  if (!conflicting) return false;
  if (!conflicting.requestedTier) return false;
  if (conflicting.accessState) return false;
  if (!conflicting.submittedAt || Date.now() - conflicting.submittedAt.getTime() < STALE_AFTER_MS) return false;

  await Institute.deleteOne({ _id: conflicting._id });
  invalidateInstituteCache();
  await audit({
    action: 'institute.stale-enrollment-released',
    entity: 'Institute',
    entityId: conflicting._id,
    before: { name: conflicting.name, emailDomains: conflicting.emailDomains },
  });
  return true;
}

function resolveMeInstituteId(req: Request): string | undefined {
  return req.user!.role === 'admin' ? (req.query.instituteId as string | undefined) : req.user!.instituteId;
}

/**
 * GET /institutes/me/dns-status — authenticated equivalent of the public
 * GET /onboarding/:token DNS fields, for the frozen-dashboard modal
 * (M2/MD2): the institute-admin has a JWT, not the original enrollment
 * token, by the time they're looking at this screen.
 */
router.get('/me/dns-status', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveMeInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const institute = await Institute.findById(instituteId);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }

  const dnsVerificationDeadline = await resolveFirstPaidCycleEndsAt(institute);

  res.json({
    success: true,
    data: {
      name: institute.name,
      accessState: getEffectiveAccessState(institute),
      dnsVerificationTxtHost: DNS_VERIFICATION_TXT_PREFIX,
      dnsVerificationToken: institute.dnsVerificationToken,
      dnsVerificationStatus: getDnsVerificationStatus(institute),
      complete: isDnsVerificationComplete(institute),
      nextBillingDate: institute.nextBillingDate?.toISOString(),
      dnsVerificationDeadline: dnsVerificationDeadline?.toISOString(),
      cancelAtCycleEnd: !!institute.cancelAtCycleEnd,
    },
  });
}));

/**
 * POST /institutes/me/verify-dns — authenticated equivalent of the public
 * /onboarding/:token/verify-dns, reachable through the frozen-pending-dns
 * accessState gate exemption in middleware/auth.ts (this route and the one
 * above are the only two carved out — everything else on an
 * institute-admin's session stays blocked until this unlocks it).
 */
router.post('/me/verify-dns', authenticate, authorize('admin', 'institute-admin'), meDnsVerifyRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveMeInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const institute = await Institute.findById(instituteId);
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }

  const status = await runDnsVerificationCheck(institute);
  await unlockInstituteIfDnsComplete(institute);

  await audit({
    req,
    action: 'institute.verify-dns',
    entity: 'Institute',
    entityId: institute._id,
    after: { dnsVerificationStatus: status, complete: isDnsVerificationComplete(institute), accessState: institute.accessState },
  });

  res.json({ success: true, data: { status, complete: isDnsVerificationComplete(institute), accessState: getEffectiveAccessState(institute) } });
}));

/**
 * PATCH /institutes/me/coordinator-flag
 * MD14: an institute-admin's own self-service toggle for the coordinator
 * flag — always self-targeted (no user id in the body, no institute lookup
 * needed), never usable to grant it to anyone else. The global-admin
 * equivalent for granting it to someone else is
 * PATCH /admin/users/:userId/coordinator-flag.
 */
router.patch('/me/coordinator-flag', authenticate, authorize('institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const selfCoordinatorFlagSchema = z.object({ isCoordinator: z.boolean() });
  const validationResult = selfCoordinatorFlagSchema.safeParse(req.body);
  if (!validationResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: validationResult.error.errors,
      },
    });
  }

  try {
    const user = await setCoordinatorFlag(req.user!.id, validationResult.data.isCoordinator, req.user!.id);
    res.json({ success: true, data: { user } });
  } catch (error) {
    if (error instanceof CoordinatorFlagError) {
      return res.status(error.statusCode).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }
    throw error;
  }
}));

export default router;
