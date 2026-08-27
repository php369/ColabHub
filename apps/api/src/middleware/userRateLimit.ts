import rateLimit from 'express-rate-limit';
import { Request } from 'express';
import { logger } from '../utils/logger';

/**
 * Rate limiter that uses user ID instead of IP address
 * This prevents abuse per user account
 */
export const userRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute (shorter window for better UX)
  max: 200, // 200 requests per minute (allows ~3 requests/second)
  
  // Use user ID as key, fallback to IP
  keyGenerator: (req: Request) => {
    // If user is authenticated, use their ID
    if (req.user?.id) {
      return `user:${req.user.id}`;
    }
    // Otherwise use IP address
    return `ip:${req.ip}`;
  },
  
  // Custom handler for rate limit exceeded
  handler: (req, res) => {
    const userId = req.user?.id || 'anonymous';
    const requestId = req.id || 'unknown';
    
    logger.warn('Rate limit exceeded', {
      userId,
      requestId,
      ip: req.ip,
      path: req.path,
      method: req.method,
    });
    
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please try again later.',
        retryAfter: Math.ceil(req.rateLimit?.resetTime ? (req.rateLimit.resetTime.getTime() - Date.now()) / 1000 : 900),
      },
    });
  },
  
  // Skip rate limiting for certain conditions
  skip: (req) => {
    // Skip for health checks
    if (req.path.startsWith('/health')) {
      return true;
    }

    // Skip for the Razorpay webhook (M4) — a legitimate retry burst from Razorpay's own IPs
    // would otherwise share one anonymous-IP bucket and start getting 429'd; the route is
    // already protected by HMAC signature verification, not this limiter.
    if (req.path === '/api/v1/billing/webhook') {
      return true;
    }

    // Deliberately NOT skipped for /api/v1/ses-events, unlike the Razorpay webhook above:
    // snsSignatureVerifier.ts fetches the signing cert BEFORE checking the signature, so an
    // unauthenticated flood of POSTs each with a distinct (still trusted-host-matching)
    // SigningCertURL would trigger one outbound fetch per request if this limiter didn't apply.
    // The 200/min global cap bounds that amplification; legitimate SNS bounce/complaint volume
    // is far below it.

    // Skip for admins (optional - be careful with this)
    if (req.user?.role === 'admin' && process.env.SKIP_ADMIN_RATE_LIMIT === 'true') {
      return true;
    }
    
    return false;
  },
  
  // Add rate limit info to response headers
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Stricter rate limiter for sensitive operations
 * Use for login, password reset, etc.
 */
export const strictRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes (shorter window)
  max: 20, // 20 requests per 5 minutes (allows retries and multiple auth flows)
  
  keyGenerator: (req: Request) => {
    // For auth endpoints, use email or IP
    const email = req.body?.email || req.query?.email;
    if (email) {
      return `email:${email}`;
    }
    return `ip:${req.ip}`;
  },
  
  handler: (req, res) => {
    logger.warn('Strict rate limit exceeded', {
      ip: req.ip,
      path: req.path,
      email: req.body?.email,
    });
    
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many attempts. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },
  
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * SMS OTP send limiter (G13) — keyed per authenticated user (this route
 * always sits behind `authenticate`), not per phone: the number lives on the
 * user's own profile, so throttling the account throttles the number too,
 * and avoids a shared key across users who mistype the same number.
 *
 * Deliberately looser than mobileOtpService's own DB-backed resend ladder
 * (30s/1m/2m/5m, then a 6h lock — see utils/mobileOtpResendPolicy.ts): that
 * ladder fits its 5 allowed sends into ~8.5 minutes, so a `max: 5` here would
 * trip at essentially the same request and — being middleware — win, handing
 * back a differently-shaped error (`RATE_LIMIT_EXCEEDED`/`retryAfter`, not
 * `RESEND_LOCKED`/`retryAfterSeconds`) that the frontend's cooldown UI can't
 * read. This stays a crude anti-hammer backstop; the DB policy is meant to
 * always be the constraint that actually speaks.
 */
