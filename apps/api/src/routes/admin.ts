import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import {
  getUsers,
  updateUserRole,
  getSystemStats,
  generateReports,
  deleteUser,
  transferInstituteAdmin,
  InstituteAdminTransferError,
  RoleUpdateError,
  setCoordinatorFlag,
  CoordinatorFlagError,
} from '../services/adminService';
// Cohort model removed - functionality disabled
// Course model removed - functionality disabled
import { asyncHandler, CustomError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';
import mongoose from 'mongoose';
import { User } from '../models/User';
import { SystemConfig } from '../models/SystemConfig';
import { listTemplateKeys } from '../services/notifications/templates';
import { channelPolicyFor, clampChannelRule } from '../services/notifications/channelPolicy';
import { getMonthlyEmailVolume, getCurrentMonthEmailCount, getCurrentMonthEmailFailureCount } from '../services/notifications/emailVolumeService';
import { getEmailAdapter, isSesConfigured, isResendConfigured } from '../services/notifications/emailAdapter';
import { sendNotification } from '../services/notifications/notificationService';
import { getSmsOtpAdapter } from '../services/smsOtpAdapter';
import { testSmsOtpRateLimiter } from '../middleware/userRateLimit';
import crypto from 'crypto';
import { PlatformEmailConfig } from '../models/PlatformEmailConfig';
import { PlatformOnboardingConfig } from '../models/PlatformOnboardingConfig';
import { getPlatformOnboardingConfig } from '../services/platformOnboardingConfigService';
import {
  getEffectiveSystemConfig,
  invalidateSystemConfigCache,
} from '../services/systemConfigService';
import { getSoleInstitute, resolveInstituteByEmail, RESOLVABLE_STATUSES, assertSeatAvailable, SeatLimitError } from '../services/instituteService';
import { audit } from '../services/auditService';
import { Institute } from '../models/Institute';
import { TermTrack } from '../models/TermTrack';
import { Term } from '../models/Term';
import { isEmailAllowed } from '../services/systemConfigService';
import { ensureEnrollment } from '../services/enrollmentService';

/**
 * Admin's SystemConfig editor is cross-institute (GD8: admin has no instituteId
 * of its own) — until G4/G8's institute pickers land on these specific admin
 * surfaces, resolve via an explicit `?instituteId=` query param when given,
 * else the sole provisioned institute. Throws a clear error once a second
 * institute exists and no explicit id was passed, rather than guessing a tenant.
 *
 * M1: non-admin callers (when any route still allows them) are never cross-institute, so
 * they're pinned to their own session institute regardless of any `?instituteId=` they
 * might pass — never trust a non-admin caller's query param here.
 */
async function resolveAdminInstituteId(req: Request): Promise<string> {
  if (req.user?.role !== 'admin') {
    if (!req.user?.instituteId) {
      throw new CustomError('No institute associated with this account', 400, 'NO_INSTITUTE_SCOPE');
    }
    return req.user.instituteId;
  }

  const explicit = typeof req.query.instituteId === 'string' ? req.query.instituteId : undefined;
  if (explicit) return explicit;

  const sole = await getSoleInstitute();
  if (!sole) {
    throw new Error('instituteId query param is required (more than one institute is provisioned)');
  }
  return sole._id.toString();
}

const router: Router = Router();

// Validation schemas
const userSearchSchema = z.object({
  role: z.enum(['student', 'faculty', 'admin', 'view-only', 'institute-admin']).optional(),
  department: z.string().optional(),
  year: z.string().transform(Number).optional(),
  search: z.string().optional(),
  limit: z.string().transform(Number).optional(),
  skip: z.string().transform(Number).optional(),
});

const updateRoleSchema = z.object({
  // M1/MD13: 'institute-admin' is settable only via this global-admin route
  // (Master Control) — updateUserRole rejects assigning it to a student and
  // returns a non-blocking warning when it would create >1 or 0
  // institute-admins for that institute. The institute-side transfer below
  // is the only other path, and it's a distinct atomic swap, not a plain set.
  role: z.enum(['student', 'faculty', 'coordinator', 'admin', 'view-only', 'institute-admin']),
});

// Cohort schemas removed - functionality disabled

const reportDateRangeSchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

// Eligibility and Faculty Roster endpoints removed - collections dropped from database
// Authorization now based on User model fields: role, isCoordinator, department

const systemConfigUpdateSchema = z.object({
  instituteName: z.string().min(1).max(200).optional(),
  instituteShortName: z.string().max(50).optional(),
  logoUrl: z.union([z.string().url().max(2000), z.literal('')]).optional(),
  supportEmail: z.union([z.string().email().max(200), z.literal('')]).optional(),
  allowedEmailDomains: z.array(
    z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, 'Invalid domain name')
  ).min(1).max(20).optional(),
  allowlistEmails: z.array(z.string().email()).max(200).optional(),
  defaultMinCharLimits: z.record(z.number().int().min(0).max(100000)).optional(),
  projectIdPatternDefault: z.string().min(1).max(100).optional(),
  featureToggles: z.record(z.boolean()).optional(),
  notificationRetention: z.object({
    readDays: z.number().int().min(1).max(3650),
    allDays: z.number().int().min(1).max(3650),
  }).optional(),
}).strict();

