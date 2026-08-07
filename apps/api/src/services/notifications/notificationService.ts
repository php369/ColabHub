import mongoose from 'mongoose';
import { Notification, INotification } from '../../models/Notification';
import { User } from '../../models/User';
import { logger } from '../../utils/logger';
import { getEmailAdapter } from './emailAdapter';
import { renderTemplate, TemplateData } from './templates';
import { getEffectiveSystemConfig } from '../systemConfigService';
import { resolveInstituteByEmail } from '../instituteService';
import { publishNudge } from './notificationBus';

/**
 * G9: the channel matrix is per-institute (GD1) — this resolves the
 * *recipient's* institute, not any admin session (this runs from arbitrary
 * business-logic call sites with no request context at all). No production
 * call site sends email-only today (grepped `sendNotification({` across
 * `apps/api/src`, excluding tests — every one passes `userId`), but the
 * email-only path is resolved by domain match anyway (G0's
 * `resolveInstituteByEmail`, built for exactly this "no User doc yet" case)
 * so a future call site doesn't silently widen past the matrix. Falls back
 * to `getEffectiveSystemConfig()`'s own no-instituteId chain (sole
 * institute, then a generic default) only when neither resolves — swallows
 * errors rather than propagating, preserving `sendNotification`'s
 * documented never-throws contract against a malformed `userId`.
 */
async function resolveRecipientInstituteId(userId?: string | mongoose.Types.ObjectId, email?: string): Promise<string | undefined> {
  try {
    if (userId) {
      const user = await User.findById(userId).select('instituteId').lean();
      return user?.instituteId?.toString();
    }
    if (email) {
      const institute = await resolveInstituteByEmail(email);
      return institute?._id.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Notification service (D17). The only entry point features use to notify
 * users — creates in-app rows and dispatches email through the adapter
 * (Resend when configured, log-only otherwise). Never throws: a failed
 * notification must not fail the business mutation that triggered it.
 */

export interface SendNotificationParams {
  userId?: string | mongoose.Types.ObjectId;
  /** Required for the email channel when userId is absent */
  email?: string;
  templateKey: string;
  data?: TemplateData;
  /** Defaults to both channels */
  channels?: Array<'in-app' | 'email'>;
}

export interface SendNotificationResult {
  notifications: INotification[];
  errors: string[];
}

/**
 * D19 channel matrix: a caller-passed `channels` is a *constraint*, not an
 * override — SystemConfig.notificationChannels[templateKey], when present,
 * is intersected with whatever the caller requested. This is deliberate:
 * every P3-P7 call site already hardcodes its own `channels`, and if the
 * matrix were only consulted as a fallback default, admin edits to it would
 * silently do nothing for every event already migrated to an explicit list.
 * A template key absent from the matrix is unaffected (both channels, as
 * before) — the matrix only ever narrows, never widens, what a call site asked for.
 */
async function resolveChannels(
  templateKey: string,
  requested: Array<'in-app' | 'email'>,
  instituteId?: string
): Promise<Array<'in-app' | 'email'>> {
  const config = await getEffectiveSystemConfig(instituteId);
  const rule = config.notificationChannels[templateKey];
  if (!rule) return requested;
  return requested.filter((c) => (c === 'in-app' ? rule.inApp : rule.email));
}

/**
 * D19 digest batching: a template's email can be routed to the daily
 * digest job (notifications/digestService.ts's runDigestJob) instead of
 * dispatching immediately. Digest-mode rows are created with status
 * 'digest-pending', never plain 'pending' — that distinction is load-
 * bearing: the immediate path below also passes through 'pending' between
 * `create()` and the adapter call, and if digest rows shared that status
 * the digest job's claim query could race an in-flight immediate send for
 * the same row (double-send). Keeping the two statuses disjoint makes that
 * impossible by construction rather than by timing.
 */
async function getEmailMode(templateKey: string, instituteId?: string): Promise<'immediate' | 'digest'> {
  const config = await getEffectiveSystemConfig(instituteId);
  return config.notificationChannels[templateKey]?.emailMode ?? 'immediate';
}

export async function sendNotification(params: SendNotificationParams): Promise<SendNotificationResult> {
  const requestedChannels = params.channels ?? ['in-app', 'email'];
  const recipientInstituteId = await resolveRecipientInstituteId(params.userId, params.email);
  const channels = await resolveChannels(params.templateKey, requestedChannels, recipientInstituteId);
  const result: SendNotificationResult = { notifications: [], errors: [] };

  let rendered;
  try {
    rendered = renderTemplate(params.templateKey, params.data ?? {});
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`Notification render failed (${params.templateKey}): ${message}`);
    result.errors.push(message);
    return result;
  }

  if (channels.includes('in-app')) {
    try {
      if (!params.userId) {
        throw new Error('in-app notification requires userId');
      }
      const doc = await Notification.create({
        userId: params.userId,
        channel: 'in-app',
        templateKey: params.templateKey,
        subject: rendered.subject,
        body: rendered.text,
        data: params.data,
        status: 'sent',
        sentAt: new Date(),
      });
      result.notifications.push(doc);
      publishNudge(doc.userId!.toString());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`In-app notification failed (${params.templateKey}): ${message}`);
      result.errors.push(message);
    }
  }

  if (channels.includes('email')) {
    let doc: INotification | null = null;
    try {
      const to = params.email ?? await resolveUserEmail(params.userId);
      if (!to) {
        throw new Error('email notification requires email or a userId with an email');
      }

      const emailMode = await getEmailMode(params.templateKey, recipientInstituteId);

      doc = await Notification.create({
        userId: params.userId,
        email: to,
        channel: 'email',
        templateKey: params.templateKey,
        subject: rendered.subject,
        body: rendered.text,
        data: params.data,
        status: emailMode === 'digest' ? 'digest-pending' : 'pending',
      });

      if (emailMode === 'digest') {
        // runDigestJob batches and dispatches it later; never touched here.
        result.notifications.push(doc);
      } else {
        const adapter = getEmailAdapter();
        const sendResult = await adapter.send({
          to,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });

        doc.status = sendResult.loggedOnly ? 'logged' : 'sent';
        doc.sentAt = new Date();
        await doc.save();
        result.notifications.push(doc);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Email notification failed (${params.templateKey}): ${message}`);
      result.errors.push(message);
      if (doc) {
        doc.status = 'failed';
        doc.error = message.slice(0, 2000);
        await doc.save().catch(() => undefined);
      }
    }
  }

  return result;
}

async function resolveUserEmail(userId?: string | mongoose.Types.ObjectId): Promise<string | null> {
  if (!userId) return null;
  const { User } = await import('../../models/User');
  const user = await User.findById(userId).select('email');
  return user?.email ?? null;
}