export const otpSendRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // backstop only — mobileOtpService's own resend ladder is the real limit

  keyGenerator: (req: Request) => (req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`),

  handler: (req, res) => {
    logger.warn('OTP send rate limit exceeded', { userId: req.user?.id, ip: req.ip });

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many verification code requests. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Admin-only "is MSG91 up" health check (POST /admin/test-sms-otp). Each call
 * sends a real SMS to an admin-supplied number, billed to our MSG91 account, and
 * bypasses mobileOtpService's per-user resend ladder entirely — so it needs its
 * own limit rather than sharing otpSendRateLimiter, whose budget belongs to real
 * users verifying their own numbers.
 */
export const testSmsOtpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,

  keyGenerator: (req: Request) => (req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`),

  handler: (req, res) => {
    logger.warn('Test SMS OTP rate limit exceeded', { userId: req.user?.id, ip: req.ip });
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many test messages. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * SMS OTP send limiter for the public institute-enrollment form's point
 * of contact — no session exists on this unauthenticated route, so keyed by
 * the enrollment token + IP instead of a user id (mirrors otpSendRateLimiter's
 * shape for the authenticated flow).
 */
export const pocOtpSendRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,

  keyGenerator: (req: Request) => `token:${req.params.token}:ip:${req.ip}`,

  handler: (req, res) => {
    logger.warn('POC OTP send rate limit exceeded', { token: req.params.token, ip: req.ip });

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many verification code requests. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * DNS TXT verification re-check limiter (G14) — same unauthenticated,
 * token+IP-keyed shape as pocOtpSendRateLimiter: each call triggers a real
 * outbound DNS lookup per unverified domain, so it needs its own throttle
 * independent of the OTP one even though both sit on /onboarding/:token/*.
 * A slightly higher ceiling than the OTP limiter — a POC legitimately
 * re-checks a few times while propagating a freshly-published TXT record.
 */
export const dnsVerifyRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,

  keyGenerator: (req: Request) => `token:${req.params.token}:ip:${req.ip}`,

  handler: (req, res) => {
    logger.warn('DNS verify rate limit exceeded', { token: req.params.token, ip: req.ip });

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many verification attempts. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * M2: authenticated DNS re-check limiter for the frozen-dashboard modal (/institutes/me/verify-dns)
 * — user-id-keyed, unlike dnsVerifyRateLimiter's token+IP shape, since this route has no
 * enrollment token in its params.
 */
export const meDnsVerifyRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,

  keyGenerator: (req: Request) => (req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`),

  handler: (req, res) => {
    logger.warn('Authenticated DNS verify rate limit exceeded', { userId: req.user?.id, ip: req.ip });

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many verification attempts. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * M2: self-serve enrollment-start limiter — the new public, no-token, no-admin entry point that
 * mints an Institute row per call. IP-keyed (there's no token yet, that's what this route hands
 * out) and tighter than the token-scoped limiters above since each call is a real row/DB write,
 * not just a lookup.
 */
export const enrollmentStartRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,

  keyGenerator: (req: Request) => `ip:${req.ip}`,

  handler: (req, res) => {
    logger.warn('Enrollment start rate limit exceeded', { ip: req.ip });

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many enrollment attempts. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Checkout price preview — read-only (pricingService math against the billing address already on
 * file, no Razorpay call, no PaymentRecord) — so it can afford a much higher ceiling than the real
 * checkout limiter below, letting the checkout page re-quote as the visitor edits a promo code.
 */
export const checkoutPreviewRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,

  keyGenerator: (req: Request) => `token:${req.params.token}:ip:${req.ip}`,

  handler: (req, res) => {
    logger.warn('Checkout preview rate limit exceeded', { token: req.params.token, ip: req.ip });

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many price checks. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * M2: token-scoped checkout limiter — mirrors pocOtpSendRateLimiter's token+IP shape. Each call
 * creates a real Razorpay subscription, so it needs its own (tighter) ceiling independent of the
 * OTP/DNS limiters on the same /onboarding/:token/* surface.
 */
export const onboardingCheckoutRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,

  keyGenerator: (req: Request) => `token:${req.params.token}:ip:${req.ip}`,

  handler: (req, res) => {
    logger.warn('Onboarding checkout rate limit exceeded', { token: req.params.token, ip: req.ip });

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many checkout attempts. Please try again in 15 minutes.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/** Poll after Razorpay's success handler — Razorpay fetch + possible provision. */
export const checkoutConfirmRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 80,

  keyGenerator: (req: Request) => `token:${req.params.token}:ip:${req.ip}`,

  handler: (req, res) => {
    logger.warn('Checkout confirm rate limit exceeded', { token: req.params.token, ip: req.ip });

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Still confirming this payment. Refresh the page in a minute.',
        retryAfter: 900,
      },
    });
  },

  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * API-specific rate limiter for expensive operations
 * Use for file uploads, bulk operations, etc.
 */
export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 50, // 50 requests per minute (for expensive operations)
  
  keyGenerator: (req: Request) => {
    return req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`;
  },
  
  handler: (req, res) => {
    logger.warn('API rate limit exceeded', {
      userId: req.user?.id,
      ip: req.ip,
      path: req.path,
    });
    
    res.status(429).json({
      success: false,
      error: {
        code: 'API_RATE_LIMIT_EXCEEDED',
        message: 'Too many API requests. Please slow down.',
        retryAfter: 60,
      },
    });
  },
  
  standardHeaders: true,
  legacyHeaders: false,
});