/**
 * GET /admin/system-config
 * Current system configuration (bootstrap defaults if not yet seeded)
 */
router.get('/system-config', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = await resolveAdminInstituteId(req);
  const config = await getEffectiveSystemConfig(instituteId);
  res.json({ success: true, data: config });
}));

/**
 * PUT /admin/system-config
 * Partial update of the institute's SystemConfig doc (creates it on first write)
 */
router.put('/system-config', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = systemConfigUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid system configuration data',
        details: parsed.error.errors.map(e => ({ field: e.path.join('.'), message: e.message })),
      },
    });
  }

  const instituteId = await resolveAdminInstituteId(req);
  let doc = await SystemConfig.findOne({ instituteId });
  const before = doc ? doc.toJSON() : null;

  if (!doc) {
    // First write: start from effective (bootstrap) values so required fields exist
    const effective = await getEffectiveSystemConfig(instituteId);
    doc = new SystemConfig({
      instituteId,
      instituteName: effective.instituteName,
      instituteShortName: effective.instituteShortName,
      allowedEmailDomains: effective.allowedEmailDomains,
      allowlistEmails: effective.allowlistEmails,
      projectIdPatternDefault: effective.projectIdPatternDefault,
    });
  }

  doc.set(parsed.data);
  await doc.save();
  invalidateSystemConfigCache(instituteId);

  await audit({
    req,
    action: 'system-config.update',
    entity: 'SystemConfig',
    entityId: doc._id as any,
    before,
    after: doc.toJSON(),
  });

  logger.info(`SystemConfig updated by ${req.user!.email}`);
  res.json({ success: true, data: doc.toJSON() });
}));

const notificationChannelsSchema = z.object({
  channels: z.record(z.object({
    inApp: z.boolean(),
    email: z.boolean(),
  })),
}).strict();

/**
 * GET /admin/notification-channels
 * Every registered template key + its current channel rule. A key absent from
 * SystemConfig uses the Resend-thrifty policy default (in-app for academic
 * events; email-only for OTP/resume links; both for billing failures).
 */
router.get('/notification-channels', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = await resolveAdminInstituteId(req);
  const config = await getEffectiveSystemConfig(instituteId);
  const keys = listTemplateKeys();
  const channels = Object.fromEntries(
    keys.map((key) => {
      const policy = channelPolicyFor(key);
      const stored = config.notificationChannels[key];
      const rule = stored ? clampChannelRule(key, stored) : { inApp: policy.inApp, email: policy.email };
      return [key, { ...rule, lockInApp: policy.lockInApp, lockEmail: policy.lockEmail }];
    })
  );
  res.json({ success: true, data: { channels } });
}));

/**
 * PUT /admin/notification-channels
 * Replaces the whole matrix (the admin UI always sends the full set of
 * known template keys, so a partial PATCH semantic isn't needed here).
 */
