import { Notification } from '../../models/Notification';
import { User } from '../../models/User';
import { renderTemplate } from './templates';
import { getEmailAdapter } from './emailAdapter';
import { logger } from '../../utils/logger';

/**
 * Daily digest batching (D19). Picks up every email-channel Notification
 * row still 'pending' (sendNotification() deliberately leaves digest-mode
 * templates in that state instead of dispatching immediately) and sends at
 * most one email per user containing all of them.
 *
 * Idempotent by construction: a row only gets picked up while status is
 * 'pending', and this job is the only thing that ever changes a digest
 * row's status — so a crashed/rerun job just re-queries whatever is still
 * pending and never re-sends an already-dispatched item. No separate
 * "already processed" bookkeeping needed.
 */
export async function runDigestJob(): Promise<{ usersDigested: number; itemsSent: number; itemsFailed: number }> {
  const pending = await Notification.find({ channel: 'email', status: 'pending' }).sort({ createdAt: 1 });
  if (pending.length === 0) return { usersDigested: 0, itemsSent: 0, itemsFailed: 0 };

  const byUser = new Map<string, typeof pending>();
  for (const row of pending) {
    if (!row.userId) continue;
    const key = row.userId.toString();
    const list = byUser.get(key) ?? [];
    list.push(row);
    byUser.set(key, list);
  }

  let itemsSent = 0;
  let itemsFailed = 0;

  for (const [userId, rows] of byUser) {
    const user = await User.findById(userId).select('email');
    const rowIds = rows.map((r) => r._id);

    if (!user?.email) {
      await Notification.updateMany({ _id: { $in: rowIds } }, { $set: { status: 'failed', error: 'No email on file for digest delivery' } });
      itemsFailed += rows.length;
      continue;
    }

    const rendered = renderTemplate('digest.daily', {
      count: rows.length,
      items: rows.map((r) => `• ${r.subject ?? r.templateKey}: ${r.body}`).join('\n\n'),
    });

    try {
      const adapter = getEmailAdapter();
      const sendResult = await adapter.send({ to: user.email, subject: rendered.subject, html: rendered.html, text: rendered.text });
      await Notification.updateMany(
        { _id: { $in: rowIds } },
        { $set: { status: sendResult.loggedOnly ? 'logged' : 'sent', sentAt: new Date() } }
      );
      itemsSent += rows.length;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Digest send failed for user ${userId}:`, error);
      await Notification.updateMany({ _id: { $in: rowIds } }, { $set: { status: 'failed', error: message.slice(0, 2000) } });
      itemsFailed += rows.length;
    }
  }

  return { usersDigested: byUser.size, itemsSent, itemsFailed };
}
