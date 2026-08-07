import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { otpSendRateLimiter } from '../middleware/userRateLimit';
import { User } from '../models/User';
import { requestMobileOtp, verifyMobileOtp, MobileOtpError } from '../services/mobileOtpService';
import { isMobileVerificationRouteAvailable } from '../services/whatsappOtpAdapter';

/**
 * WhatsApp OTP mobile verification (GD2, G13). Authenticated-only — the code
 * ties to the caller's own account (mobileOtpService binds by userId, not
 * just the phone number), never a bare phone lookup.
 */

const router: Router = Router();

router.post('/send', authenticate, otpSendRateLimiter, asyncHandler(async (req: Request, res: Response) => {
  if (!isMobileVerificationRouteAvailable()) {
    return res.status(503).json({
      success: false,
      error: { code: 'MOBILE_VERIFICATION_UNAVAILABLE', message: 'Mobile verification is not available yet' },
    });
  }

  const user = await User.findById(req.user!.id);
  if (!user) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
  }

  try {
    const result = await requestMobileOtp(user, req);
    res.json({ success: true, data: { sent: true, loggedOnly: result.loggedOnly } });
  } catch (error) {
    if (error instanceof MobileOtpError) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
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
      return res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

export default router;