router.put('/notification-channels', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = notificationChannelsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid channel matrix',
        details: parsed.error.errors.map(e => ({ field: e.path.join('.'), message: e.message })),
      },
    });
  }

  const knownKeys = new Set(listTemplateKeys());
  const unknownKeys = Object.keys(parsed.data.channels).filter((k) => !knownKeys.has(k));
  if (unknownKeys.length > 0) {
    return res.status(400).json({
      success: false,
      error: { code: 'UNKNOWN_TEMPLATE_KEY', message: 'Unknown notification template key(s)', details: unknownKeys },
    });
  }

  const instituteId = await resolveAdminInstituteId(req);
  let doc = await SystemConfig.findOne({ instituteId });
  const before = doc ? doc.notificationChannels : null;

  if (!doc) {
    const effective = await getEffectiveSystemConfig(instituteId);
    doc = new SystemConfig({
      instituteId,
      instituteName: effective.instituteName,
      instituteShortName: effective.instituteShortName,
      allowedEmailDomains: effective.allowedEmailDomains,
      allowlistEmails: effective.allowlistEmails,
      projectIdPatternDefault: effective.projectIdPatternDefault,
    });
  }

  doc.notificationChannels = Object.entries(parsed.data.channels)
    .map(([templateKey, rule]) => {
      const clamped = clampChannelRule(templateKey, { inApp: !!rule.inApp, email: !!rule.email });
      return { templateKey, inApp: clamped.inApp, email: clamped.email };
    });
  await doc.save();
  invalidateSystemConfigCache(instituteId);

  const rowsToRecord = (rows: typeof doc.notificationChannels) =>
    Object.fromEntries(rows.map((r) => [r.templateKey, { inApp: r.inApp, email: r.email }]));

  await audit({
    req,
    action: 'system-config.notification-channels-update',
    entity: 'SystemConfig',
    entityId: doc._id as any,
    before: before ? rowsToRecord(before) : null,
    after: rowsToRecord(doc.notificationChannels),
  });

  res.json({ success: true, data: { channels: rowsToRecord(doc.notificationChannels) } });
}));

/**
 * GET /admin/email-volume
 * Sent-mail counter (D19) — monthly history + current-month count, so admin
 * can watch volume against provider capacity from Master Control. Also
 * surfaces the live provider (`ses`/`resend`/`log-only`) and this month's
 * failure count: with no automatic SES->Resend fallback (emailAdapter.ts),
 * these two numbers ARE how anyone notices "SES stopped working" or "someone
 * flipped EMAIL_PROVIDER during an incident and forgot to flip it back."
 */
router.get('/email-volume', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  const [monthly, currentMonth, failedCurrentMonth, adapter] = await Promise.all([
    getMonthlyEmailVolume(),
    getCurrentMonthEmailCount(),
    getCurrentMonthEmailFailureCount(),
    getEmailAdapter(),
  ]);
  res.json({ success: true, data: { monthly, currentMonth, failedCurrentMonth, provider: adapter.mode } });
}));

const emailProviderSchema = z.object({
  // null explicitly clears the override (falls back to EMAIL_PROVIDER env var / auto-detect) —
  // distinct from omitting the field, which zod would treat as a validation error instead.
  provider: z.enum(['ses', 'resend']).nullable(),
}).strict();

/**
 * GET/PUT /admin/email-provider — the no-redeploy provider switch (see
 * emailAdapter.ts's getEmailAdapter() for the full precedence chain this
 * feeds into). `override` is the admin's stored choice; `live` is what's
 * actually resolved right now. The PUT below rejects a provider whose
 * credentials aren't configured on this deployment, so the two should
 * normally agree — GET still returns both because they CAN still drift
 * (e.g. someone removes AWS_SES_* from Render after the override was set),
 * and the UI surfaces that mismatch rather than silently trusting the
 * stored intent.
 */
router.get('/email-provider', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  const [doc, adapter] = await Promise.all([
    PlatformEmailConfig.findById('singleton').lean(),
    getEmailAdapter(),
  ]);
  res.json({ success: true, data: { override: doc?.provider ?? null, live: adapter.mode } });
}));

