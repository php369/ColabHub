import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User, IUser } from '../models/User';
import { authenticate, authorize } from '../middleware/auth';
import {
  verifyGoogleIdToken,
  verifyDomainRestriction,
  generateAuthUrl,
  exchangeCodeForTokens
} from '../services/googleAuth';
import {
  generateTokenPair,
  verifyRefreshToken,
  extractTokenFromHeader,
  verifyAccessToken
} from '../services/jwtService';
import { checkUserAuthorization } from '../services/authService';
import { getEffectiveSystemConfig } from '../services/systemConfigService';
import { getInstituteByIdCached, getEffectiveAccessState, findPendingOnboardingForPoc } from '../services/instituteService';
import { isBillingDeskOpen, isExportGrantActive, hasAuthorizedContinuation } from '../services/paymentGateway/billingLifecycle';
import { asyncHandler } from '../middleware/errorHandler';
import { logger } from '../utils/logger';
import { serializeUserFields } from '../utils/serializeUser';

const router: Router = Router();

/**
 * Both OAuth routes reject a brand-new email at one of two gates — the domain/allowlist check
 * (verifyDomainRestriction) or the eligibility-roster check (checkUserAuthorization). When that
 * email is the exact point of contact of an onboarding request that's been submitted but not
 * yet paid/provisioned, neither "Not authorized" wording fits: their request is just still in
 * the pipeline. Returns a tailored 403 body for that person, or null to let the caller fall
 * through to its normal rejection. Never throws.
 */
