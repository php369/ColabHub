import { Request, Response, NextFunction } from 'express';
import { isOnboardingEnabled } from '../services/platformOnboardingConfigService';

/**
 * Gate for the self-serve institute-onboarding funnel routes. Applied only to
 * the routes that *start or advance* a funnel (create a pending row, run the
 * OTP steps, submit the form, mint a subscription) — never to routes that
 * *settle money already taken* (`checkout/confirm`), unlock a post-payment
 * institute (`verify-dns`), or let the owner finish an in-flight deal (every
 * `admin/*` ops route). Gating those would make the toggle self-trapping.
 *
 * `isOnboardingEnabled()` fails open, so a DB blip never wrongly blocks the
 * funnel here.
 */
export async function requireOnboardingEnabled(_req: Request, res: Response, next: NextFunction): Promise<void> {
  if (await isOnboardingEnabled()) {
    next();
    return;
  }
  res.status(403).json({
    success: false,
    error: {
      code: 'ONBOARDING_DISABLED',
      message: 'New institute onboarding is paused right now. Please check back later or contact support.',
    },
  });
}