router.put('/email-provider', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = emailProviderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'provider must be "ses", "resend", or null', details: parsed.error.errors },
    });
  }

  // An override for a provider with no credentials configured on this deployment would silently
  // resolve to log-only (resolveAdapter()'s own fallback) — real emails stop sending, and nothing
  // in the UI would surface that unless someone happens to look at this exact page. There's no
  // legitimate reason to accept a write that can't work: the admin can't paste credentials from
  // here, so reject it up front instead of letting it degrade quietly.
  if (parsed.data.provider === 'ses' && !isSesConfigured()) {
    return res.status(400).json({
      success: false,
      error: { code: 'PROVIDER_NOT_CONFIGURED', message: 'AWS_SES_REGION/AWS_SES_ACCESS_KEY_ID/AWS_SES_SECRET_ACCESS_KEY are not set on this deployment — configure them on Render first' },
    });
  }
  if (parsed.data.provider === 'resend' && !isResendConfigured()) {
    return res.status(400).json({
      success: false,
      error: { code: 'PROVIDER_NOT_CONFIGURED', message: 'RESEND_API_KEY is not set on this deployment — configure it on Render first' },
    });
  }

  const existing = await PlatformEmailConfig.findById('singleton').lean();
  const before = existing?.provider ?? null;

  const update = parsed.data.provider === null
    ? { $unset: { provider: '' } }
    : { $set: { provider: parsed.data.provider } };
  const doc = await PlatformEmailConfig.findOneAndUpdate(
    { _id: 'singleton' },
    update,
    { upsert: true, new: true },
  );

  await audit({
    req,
    action: 'platform.email-provider-override-update',
    entity: 'PlatformEmailConfig',
    entityId: 'singleton',
    before: { provider: before },
    after: { provider: doc.provider ?? null },
  });

  const adapter = await getEmailAdapter();
  res.json({ success: true, data: { override: doc.provider ?? null, live: adapter.mode } });
}));

const onboardingToggleSchema = z.object({
  enabled: z.boolean(),
  // Optional internal note (why it was paused) — never shown to visitors, length-capped
  // to match the model. An empty string clears the stored note.
  note: z.string().trim().max(500).optional(),
}).strict();

/**
 * GET/PUT /admin/onboarding-enabled — the global-admin's master switch for the self-serve
 * institute-onboarding funnel (PlatformOnboardingConfig singleton). PUT flips it; the funnel's
 * gated routes (middleware/onboardingGate.ts) and the public `/public/onboarding-status` read it
 * live, no redeploy. Reads fail open (see platformOnboardingConfigService) so a DB blip never
 * wrongly blocks the funnel — this GET still 200s with the enabled default in that case.
 */
router.get('/onboarding-enabled', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  const cfg = await getPlatformOnboardingConfig();
  res.json({ success: true, data: cfg });
}));

router.put('/onboarding-enabled', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = onboardingToggleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'enabled must be a boolean; note must be at most 500 characters', details: parsed.error.errors },
    });
  }

  const existing = await PlatformOnboardingConfig.findById('singleton').lean();
  const before = { enabled: existing?.enabled ?? true, note: existing?.note };

  const note = parsed.data.note?.trim();
  const update: Record<string, unknown> = {
    $set: { enabled: parsed.data.enabled, updatedByEmail: req.user!.email, ...(note ? { note } : {}) },
    ...(note ? {} : { $unset: { note: '' } }),
  };
  const doc = await PlatformOnboardingConfig.findOneAndUpdate(
    { _id: 'singleton' },
    update,
    { upsert: true, new: true },
  );

  await audit({
    req,
    action: 'platform.onboarding-toggle',
    entity: 'PlatformOnboardingConfig',
    entityId: 'singleton',
    before,
    after: { enabled: doc.enabled, note: doc.note },
  });

  logger.info(`Institute onboarding ${doc.enabled ? 'ENABLED' : 'PAUSED'} by ${req.user!.email}`);
  res.json({
    success: true,
    data: {
      enabled: doc.enabled,
      note: doc.note,
      updatedByEmail: doc.updatedByEmail,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : undefined,
    },
  });
}));

const testEmailSchema = z.object({
  // Defaults to the caller's own address when omitted — the common case (verifying whichever
  // provider is currently live actually delivers to an inbox you can check).
  to: z.string().email().optional(),
}).strict();

/**
 * POST /admin/test-email — fires the real send path (sendNotification ->
 * channelPolicy -> emailAdapter -> whichever provider is live) end to end,
 * using the 'system.test' template that's existed since D17 specifically
 * for this but had no route wired to it until now. This is the standard way
 * to verify an email-provider change actually works: after flipping
 * EMAIL_PROVIDER/the DB override, send yourself one of these and check both
 * the response here AND your inbox — a 'sent' response only proves the
 * provider *accepted* the request, not that a human ever sees it (SES
 * sandbox mode, spam folder, a bounce that hasn't arrived via SNS yet, ...).
 */
