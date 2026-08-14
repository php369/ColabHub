import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { PaymentRecord } from '../models/PaymentRecord';
import { Institute } from '../models/Institute';
import { createCheckout, CheckoutError } from '../services/paymentGateway/checkoutService';
import { processRazorpayWebhook, WebhookVerificationError } from '../services/paymentGateway/webhookService';
import { logger } from '../utils/logger';

/**
 * M4 billing routes.
 *
 * `POST /checkout` is admin-only for now — this is the throwaway verification entry point
 * MONETIZATION_PLAN.md's M4 section calls for (checkout doesn't actually depend on M2's form; it
 * reads pre-filled state straight off the `Institute` document). M2 replaces this with the real
 * post-onboarding-form handoff; the underlying checkoutService is unaffected either way.
 *
 * `POST /webhook` is intentionally unauthenticated — Razorpay has no user JWT to send. It bypasses
 * `authenticate` (and therefore the `accessState` gate) entirely, same free pass `/auth/me`
 * already gets, and is exempted from the global rate limiter (see middleware/userRateLimit.ts) so
 * a legitimate Razorpay retry burst can't get 429'd.
 *
 * `GET /status` and `GET /invoices` are institute-admin-scoped (MD2: billing access must survive
 * `suspended-non-payment` — see middleware/auth.ts's exemption for this route prefix) plus
 * global-admin for support/debugging.
 */

const router = Router();

const checkoutSchema = z.object({
  instituteId: z.string().min(1),
  promoCode: z.string().trim().max(40).optional(),
});

router.post('/checkout', authenticate, authorize('admin'), asyncHandler(async (req: Request, res: Response) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: parsed.error.errors },
    });
  }
  try {
    const result = await createCheckout({ instituteId: parsed.data.instituteId, promoCode: parsed.data.promoCode });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(400).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

// No `authenticate` — Razorpay sends no user token. Body arrives as a raw Buffer (see app.ts's
// route-specific express.raw() registered ahead of the global express.json()).
router.post('/webhook', asyncHandler(async (req: Request, res: Response) => {
  const signature = req.headers['x-razorpay-signature'] as string | undefined;
  const eventId = req.headers['x-razorpay-event-id'] as string | undefined;
  const rawBody = req.body as Buffer;

  try {
    await processRazorpayWebhook(rawBody, signature, eventId);
    res.status(200).json({ success: true });
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      logger.warn(`Razorpay webhook rejected: ${error.message}`);
      return res.status(400).json({ success: false, error: { code: 'WEBHOOK_VERIFICATION_FAILED', message: error.message } });
    }
    // A real processing failure: return 5xx so Razorpay retries, rather than silently dropping
    // an event the dedupe ledger has already recorded as "received" — asyncHandler forwards to
    // errorHandler, which returns 500.
    throw error;
  }
}));

function resolveScopedInstituteId(req: Request): string | undefined {
  return req.user!.role === 'admin' ? (req.query.instituteId as string | undefined) : req.user!.instituteId;
}

router.get('/status', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveScopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const institute = await Institute.findById(instituteId).select(
    'plan seatLimit accessState billingStatus nextBillingDate gracePeriodEndsAt razorpaySubscriptionId billToUniversity legalName gstin billingAddress payerAddress'
  );
  if (!institute) {
    return res.status(404).json({ success: false, error: { code: 'INSTITUTE_NOT_FOUND', message: 'Institute not found' } });
  }
  res.json({ success: true, data: institute });
}));

router.get('/invoices', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const instituteId = resolveScopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const records = await PaymentRecord.find({ instituteId }).sort({ timestamp: -1 }).limit(100);
  res.json({ success: true, data: records });
}));

export default router;
