import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { logger } from '../utils/logger';
import { config } from '../config/environment';
import { verifySnsMessage, SnsMessage } from '../services/notifications/snsSignatureVerifier';
import { Notification } from '../models/Notification';

/**
 * Amazon SNS -> SES bounce/complaint delivery (see the AWS support-case
 * reply this endpoint makes true: "we're wiring an SNS topic to our
 * backend"). No `authenticate` — SNS sends no bearer token, so trust here
 * comes entirely from snsSignatureVerifier.ts's RSA check against the
 * message itself, same pattern as billing.ts's Razorpay HMAC webhook.
 *
 * Deliberately does NOT try to enforce anything SES doesn't already handle:
 * SES's own account-level suppression list already stops future sends to a
 * hard-bounced or complained address without any code here. This endpoint's
 * job is visibility (so a spike is noticeable, and a specific Notification
 * row reflects what actually happened to it) — see the sesEvents object.
 */
const router: Router = Router();

const SES_EVENT_TYPES = new Set(['Bounce', 'Complaint', 'Delivery', 'Send', 'Reject', 'Open', 'Click', 'Rendering Failure', 'DeliveryDelay', 'Subscription']);

/**
 * SES delivers these two DIFFERENT JSON shapes depending on how the SNS topic was wired up:
 *  - Identity Notification Attributes (SES -> Verified identities -> Notifications tab — what the
 *    setup guide has admins configure): top-level field is `notificationType`.
 *  - Configuration Set event destinations (a separate, newer mechanism, not what the guide sets
 *    up): top-level field is `eventType` instead, with a wider set of possible event names.
 * Reading both means either mechanism works without further code changes. Only `notificationType`
 * has actually been exercised against a real payload so far — see git history if `eventType` ever
 * needs adjusting once a real Configuration Set payload is seen.
 */
interface SesBounceOrComplaintPayload {
  notificationType?: string;
  eventType?: string;
  bounce?: { bounceType: 'Permanent' | 'Transient' | 'Undetermined'; bouncedRecipients?: Array<{ emailAddress: string }> };
  complaint?: { complainedRecipients?: Array<{ emailAddress: string }> };
  mail?: { messageId?: string };
}

async function handleSesEvent(payload: SesBounceOrComplaintPayload): Promise<void> {
  const type = payload.notificationType ?? payload.eventType;

  if (!type || !SES_EVENT_TYPES.has(type)) {
    logger.info(`SES event: unrecognized type "${type}" — logged only`);
    return;
  }

  const messageId = payload.mail?.messageId;

  if (type === 'Bounce') {
    const bounceType = payload.bounce?.bounceType ?? 'Undetermined';
    const recipients = (payload.bounce?.bouncedRecipients ?? []).map(r => r.emailAddress).join(', ');
    logger.warn(`SES bounce (${bounceType}): ${recipients || 'unknown recipient'}${messageId ? ` messageId=${messageId}` : ''}`);

    // Only a hard (Permanent) bounce marks the row — a Transient bounce (full mailbox, greylisting,
    // temporary DNS failure, ...) is not evidence the send itself was bad, and SES will have already
    // retried it on its own before ever notifying us. Enforcement (not re-sending to this address
    // again) is SES's own account-level suppression list, not something this handler needs to do.
    if (bounceType === 'Permanent' && messageId) {
      await Notification.updateOne({ providerId: messageId, channel: 'email' }, { $set: { status: 'bounced' } });
    }
    return;
  }

  if (type === 'Complaint') {
    const recipients = (payload.complaint?.complainedRecipients ?? []).map(r => r.emailAddress).join(', ');
    logger.warn(`SES complaint: ${recipients || 'unknown recipient'}${messageId ? ` messageId=${messageId}` : ''}`);
    if (messageId) {
      await Notification.updateOne({ providerId: messageId, channel: 'email' }, { $set: { status: 'complained' } });
    }
    return;
  }

  // Delivery/Send/Reject/Open/Click/etc: informational only, no record mutation.
  logger.info(`SES event: ${type}${messageId ? ` messageId=${messageId}` : ''}`);
}

router.post('/', asyncHandler(async (req: Request, res: Response) => {
  let message: SnsMessage;
  try {
    message = JSON.parse((req.body as string | Buffer).toString('utf8'));
  } catch {
    logger.warn('SES/SNS webhook: malformed JSON body — rejecting');
    return res.status(400).json({ success: false, error: { code: 'INVALID_BODY', message: 'Malformed JSON' } });
  }

  const verified = await verifySnsMessage(message);
  if (!verified) {
    logger.warn(`SES/SNS webhook: signature verification failed for MessageId=${message.MessageId ?? 'unknown'}`);
    return res.status(403).json({ success: false, error: { code: 'INVALID_SIGNATURE', message: 'SNS signature verification failed' } });
  }

  if (config.SES_EVENTS_SNS_TOPIC_ARN && message.TopicArn !== config.SES_EVENTS_SNS_TOPIC_ARN) {
    logger.warn(`SES/SNS webhook: unexpected TopicArn "${message.TopicArn}" — rejecting`);
    return res.status(403).json({ success: false, error: { code: 'UNEXPECTED_TOPIC', message: 'Unexpected SNS topic' } });
  }

  if (message.Type === 'SubscriptionConfirmation' || message.Type === 'UnsubscribeConfirmation') {
    logger.info(`SES/SNS webhook: ${message.Type} received — confirming via SubscribeURL`);
    if (message.SubscribeURL) {
      // AWS confirms a subscription by the endpoint fetching this URL — a plain GET, nothing to sign.
      await fetch(message.SubscribeURL).catch((error) => logger.error('SES/SNS webhook: failed to confirm subscription', error));
    }
    return res.status(200).json({ success: true });
  }

  if (message.Type === 'Notification') {
    try {
      const payload = JSON.parse(message.Message) as SesBounceOrComplaintPayload;
      await handleSesEvent(payload);
    } catch (error) {
      // Logged, not thrown: an unparseable inner Message must not make SNS retry forever.
      logger.error('SES/SNS webhook: failed to parse/handle Notification payload', error);
    }
    return res.status(200).json({ success: true });
  }

  logger.info(`SES/SNS webhook: unhandled Type "${message.Type}"`);
  res.status(200).json({ success: true });
}));

export default router;