router.post('/test-email', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = testEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'to must be a valid email address if provided', details: parsed.error.errors },
    });
  }

  const to = parsed.data.to ?? req.user!.email;
  const adapter = await getEmailAdapter();
  const result = await sendNotification({
    email: to,
    templateKey: 'admin.test-email',
    data: { provider: adapter.mode, triggeredBy: req.user!.email, sentAt: new Date().toISOString() },
    channels: ['email'],
  });

  const row = result.notifications[0];
  res.json({
    success: true,
    data: {
      to,
      provider: adapter.mode,
      status: row?.status ?? 'unknown',
      errors: result.errors,
    },
  });
}));

const testSmsOtpSchema = z.object({
  countryCode: z.string().trim().regex(/^\+\d{1,4}$/, 'Country code must look like "+91"'),
  number: z.string().trim().regex(/^\d{6,15}$/, 'Enter digits only (no spaces or country code)'),
}).strict();

/**
 * POST /admin/test-sms-otp — "is MSG91 up" health check. Sends a real SMS with a
 * throwaway code straight through getSmsOtpAdapter().sendOtp(), deliberately
 * bypassing mobileOtpService/MobileOtpVerification: this must not consume the
 * caller's own resend ladder (5 sends then a 6h lock), and nothing here needs to
 * be verified afterwards. `accepted` only means MSG91 took the request — check
 * the phone to confirm delivery. In log-only mode (MSG91 not configured) it
 * reports `mode: 'log-only'` and never touches the network.
 */
router.post('/test-sms-otp', authenticate, authorize('admin'), testSmsOtpRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  const parsed = testSmsOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message ?? 'Invalid request', details: parsed.error.errors },
    });
  }

  const phoneE164 = `${parsed.data.countryCode}${parsed.data.number}`;
  const adapter = getSmsOtpAdapter();
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');

  let accepted = false;
  let requestId: string | undefined;
  let error: string | undefined;
  try {
    const result = await adapter.sendOtp(phoneE164, code);
    accepted = true;
    requestId = result.id;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  await audit({
    req, // actor captured from req.user
    action: 'admin.test-sms-otp',
    entity: 'System',
    after: { phoneE164, mode: adapter.mode, accepted, requestId: requestId ?? null, error: error ?? null },
  });

  res.json({
    success: true,
    data: { phoneE164, mode: adapter.mode, accepted, requestId: requestId ?? null, error: error ?? null },
  });
}));

/**
 * GET /admin/users
 * Get all users with optional filtering and search
 */
router.get('/users', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  // Validate query parameters
  const queryResult = userSearchSchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid query parameters',
        details: queryResult.error.errors,
      },
    });
  }

  const filters = queryResult.data;

  try {
    const users = await getUsers(filters);

    res.json({
      success: true,
      data: {
        users,
        count: users.length,
        filters: filters,
      },
    });

  } catch (error) {
    logger.error('Failed to get users:', error);

    res.status(500).json({
      success: false,
      error: {
        code: 'USERS_FETCH_FAILED',
        message: 'Failed to retrieve users',
      },
    });
  }
}));

/**
 * PATCH /admin/users/:userId/role
 * Update user role — global admin (any user, any role) or, since M3, an
 * institute-admin editing a non-institute-admin role within their own
 * institute (updateUserRole enforces both the tenant pin and the
 * institute-admin-role exclusion server-side).
 */
router.patch('/users/:userId/role', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const { userId } = req.params;
  const adminId = req.user!.id;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_ID',
        message: 'Invalid user ID',
      },
    });
  }

  // Validate request body
  const validationResult = updateRoleSchema.safeParse(req.body);
  if (!validationResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid role data',
        details: validationResult.error.errors,
      },
    });
  }

  const { role } = validationResult.data;
  const callerInstituteId = req.user!.role === 'institute-admin' ? req.user!.instituteId : undefined;

  try {
    const { user, warning } = await updateUserRole(userId, role, adminId, callerInstituteId);

    logger.info(`User role updated: ${userId} to ${role} by admin ${adminId}`);

    res.json({
      success: true,
      data: {
        user,
        warning,
        message: `User role updated to ${role}`,
      },
    });

  } catch (error) {
    logger.error(`Failed to update user role for ${userId}:`, error);

    if (error instanceof Error && error.message.includes('not found')) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: error.message,
        },
      });
    }

    if (error instanceof RoleUpdateError) {
      return res.status(error.statusCode).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'ROLE_UPDATE_FAILED',
        message: 'Failed to update user role',
      },
    });
  }
}));

