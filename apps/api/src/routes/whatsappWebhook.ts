import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { config } from '../config/environment';
import { logger } from '../utils/logger';

/**
 * Meta WhatsApp Cloud API webhook (G13). Not on the OTP send/verify critical
 * path — a code is sent, the user types it back into our own app, no reply
 * from WhatsApp is needed. This exists purely so a `failed`/`undelivered`
 * status isn't silently invisible: without it, a send Meta *accepted* but
 * never delivered looks identical to success in our logs.
 *
 * GET is Meta's one-time verification handshake at webhook-configuration
 * time. POST is the ongoing event stream (message status changes, and
 * inbound messages if the number is ever used for anything beyond OTP).
 */

const router: Router = Router();

router.get('/', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (!config.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
    logger.warn('WhatsApp webhook verify attempted but WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured');
    return res.sendStatus(403);
  }

  if (mode === 'subscribe' && token === config.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
    logger.info('📱 WhatsApp webhook verified by Meta');
    return res.status(200).send(challenge);
  }

  res.sendStatus(403);
});

function isSignatureValid(rawBody: Buffer, signatureHeader: string | undefined, secret: string): boolean {
  if (!signatureHeader?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signatureHeader.slice('sha256='.length);
  // Lengths must match before timingSafeEqual — mismatched-length buffers throw.
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

router.post('/', (req: Request, res: Response) => {
  // app.ts registers express.raw() for this path specifically, so req.body is a Buffer here.
  const rawBody = req.body as Buffer;

  if (config.WHATSAPP_APP_SECRET) {
    const valid = isSignatureValid(rawBody, req.get('X-Hub-Signature-256'), config.WHATSAPP_APP_SECRET);
    if (!valid) {
      logger.warn('WhatsApp webhook signature verification failed');
      return res.sendStatus(401);
    }
  } else {
    logger.warn('WhatsApp webhook received without WHATSAPP_APP_SECRET configured — signature not verified');
  }

  // Acknowledge immediately (Meta expects a fast 200); log for now — no
  // per-message delivery-state persistence exists yet, this is purely the
  // observability gap G13 set out to close.
  res.sendStatus(200);

  try {
    const payload = JSON.parse(rawBody.toString('utf8'));
    const statuses = payload?.entry?.flatMap((e: any) => e?.changes?.flatMap((c: any) => c?.value?.statuses ?? []) ?? []) ?? [];
    for (const status of statuses) {
      logger.info(`📱 WhatsApp status: id=${status.id} status=${status.status} recipient=${status.recipient_id}`);
    }
  } catch (error) {
    logger.error('Failed to parse WhatsApp webhook payload:', error);
  }
});

export default router;
