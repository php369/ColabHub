import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { otpSendRateLimiter } from '../middleware/userRateLimit';
import { User } from '../models/User';
import { requestMobileOtp, verifyMobileOtp, MobileOtpError } from '../services/mobileOtpService';
import { isMobileVerificationRouteAvailable } from '../services/smsOtpAdapter';

/**
 * SMS OTP mobile verification (GD2, G13). Authenticated-only — the code
 * ties to the caller's own account (mobileOtpService binds by userId, not
 * just the phone number), never a bare phone lookup.
 */

const router: Router = Router();

function mobileOtpErrorPayload(error: MobileOtpError) {
  return {
    code: error.code,
    message: error.message,
    ...(error.retryAfterSeconds != null && { retryAfterSeconds: error.retryAfterSeconds }),
    ...(error.attemptsLeft != null && { attemptsLeft: error.attemptsLeft }),
  };
}

// Only the institute-less global admin sends a countryCode (it has no tenant
// config to read one from); ignored for every other role — see resolvePhoneE164.
const sendSchema = z.object({
  countryCode: z.string().trim().regex(/^\+\d{1,4}$/, 'Country code must look like "+91"').optional(),
}).strict();

router.post('/send', authenticate, otpSendRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  if (!isMobileVerificationRouteAvailable()) {
    return res.status(503).json({
      success: false,
      error: { code: 'MOBILE_VERIFICATION_UNAVAILABLE', message: 'Mobile verification is not available yet' },
    });
  }

  const parsed = sendSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message ?? 'Invalid request', details: parsed.error.errors },
    });
  }

  const user = await User.findById(req.user!.id);
  if (!user) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
  }

  try {
    const result = await requestMobileOtp(user, req, parsed.data.countryCode);
    res.json({
      success: true,
      data: {
        sent: true,
        loggedOnly: result.loggedOnly,
        sendCount: result.sendCount,
        attemptsLeft: result.attemptsLeft,
        resendAfterSeconds: result.resendAfterSeconds,
      },
    });
  } catch (error) {
    if (error instanceof MobileOtpError) {
      return res.status(error.statusCode).json({ success: false, error: mobileOtpErrorPayload(error) });
    }
    throw error;
  }
}));

const verifySchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
}).strict();

router.post('/verify', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Enter the 6-digit code', details: parsed.error.errors },
    });
  }

  const user = await User.findById(req.user!.id);
  if (!user) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
  }

  try {
    await verifyMobileOtp(user, parsed.data.code, req);
    res.json({ success: true, data: { verified: true } });
  } catch (error) {
    if (error instanceof MobileOtpError) {
      return res.status(error.statusCode).json({ success: false, error: mobileOtpErrorPayload(error) });
    }
    throw error;
  }
}));

export default router;