/**
 * PATCH /admin/users/:userId/coordinator-flag
 * MD14: grants/revokes the coordinator flag independently of the role
 * dropdown above — the only path that lets an institute-admin also hold
 * coordinator access (dual-role, switchable dashboard) without going through
 * `updateUserRole`'s 'coordinator' pseudo-role, which would demote them to
 * faculty. Global admin only; an institute-admin grants this to *themself*
 * through the separate self-service PATCH /institutes/me/coordinator-flag.
 */
router.patch('/users/:userId/coordinator-flag', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const { userId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid user ID' },
    });
  }

  const coordinatorFlagSchema = z.object({ isCoordinator: z.boolean() });
  const validationResult = coordinatorFlagSchema.safeParse(req.body);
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
    const user = await setCoordinatorFlag(userId, validationResult.data.isCoordinator, req.user!.id);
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

/**
 * POST /admin/institute-admin/transfer
 * M1/MD13: institute-side path to reassigning institute-admin — an atomic
 * transfer (promote target + demote actor), never a plain role set. Only the
 * currently-acting institute-admin can call this (authorize below), and it's
 * always scoped to their own institute — cross-institute transfer, transfer
 * to a student, and transfer-to-self are each rejected with a specific error.
 * The global admin's Master Control (the PATCH /users/:userId/role route
 * above) remains the only path that can *increase* the institute-admin count.
 */
router.post('/institute-admin/transfer', authenticate, authorize('institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const transferSchema = z.object({ targetUserId: z.string().min(1) });
  const validationResult = transferSchema.safeParse(req.body);
  if (!validationResult.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'A valid targetUserId is required', details: validationResult.error.errors },
    });
  }

  try {
    const { actor, target } = await transferInstituteAdmin(
      req.user!.id,
      req.user!.instituteId!,
      validationResult.data.targetUserId,
    );

    await audit({
      req,
      action: 'user.institute-admin-transfer',
      entity: 'User',
      entityId: target._id,
      before: { actorRole: 'institute-admin', targetRole: undefined },
      after: { newInstituteAdmin: target._id.toString(), demotedActor: actor._id.toString() },
    });

    res.json({ success: true, data: { actor, target } });
  } catch (error) {
    if (error instanceof InstituteAdminTransferError) {
      return res.status(error.statusCode).json({
        success: false,
        error: { code: error.code, message: error.message },
      });
    }
    throw error;
  }
}));

/**
 * DELETE /admin/users/:userId
 * Delete a user (with safety checks) — global admin, or since M3 an
 * institute-admin deleting within their own institute (deleteUser enforces
 * the tenant pin and blocks deleting an institute-admin outright).
 */
router.delete('/users/:userId', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const { userId } = req.params;
  const adminId = req.user!.id;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_ID',
        message: 'Invalid user ID',
      },
    });
  }

  // Prevent self-deletion
  if (userId === adminId) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'SELF_DELETE_FORBIDDEN',
        message: 'Cannot delete your own account',
      },
    });
  }

  const callerInstituteId = req.user!.role === 'institute-admin' ? req.user!.instituteId : undefined;

  try {
    await deleteUser(userId, adminId, callerInstituteId);

    logger.info(`User deleted: ${userId} by admin ${adminId}`);

    res.json({
      success: true,
      data: {
        message: 'User deleted successfully',
        deleted: true,
      },
    });

  } catch (error) {
    logger.error(`Failed to delete user ${userId}:`, error);

    if (error instanceof Error) {
      if (error.message.includes('not found')) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'USER_NOT_FOUND',
            message: error.message,
          },
        });
      }

      if (error.message.includes('Cannot delete')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'DELETE_FORBIDDEN',
            message: error.message,
          },
        });
      }
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'USER_DELETE_FAILED',
        message: 'Failed to delete user',
      },
    });
  }
}));

/**
 * POST /admin/users/add
 * G10 (GD9): manually add 1-5 users at once to an explicitly selected
 * institute, one shared role/track for the whole batch (the drawer's own
 * fields — institute, role, track-if-student — describe one submission, not
 * per-row overrides). Supersedes the pre-G10 single-user/email-domain-only
 * version (never wired to any UI — grepped zero frontend callers — so no
 * backward-compat shape is needed): that version could only provision a user
 * whose email domain an institute already claimed; this one takes the
 * institute as an explicit selection instead, per GD9.
 *
 * M3: institute-admin can also call this, for their own institute only —
 * the body's `instituteId` is ignored and overridden below, same "never
 * trust a non-admin caller's own claim" pattern as terms.ts's POST /.
 */