async function onboardingInReviewError(email: string) {
  let pending: Awaited<ReturnType<typeof findPendingOnboardingForPoc>> = null;
  try {
    pending = await findPendingOnboardingForPoc(email);
  } catch (err) {
    logger.warn(`[onboarding-in-review] check errored for ${email}: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }

  if (!pending) {
    logger.info(`[onboarding-in-review] ${email} is not the POC of any submitted, unpaid onboarding — generic rejection stands`);
    return null;
  }

  const { instituteName, requestedTier, paymentLinkSent } = pending;
  let guidance: string;
  if (requestedTier === 'standard') {
    guidance = `Your onboarding for ${instituteName} isn't finished yet — open the link we emailed to ${email} to complete payment, then sign in here.`;
  } else if (paymentLinkSent) {
    guidance = `Your onboarding request for ${instituteName} has been approved and a payment link is on its way to ${email}. Once payment is complete, sign in here to finish setup.`;
  } else {
    guidance = `Your onboarding request for ${instituteName} is being reviewed. Once it's approved we'll email a payment link to ${email}; after payment, sign in here to finish setup.`;
  }

  logger.info(`[onboarding-in-review] ${email} → POC of pending "${instituteName}" (tier=${requestedTier}, paymentLinkSent=${paymentLinkSent}) — showing the in-review screen`);
  return {
    code: 'ONBOARDING_IN_REVIEW',
    message: 'Your onboarding request is in review',
    guidance,
    details: { email },
  };
}

/** Last-resort guidance so a rejection body is never sent without one (the login screen would
 *  otherwise fall back to its bare "not on the authorized list" line). */
const GENERIC_ACCESS_GUIDANCE =
  'This Google account is not on the access list for this portal. If your institution is onboarding, '
  + 'sign in with the exact point-of-contact email used on the enrollment form, or reach out at hello@colabhub.in.';

/**
 * Build the 403 error body for an OAuth sign-in that failed a gate. The exact point of contact
 * of a submitted-but-unpaid onboarding request gets the tailored "in review" screen; everyone
 * else gets `fallback`, guaranteed to carry a `guidance` string. Never throws.
 */
async function buildOAuthRejection(
  email: string,
  fallback: { code: string; message: string; guidance?: string; details?: Record<string, unknown> },
) {
  let inReview: Awaited<ReturnType<typeof onboardingInReviewError>> = null;
  try {
    inReview = await onboardingInReviewError(email);
  } catch (err) {
    logger.warn(`[onboarding-in-review] rejection builder swallowed an error for ${email}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (inReview) return inReview;
  return {
    code: fallback.code || 'AUTHORIZATION_FAILED',
    message: fallback.message || 'Oops... You are not authorized to access this portal',
    guidance: fallback.guidance || GENERIC_ACCESS_GUIDANCE,
    details: { email, ...(fallback.details ?? {}) },
  };
}

/** verifyDomainRestriction, but a thrown error (bad SystemConfig, DB blip) resolves to "not
 *  allowed" instead of bubbling to the route's 500 handler — the caller still runs the
 *  onboarding-in-review check and returns a guidance-bearing rejection. */
async function isSignInDomainAllowed(email: string, hostedDomain?: string): Promise<boolean> {
  try {
    return await verifyDomainRestriction(email, hostedDomain);
  } catch (err) {
    logger.error(`verifyDomainRestriction threw for ${email} — treating as not allowed: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

// Validation schemas
const googleAuthSchema = z.object({
  code: z.string().min(1, 'Authorization code is required'),
  state: z.string().optional(),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

/**
 * @swagger
 * /api/v1/auth/google/url:
 *   get:
 *     summary: Generate Google OAuth authorization URL
 *     description: Creates a Google OAuth 2.0 authorization URL for user authentication
 *     tags: [Authentication]
 *     parameters:
 *       - in: query
 *         name: state
 *         schema:
 *           type: string
 *         description: Optional state parameter for CSRF protection
 *     responses:
 *       200:
 *         description: Authorization URL generated successfully
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       type: object
 *                       properties:
 *                         authUrl:
 *                           type: string
 *                           format: uri
 *                           example: 'https://accounts.google.com/o/oauth2/v2/auth?...'
 *                         message:
 *                           type: string
 *                           example: 'Use this URL to authenticate with Google'
 *       500:
 *         description: Failed to generate authorization URL
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/google/url', (req: Request, res: Response) => {
  try {
    const state = req.query.state as string;
    const authUrl = generateAuthUrl(state);

    res.json({
      success: true,
      data: {
        authUrl,
        message: 'Use this URL to authenticate with Google',
      },
    });

  } catch (error) {
    logger.error('Failed to generate auth URL:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'AUTH_URL_GENERATION_FAILED',
        message: 'Failed to generate authentication URL',
      },
    });
  }
});

/**
 * @swagger
 * /api/v1/auth/google:
 *   post:
 *     summary: Exchange Google authorization code for JWT tokens
 *     description: Authenticates user with Google OAuth and returns JWT tokens. Allowed email domains/allowlist come from SystemConfig.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/GoogleAuthRequest'
 *     responses:
 *       200:
 *         description: Authentication successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthResponse'
 *       400:
 *         description: Invalid request data or email not verified
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Invalid or expired Google token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Domain restriction failed - email domain not in the configured allowlist
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Authentication failed
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post('/google', asyncHandler(async (req: Request, res: Response) => {
  // Validate request body
  const validationResult = googleAuthSchema.safeParse(req.body);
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

  const { code } = validationResult.data;

  try {
    // Determine the correct redirect URI based on the request origin
    // This is critical for supporting multiple domains (e.g. Vercel preview vs Production)
    const origin = req.headers.origin;
    let customRedirectUri: string | undefined;

    if (origin === 'https://projects-srmap.vercel.app') {
      customRedirectUri = `${origin}/auth/callback`;
    } else if (origin === 'https://srmap-urop-web.vercel.app') {
      customRedirectUri = `${origin}/auth/callback`;
    } else if (origin === 'https://projects.srmap.poojanhp.com') {
      customRedirectUri = `${origin}/auth/callback`;
    } else if (origin === 'https://colabhub.in' || origin === 'https://www.colabhub.in') {
      customRedirectUri = `${origin}/auth/callback`;
    }

    if (customRedirectUri) {
      logger.info(`Using custom redirect URI based on origin: ${customRedirectUri}`);
    }

    // Exchange code for tokens
    const tokens = await exchangeCodeForTokens(code, customRedirectUri);

    // Verify ID token and extract user info
    const googleUser = await verifyGoogleIdToken(tokens.idToken);
    logger.info(`OAuth callback (/google) processing sign-in for: ${googleUser.email}`);

    // Verify domain restriction (SystemConfig-driven: allowed domains + allowlist)
    if (!(await isSignInDomainAllowed(googleUser.email, googleUser.hostedDomain))) {
      const sysConfig = await getEffectiveSystemConfig();
      logger.warn(`Domain restriction failed for email: ${googleUser.email}`);
      return res.status(403).json({
        success: false,
        error: await buildOAuthRejection(googleUser.email, {
          code: 'DOMAIN_RESTRICTION_FAILED',
          message: 'Oops... You are not authorized to access this portal',
          guidance: 'Please ensure you are signing in with an authorized institutional email account. If you would like to onboard your campus or request portal access, please reach out to me directly at hello@colabhub.in.',
          details: { allowedDomains: sysConfig.allowedEmailDomains },
        }),
      });
    }

    // Check user authorization (eligibility/faculty roster/admin)
    const authResult = await checkUserAuthorization(googleUser.email);

    if (!authResult.isAuthorized) {
      logger.warn(`Authorization failed for email: ${googleUser.email}`);
      return res.status(403).json({
        success: false,
        error: await buildOAuthRejection(googleUser.email, {
          code: authResult.error?.code || 'AUTHORIZATION_FAILED',
          message: authResult.error?.message || 'User not authorized to access the portal',
          guidance: authResult.error?.guidance,
        }),
      });
    }

    // Find or create user in database
    // Use lowercase email for consistent lookups
    const userEmail = googleUser.email.toLowerCase();

    let user = await User.findOne({
      $or: [
        { googleId: googleUser.googleId },
        { email: userEmail }
      ]
    }) as IUser | null;

    if (!user) {
      // M1 finding, recorded so a later phase doesn't re-assume this: this
      // branch is unreachable for any non-admin role. checkUserAuthorization
      // only returns isAuthorized:true via config.ADMIN_EMAIL (no instituteId,
      // never seat-capped) or an existing User doc — and an existing doc
      // always matches the $or lookup above by email, landing in the `else`
      // (update) branch instead. There is no live "domain-match
      // auto-provisioning" path today despite MONETIZATION_PLAN.md's M1
      // section assuming one — roster-based provisioning (eligibility
      // upload / admin add-user, both seat-capped) is the only way a User
      // row is born. No seat-cap check belongs here as a result.
      // Create new user with determined role
      user = new User({
        googleId: googleUser.googleId,
        email: userEmail,
        // Global admin only: seed the display name from the Google profile so a
        // fresh-DB first login isn't dropped into the student/faculty onboarding
        // funnel (which collects nothing an admin needs). Non-admin roles get
        // their name through the onboarding PATCH — setting it here would skip it.
        name: authResult.role === 'admin' ? googleUser.name : undefined,
        role: authResult.role === 'coordinator' ? 'faculty' : authResult.role,
        isCoordinator: authResult.role === 'coordinator',
        department: authResult.user?.department,
        instituteId: authResult.instituteId,
      });

      try {
        await user.save();
        logger.info(`New user created: ${user.email} with role: ${authResult.role}`);
      } catch (error: any) {
        if (error.code === 11000) {
          // Handle race condition: user created by another request
          user = await User.findOne({ email: userEmail }) as IUser;
          if (!user) throw error;

          // Apply updates to the recovered user record
          user.role = authResult.role === 'coordinator' ? 'faculty' : authResult.role;
          user.googleId = googleUser.googleId;
          user.isCoordinator = authResult.role === 'coordinator';
          if (authResult.role === 'admin' && !user.name && googleUser.name) user.name = googleUser.name;
          if (authResult.user?.department) user.department = authResult.user.department;
          if (!user.instituteId && authResult.instituteId) user.instituteId = new mongoose.Types.ObjectId(authResult.instituteId);

          await user.save();
          logger.info(`User already exists (duplicate key), updated existing record: ${user.email}`);
        } else {
          throw error;
        }
      }
    } else {
      // Update existing user info and role
      user.role = authResult.role === 'coordinator' ? 'faculty' : authResult.role;
      user.googleId = googleUser.googleId; // Update Google ID if it was missing or 'pending-'
      user.isCoordinator = authResult.role === 'coordinator';

      // Global admin only: fill a missing display name from Google (see the create
      // branch above). `!user.name` guard so a seeded/customized name is never clobbered.
      if (authResult.role === 'admin' && !user.name && googleUser.name) {
        user.name = googleUser.name;
      }

      // Update department if available
      if (authResult.user?.department) {
        user.department = authResult.user.department;
      }

      // G0: pre-provisioned users (eligibility upload, admin add) may predate
      // institute resolution — backfill it on first login rather than leaving it unset.
      if (!user.instituteId && authResult.instituteId) {
        user.instituteId = new mongoose.Types.ObjectId(authResult.instituteId);
      }

      await user.save();
      logger.info(`Existing user updated: ${user.email} with role: ${authResult.role}`);
    }

    // Generate JWT tokens with actual role (including coordinator distinction)
    const jwtTokens = generateTokenPair({
      userId: user._id.toString(),
      email: user.email,
      name: user.name || '',
      role: authResult.role as any, // Use the actual role from authorization
    });

    // Log successful authentication
    logger.info(`User authenticated successfully: ${user.email} (${authResult.role})`);

    // M2: same reasoning as /auth/me — this is the login response the frontend actually
    // hydrates its user store from (checkAuth/refreshUserData poll /auth/me separately, but
    // the fresh-login path below does not), so the frozen-dashboard modal needs accessState
    // here too or a just-provisioned institute-admin's first login shows an unlocked dashboard
    // for up to 5 minutes (until the next poll) instead of "on every login" per the plan.
    let accessState: string | undefined;
    let billingDeskOpen: boolean | undefined;
    let exportGrantActive: boolean | undefined;
    let cancelAtCycleEnd: boolean | undefined;
    let nextBillingDate: string | undefined;
    let exportGrantExpiresAt: string | undefined;
    if (authResult.instituteId) {
      const loginInstitute = await getInstituteByIdCached(authResult.instituteId);
      accessState = getEffectiveAccessState(loginInstitute);
      billingDeskOpen = isBillingDeskOpen(loginInstitute);
      exportGrantActive = isExportGrantActive(loginInstitute);
      cancelAtCycleEnd = !!loginInstitute?.cancelAtCycleEnd && !hasAuthorizedContinuation(loginInstitute);
      nextBillingDate = loginInstitute?.nextBillingDate?.toISOString();
      exportGrantExpiresAt = loginInstitute?.exportGrantExpiresAt?.toISOString();
    }

    res.json({
      success: true,
      data: {
        token: jwtTokens.accessToken,
        refreshToken: jwtTokens.refreshToken,
        expiresIn: jwtTokens.expiresIn,
        user: {
          id: user._id.toString(),
          role: authResult.role, // Return the actual role including coordinator
          accessState,
          billingDeskOpen,
          exportGrantActive,
          cancelAtCycleEnd,
          nextBillingDate,
          exportGrantExpiresAt,
          ...serializeUserFields(user),
        },
      },
    });

  } catch (error) {
    logger.error('Google authentication failed:', error);

    // Handle specific error types
    if (error instanceof Error) {
      if (error.message.includes('OAuth configuration mismatch')) {
        return res.status(500).json({
          success: false,
          error: {
            code: 'OAUTH_CONFIG_MISMATCH',
            message: 'OAuth configuration error',
            details: error.message,
            guidance: 'Please contact the administrator to fix the OAuth configuration.',
          },
        });
      }

      if (error.message.includes('Authorization code is malformed') || error.message.includes('Authorization code is invalid')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_AUTH_CODE',
            message: 'Invalid authorization code',
            details: error.message,
            guidance: 'Please try logging in again with a fresh authorization.',
          },
        });
      }

      if (error.message.includes('Token verification failed')) {
        return res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_TOKEN',
            message: 'Invalid or expired Google token',
          },
        });
      }

      if (error.message.includes('Email not verified')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'EMAIL_NOT_VERIFIED',
            message: 'Google account email must be verified',
          },
        });
      }

      if (error.message.includes('OAuth client configuration error')) {
        return res.status(500).json({
          success: false,
          error: {
            code: 'OAUTH_CLIENT_ERROR',
            message: 'OAuth client configuration error',
            details: error.message,
            guidance: 'Please contact the administrator to fix the OAuth client settings.',
          },
        });
      }
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'AUTHENTICATION_FAILED',
        message: 'Authentication failed',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
    });
  }
}));

/**
 * @swagger
 * /api/v1/auth/me:
 *   get:
 *     summary: Get current authenticated user information
 *     description: Returns the current user's profile and permissions based on JWT token
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User information retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       type: object
 *                       properties:
 *                         user:
 *                           $ref: '#/components/schemas/User'
 *                         permissions:
 *                           type: array
 *                           items:
 *                             type: string
 *                           example: ['assessments:read', 'submissions:create', 'submissions:read:own']
 *       401:
 *         description: No token provided or token expired/invalid
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/me', asyncHandler(async (req: Request, res: Response) => {
  const token = extractTokenFromHeader(req.headers.authorization);

  if (!token) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'NO_TOKEN',
        message: 'Authorization token required',
      },
    });
  }

  try {
    // Verify access token
    const payload = verifyAccessToken(token);

    // Find user in database
    const user = await User.findById(payload.userId) as IUser | null;
    if (!user) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: 'User not found',
        },
      });
    }

    // Re-check authorization to get current role and eligibility info
    const authResult = await checkUserAuthorization(user.email);

    if (!authResult.isAuthorized) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCESS_REVOKED',
          message: 'User access has been revoked',
          guidance: authResult.error?.guidance,
        },
      });
    }

    // M2: the frozen-dashboard modal's only source of accessState — /auth/me does its own
    // manual token check and never goes through `authenticate`, so it stays reachable under
    // every accessState (M1's original finding) and is the one place the frontend can safely
    // learn "am I frozen" before the gate would otherwise 403 every other request.
    let accessState: string | undefined;
    let billingDeskOpen: boolean | undefined;
    let exportGrantActive: boolean | undefined;
    let cancelAtCycleEnd: boolean | undefined;
    let nextBillingDate: string | undefined;
    let exportGrantExpiresAt: string | undefined;
    if (authResult.instituteId) {
      const institute = await getInstituteByIdCached(authResult.instituteId);
      accessState = getEffectiveAccessState(institute);
      billingDeskOpen = isBillingDeskOpen(institute);
      exportGrantActive = isExportGrantActive(institute);
      cancelAtCycleEnd = !!institute?.cancelAtCycleEnd && !hasAuthorizedContinuation(institute);
      nextBillingDate = institute?.nextBillingDate?.toISOString();
      exportGrantExpiresAt = institute?.exportGrantExpiresAt?.toISOString();
    }

    res.json({
      success: true,
      data: {
        user: {
          id: user._id.toString(),
          role: authResult.role, // Use current role from authorization check
          accessState,
          billingDeskOpen,
          exportGrantActive,
          cancelAtCycleEnd,
          nextBillingDate,
          exportGrantExpiresAt,
          ...serializeUserFields(user),
        },
        permissions: getUserPermissions(authResult.role),
      },
    });

  } catch (error) {
    logger.error('Token verification failed:', error);

    if (error instanceof Error && error.message.includes('expired')) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'TOKEN_EXPIRED',
          message: 'Access token has expired',
        },
      });
    }

    res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_TOKEN',
        message: 'Invalid access token',
      },
    });
  }
}));

/**
 * @swagger
 * /api/v1/auth/refresh:
 *   post:
 *     summary: Refresh access token using refresh token
 *     description: Generates a new access token pair using a valid refresh token
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RefreshTokenRequest'
 *     responses:
 *       200:
 *         description: Tokens refreshed successfully
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       type: object
 *                       properties:
 *                         token:
 *                           type: string
 *                           description: New JWT access token
 *                         refreshToken:
 *                           type: string
 *                           description: New JWT refresh token
 *                         expiresIn:
 *                           type: number
 *                           description: Token expiration time in seconds
 *       400:
 *         description: Invalid request data
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Invalid or expired refresh token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post('/refresh', asyncHandler(async (req: Request, res: Response) => {
  // Validate request body
  const validationResult = refreshTokenSchema.safeParse(req.body);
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

  const { refreshToken } = validationResult.data;

  try {
    // Verify refresh token
    const payload = verifyRefreshToken(refreshToken);

    // Find user in database
    const user = await User.findById(payload.userId) as IUser | null;
    if (!user) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: 'User not found',
        },
      });
    }

    // Generate new token pair
    const newTokens = generateTokenPair({
      userId: user._id.toString(),
      email: user.email,
      name: user.name || '',
      role: user.role,
    });

    logger.info(`Tokens refreshed for user: ${user.email}`);

    res.json({
      success: true,
      data: {
        token: newTokens.accessToken,
        refreshToken: newTokens.refreshToken,
        expiresIn: newTokens.expiresIn,
      },
    });

  } catch (error) {
    logger.error('Token refresh failed:', error);

    if (error instanceof Error && error.message.includes('expired')) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'REFRESH_TOKEN_EXPIRED',
          message: 'Refresh token has expired',
        },
      });
    }

    res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid refresh token',
      },
    });
  }
}));



/**
 * POST /auth/logout
 * Logout user (client-side token removal)
 */
router.post('/logout', (_req: Request, res: Response) => {
  // In a stateless JWT system, logout is handled client-side
  // The client should remove the tokens from storage
  res.json({
    success: true,
    data: {
      message: 'Logged out successfully',
    },
  });
});

/**
 * Get user permissions based on role
 * @param role - User role
 * @returns Array of permissions
 */
function getUserPermissions(role: string): string[] {
  const permissions: { [key: string]: string[] } = {
    student: [
      'assessments:read',
      'submissions:create',
      'submissions:read:own',
      'grades:read:own',
    ],
    faculty: [
      'assessments:create',
      'assessments:read',
      'assessments:update:own',
      'assessments:delete:own',
      'submissions:read',
      'grades:create',
      'grades:update',
      'grades:read',
    ],
    coordinator: [
      'assessments:create',
      'assessments:read',
      'assessments:update',
      'assessments:delete',
      'submissions:read',
      'grades:create',
      'grades:update',
      'grades:read',
      'grades:publish',
      'projects:approve',
      'projects:reject',
      'windows:manage',
      'evaluations:publish',
    ],
    admin: [
      'users:read',
      'users:update',
      'users:delete',
      'assessments:read',
      'assessments:delete',
      'submissions:read',
      'grades:read',
      'reports:read',
      'system:manage',
      'eligibility:import',
      'faculty:manage',
    ],
  };

  return permissions[role] || [];
}

/**
 * @swagger
 * /api/v1/auth/callback:
 *   post:
 *     summary: Handle Google OAuth callback (alias for /google)
 *     description: Processes Google OAuth authorization code and returns JWT tokens
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - code
 *             properties:
 *               code:
 *                 type: string
 *                 description: Authorization code from Google OAuth
 *               state:
 *                 type: string
 *                 description: Optional state parameter
 *     responses:
 *       200:
 *         description: Authentication successful
 *       400:
 *         description: Invalid request data
 *       403:
 *         description: Domain restriction or authorization failed
 */

router.post('/callback', asyncHandler(async (req: Request, res: Response) => {
  // This is an alias for the /google endpoint to maintain compatibility
  // with frontend expectations. Reuse the same validation and logic.

  // Validate request body
  const validationResult = googleAuthSchema.safeParse(req.body);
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

  const { code } = validationResult.data;

  try {
    // Determine the correct redirect URI based on the request origin (Same logic as /google)
    const origin = req.headers.origin;
    let customRedirectUri: string | undefined;

    if (origin === 'https://projects-srmap.vercel.app') {
      customRedirectUri = `${origin}/auth/callback`;
    } else if (origin === 'https://srmap-urop-web.vercel.app') {
      customRedirectUri = `${origin}/auth/callback`;
    } else if (origin === 'https://projects.srmap.poojanhp.com') {
      customRedirectUri = `${origin}/auth/callback`;
    } else if (origin === 'https://colabhub.in' || origin === 'https://www.colabhub.in') {
      customRedirectUri = `${origin}/auth/callback`;
    }

    if (customRedirectUri) {
      logger.info(`Using custom redirect URI for callback based on origin: ${customRedirectUri}`);
    }

    // Exchange code for tokens
    const tokens = await exchangeCodeForTokens(code, customRedirectUri);

    // Verify ID token and extract user info
    const googleUser = await verifyGoogleIdToken(tokens.idToken);
    logger.info(`OAuth callback (/callback) processing sign-in for: ${googleUser.email}`);

    // Verify domain restriction (SystemConfig-driven: allowed domains + allowlist)
    if (!(await isSignInDomainAllowed(googleUser.email, googleUser.hostedDomain))) {
      const sysConfig = await getEffectiveSystemConfig();
      logger.warn(`Domain restriction failed for email: ${googleUser.email}`);
      return res.status(403).json({
        success: false,
        error: await buildOAuthRejection(googleUser.email, {
          code: 'DOMAIN_RESTRICTION_FAILED',
          message: `Only ${sysConfig.instituteName} students and faculty are allowed to access the portal`,
          guidance: `Please use your official institutional email address (${sysConfig.allowedEmailDomains.map(d => '@' + d).join(', ')}) to sign in`,
          details: { allowedDomains: sysConfig.allowedEmailDomains },
        }),
      });
    }

    // Check user authorization (eligibility/faculty roster/admin)
    const authResult = await checkUserAuthorization(googleUser.email);

    if (!authResult.isAuthorized) {
      logger.warn(`Authorization failed for email: ${googleUser.email}`);
      return res.status(403).json({
        success: false,
        error: await buildOAuthRejection(googleUser.email, {
          code: authResult.error?.code || 'AUTHORIZATION_FAILED',
          message: authResult.error?.message || 'User not authorized to access the portal',
          guidance: authResult.error?.guidance,
        }),
      });
    }

    // Find or create user in database
    // Use lowercase email for consistent lookups
    const userEmail = googleUser.email.toLowerCase();

    let user = await User.findOne({
      $or: [
        { googleId: googleUser.googleId },
        { email: userEmail }
      ]
    }) as IUser | null;

    if (!user) {
      // M1 finding: see the identical comment in the /google handler above —
      // this branch is unreachable for any non-admin (seat-capped) role.
      // Create new user
      user = new User({
        googleId: googleUser.googleId,
        name: googleUser.name,
        email: userEmail,
        role: authResult.role === 'coordinator' ? 'faculty' : authResult.role,
        isCoordinator: authResult.role === 'coordinator',
        department: authResult.user?.department,
        instituteId: authResult.instituteId,
        lastSeen: new Date(),
      });

      try {
        await user.save();
        logger.info(`New user created: ${user.email} with role: ${authResult.role}`);
      } catch (error: any) {
        if (error.code === 11000) {
          // Handle race condition: user created by another request
          user = await User.findOne({ email: userEmail }) as IUser;
          if (!user) throw error;

          // Apply updates to the recovered user record
          user.name = googleUser.name;
          user.role = authResult.role === 'coordinator' ? 'faculty' : authResult.role;
          user.googleId = googleUser.googleId;
          user.isCoordinator = authResult.role === 'coordinator';
          if (authResult.user?.department) user.department = authResult.user.department;
          if (!user.instituteId && authResult.instituteId) user.instituteId = new mongoose.Types.ObjectId(authResult.instituteId);
          user.lastSeen = new Date();

          await user.save();
          logger.info(`User already exists (duplicate key), updated existing record: ${user.email}`);
        } else {
          throw error;
        }
      }
    } else {
      // Update existing user info and role
      user.name = googleUser.name;
      user.role = authResult.role === 'coordinator' ? 'faculty' : authResult.role;
      user.googleId = googleUser.googleId; // Update Google ID if it was missing or 'pending-'
      user.isCoordinator = authResult.role === 'coordinator';

      // Update department if available
      if (authResult.user?.department) {
        user.department = authResult.user.department;
      }

      // G0: backfill instituteId for pre-provisioned users on first login.
      if (!user.instituteId && authResult.instituteId) {
        user.instituteId = new mongoose.Types.ObjectId(authResult.instituteId);
      }

      user.lastSeen = new Date();
      await user.save();
      logger.info(`Existing user updated: ${user.email} with role: ${authResult.role}`);
    }

    // Generate JWT tokens
    const { accessToken, refreshToken } = generateTokenPair({
      userId: user._id.toString(),
      email: user.email,
      name: user.name || '',
      role: authResult.role, // Use the actual role including coordinator
    });

    // Log successful authentication
    logger.info(`User authenticated successfully: ${user.email} (${authResult.role})`);

    // Return user data and tokens
    res.json({
      success: true,
      data: {
        user: {
          id: user._id.toString(),
          role: authResult.role, // Return the actual role including coordinator
          ...serializeUserFields(user),
          permissions: getUserPermissions(authResult.role),
        },
        tokens: {
          accessToken,
          refreshToken,
        },
        message: 'Authentication successful',
      },
    });

  } catch (error) {
    logger.error('Google OAuth callback error:', error);

    if (error instanceof Error) {
      // Handle specific OAuth errors
      if (error.message.includes('invalid_grant')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_AUTHORIZATION_CODE',
            message: 'The authorization code is invalid or has expired',
            guidance: 'Please try signing in again',
          },
        });
      }

      if (error.message.includes('Token verification failed')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'TOKEN_VERIFICATION_FAILED',
            message: 'Failed to verify Google ID token',
            guidance: 'Please try signing in again',
          },
        });
      }
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'AUTHENTICATION_ERROR',
        message: 'An error occurred during authentication',
        guidance: 'Please try again later or contact support if the problem persists',
      },
    });
  }
}));

export default router;