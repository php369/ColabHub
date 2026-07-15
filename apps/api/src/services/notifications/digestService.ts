import mongoose from 'mongoose';
import { Notification } from '../../models/Notification';
import { User } from '../../models/User';
import { renderTemplate } from './templates';
import { getEmailAdapter } from './emailAdapter';
import { logger } from '../../utils/logger';

/**
 * Daily digest batching (D19). Picks up every email-channel Notification
 * row sendNotification() left at 'digest-pending' (a status disjoint from
 * the immediate path's transient 'pending', specifically so this job can
 * never race an in-flight immediate send for the same row) and sends at
 * most one email per user containing all of them.
 *
 * Claiming is atomic: a single updateMany flips 'digest-pending' rows to
 * 'digest-claimed' tagged with this run's token *before* any sending
 * happens, and only rows this call actually flipped (matched by token) are
 * processed. Two overlapping runs — a slow cron tick plus a retry, or two
 * API instances both running initializeJobs() — can each match the update
 * filter, but MongoDB applies each document's update exactly once, so a
 * given row is claimed by only one of them; the loser's claim step matches
 * zero of that row and simply has less to send. No row is ever sent twice
 * and none is dropped.
 */
export async function runDigestJob(): Promise<{ usersDigested: number; itemsSent: number; itemsFailed: number }> {
  const claimToken = new mongoose.Types.ObjectId().toString();

  const claim = await Notification.updateMany(
    { channel: 'email', status: 'digest-pending' },
    { $set: { status: 'digest-claimed', claimToken } }
  );
  if (!claim.modifiedCount) return { usersDigested: 0, itemsSent: 0, itemsFailed: 0 };

  const claimed = await Notification.find({ status: 'digest-claimed', claimToken }).sort({ createdAt: 1 });

  const byUser = new Map<string, typeof claimed>();
  for (const row of claimed) {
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