router.post('/users/add', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const addUsersSchema = z.object({
    instituteId: z.string().min(1),
    role: z.enum(['student', 'faculty', 'view-only']),
    isCoordinator: z.boolean().optional().default(false),
    trackId: z.string().optional(),
    emails: z.array(z.string().email('Invalid email format')).min(1, 'At least one email is required').max(5, 'Add at most 5 users at once'),
  }).refine((data) => data.role !== 'student' || !!data.trackId, {
    message: 'trackId is required when role is student',
    path: ['trackId'],
  });

  const validationResult = addUsersSchema.safeParse(req.body);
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

  const { role, isCoordinator, trackId, emails } = validationResult.data;
  const instituteId = req.user!.role === 'institute-admin' ? req.user!.instituteId! : validationResult.data.instituteId;
  const adminId = req.user!.id;

  const institute = await Institute.findById(instituteId);
  if (!institute || !(RESOLVABLE_STATUSES as readonly string[]).includes(institute.status)) {
    return res.status(404).json({
      success: false,
      error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' },
    });
  }

  // Resolved once, reused for every row in the batch — a track belongs to
  // exactly one term, so this also gives us the termId ensureEnrollment needs.
  let track: InstanceType<typeof TermTrack> | null = null;
  if (role === 'student' && trackId) {
    track = await TermTrack.findById(trackId);
    if (!track) {
      return res.status(404).json({
        success: false,
        error: { code: 'TRACK_NOT_FOUND', message: 'Track not found' },
      });
    }
    const owningTerm = await Term.findById(track.termId).select('instituteId').lean();
    if (!owningTerm || owningTerm.instituteId?.toString() !== instituteId) {
      return res.status(400).json({
        success: false,
        error: { code: 'TRACK_INSTITUTE_MISMATCH', message: 'Track does not belong to the selected institute' },
      });
    }
  }

  const results: Array<{ email: string; status: 'created' | 'updated' | 'failed'; message: string }> = [];

  for (const rawEmail of emails) {
    const email = rawEmail.trim().toLowerCase();
    try {
      if (!(await isEmailAllowed(email, instituteId))) {
        results.push({ email, status: 'failed', message: 'Email domain not allowed for the selected institute' });
        continue;
      }

      let user = await User.findOne({ email });
      let created = false;
      if (user) {
        if (user.role === 'admin') {
          results.push({ email, status: 'failed', message: 'Cannot change role of an existing admin via this flow' });
          continue;
        }
        user.role = role;
        user.isCoordinator = role === 'faculty' ? isCoordinator : false;
        if (!user.instituteId) user.instituteId = institute._id;
        await user.save();
      } else {
        // M1/MD6: only a genuinely new document consumes a seat.
        await assertSeatAvailable(institute._id);
        user = await User.create({
          googleId: `pending-${email}`,
          email,
          role,
          isCoordinator: role === 'faculty' ? isCoordinator : false,
          instituteId: institute._id,
        });
        created = true;
      }

      if (role === 'student' && track) {
        await ensureEnrollment(user._id, track.termId, track._id);
      }

      await audit({
        req,
        action: created ? 'admin.user-add-created' : 'admin.user-add-updated',
        entity: 'User',
        entityId: user._id,
        after: { email, role, instituteId, trackId: role === 'student' ? trackId : undefined },
      });

      results.push({ email, status: created ? 'created' : 'updated', message: created ? 'User created' : 'Existing user updated' });
    } catch (error: any) {
      logger.error(`Failed to add user ${email}:`, error);
      const message = error instanceof SeatLimitError
        ? error.message
        : error.code === 11000
          ? 'A user with this email already exists'
          : 'Failed to add user';
      results.push({ email, status: 'failed', message });
    }
  }

  const successCount = results.filter((r) => r.status !== 'failed').length;
  logger.info(`Admin ${adminId} bulk-added users: ${successCount}/${results.length} succeeded (institute ${instituteId}, role ${role})`);

  res.status(successCount > 0 ? 201 : 400).json({
    success: successCount > 0,
    data: { results, successCount, failedCount: results.length - successCount },
  });
}));

/**
 * GET /admin/stats
 * Get system-wide statistics
 */
router.get('/stats', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  try {
    const stats = await getSystemStats();

    res.json({
      success: true,
      data: {
        statistics: stats,
        generatedAt: new Date().toISOString(),
      },
    });

  } catch (error) {
    logger.error('Failed to get system stats:', error);

    res.status(500).json({
      success: false,
      error: {
        code: 'STATS_FETCH_FAILED',
        message: 'Failed to retrieve system statistics',
      },
    });
  }
}));

/**
 * GET /admin/cohorts
 * Cohorts functionality disabled - model removed
 */
router.get('/cohorts', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  res.status(410).json({
    success: false,
    error: {
      code: 'FEATURE_DISABLED',
      message: 'Cohorts functionality has been disabled',
    },
  });
}));

/**
 * POST /admin/cohorts
 * Cohorts functionality disabled - model removed
 */
router.post('/cohorts', authenticate, authorize('admin'), asyncHandler(async (_req: Request, res: Response) => {
  res.status(410).json({
    success: false,
    error: {
      code: 'FEATURE_DISABLED',
      message: 'Cohorts functionality has been disabled',
    },
  });
}));





/**
 * GET /admin/reports
 * Generate comprehensive reports
 */
router.get('/reports', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  // Validate query parameters
  const queryResult = reportDateRangeSchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid date range parameters',
        details: queryResult.error.errors,
      },
    });
  }

  const { startDate, endDate } = queryResult.data;
  const dateRange = startDate && endDate ? {
    startDate: new Date(startDate),
    endDate: new Date(endDate),
  } : undefined;

  try {
    const reports = await generateReports('users', dateRange || {});

    res.json({
      success: true,
      data: {
        reports,
        dateRange,
        generatedAt: new Date().toISOString(),
      },
    });

  } catch (error) {
    logger.error('Failed to generate reports:', error);

    res.status(500).json({
      success: false,
      error: {
        code: 'REPORTS_GENERATION_FAILED',
        message: 'Failed to generate reports',
      },
    });
  }
}));

/**
 * GET /admin/reports/csv
 * Export reports as CSV
 */
router.get('/reports/csv', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const { type } = req.query;

  if (!type || !['assessments', 'grading', 'activity'].includes(type as string)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_REPORT_TYPE',
        message: 'Report type must be one of: assessments, grading, activity',
      },
    });
  }

  try {
    const reports = await generateReports('users');
    let csvData = '';
    let filename = '';

    switch (type) {
      case 'assessments':
        filename = `assessment-report-${new Date().toISOString().split('T')[0]}.csv`;
        csvData = 'Assessment ID,Title,Course,Faculty,Total Submissions,Graded Submissions,Average Grade,Due Date,Created At\n';
        csvData += (reports.assessmentReport || []).map((row: any) =>
          `${row.assessmentId},"${row.title}","${row.course}","${row.faculty}",${row.totalSubmissions},${row.gradedSubmissions},${row.averageGrade},${row.dueDate.toISOString()},${row.createdAt.toISOString()}`
        ).join('\n');
        break;

      case 'grading':
        filename = `grading-latency-report-${new Date().toISOString().split('T')[0]}.csv`;
        csvData = 'Faculty ID,Faculty Name,Average Grading Time (hours),Total Graded,Pending Grades\n';
        csvData += (reports.gradingLatencyReport || []).map((row: any) =>
          `${row.facultyId},"${row.facultyName}",${row.averageGradingTime},${row.totalGraded},${row.pendingGrades}`
        ).join('\n');
        break;

      case 'activity':
        filename = `activity-report-${new Date().toISOString().split('T')[0]}.csv`;
        csvData = 'Date,New Users,Submissions,Grades,Assessments\n';
        csvData += (reports.activityReport || []).map((row: any) =>
          `${row.date.toISOString().split('T')[0]},${row.newUsers},${row.submissions},${row.grades},${row.assessments}`
        ).join('\n');
        break;
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csvData);

  } catch (error) {
    logger.error('Failed to export CSV report:', error);

    res.status(500).json({
      success: false,
      error: {
        code: 'CSV_EXPORT_FAILED',
        message: 'Failed to export CSV report',
      },
    });
  }
}));

export default router;