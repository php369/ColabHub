import { Notification } from '../../models/Notification';

/**
 * Sent-mail counter (D19) — surfaced in Master Control so admin can watch
 * monthly volume against provider capacity (sized for up to ~50k/mo per the
 * P9 capacity plan). Counts 'sent' and 'logged' rows (logged = would have
 * sent, counted the same way so the number stays meaningful before real
 * provider credentials are configured) — 'pending'/'failed' are excluded.
 *
 * getCurrentMonthEmailFailureCount() exists specifically because the SES
 * migration deliberately has no automatic runtime fallback to Resend (see
 * emailAdapter.ts's getEmailAdapter()) — with no auto-fallback, this failure
 * count (surfaced next to the live provider on the same admin panel) IS the
 * detection mechanism for "SES stopped working." sendNotification() never
 * throws and its logger.error() calls go to Render logs nobody watches live,
 * so this must be a number someone can see at a glance, not just a log line.
 */
// 'bounced'/'complained' are 'sent' rows a later async SES event updated in place (see
// routes/sesEvents.ts) — still counted as sent for volume purposes. The send happened and SES
// billed for it regardless of what happened after; excluding them would make past months'
// counts silently drift downward as bounce notifications trickle in over time.
const SENT_STATUSES = ['sent', 'logged', 'bounced', 'complained'];

export async function getMonthlyEmailVolume(monthsBack = 6): Promise<Array<{ month: string; count: number }>> {
  const since = new Date();
  since.setMonth(since.getMonth() - (monthsBack - 1));
  since.setDate(1);
  since.setHours(0, 0, 0, 0);

  const rows = await Notification.aggregate([
    { $match: { channel: 'email', status: { $in: SENT_STATUSES }, createdAt: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  return rows.map((r) => ({ month: r._id as string, count: r.count as number }));
}

export async function getCurrentMonthEmailCount(): Promise<number> {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);

  return Notification.countDocuments({
    channel: 'email', status: { $in: SENT_STATUSES }, createdAt: { $gte: start },
  });
}

export async function getCurrentMonthEmailFailureCount(): Promise<number> {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);

  return Notification.countDocuments({
    channel: 'email', status: 'failed', createdAt: { $gte: start },
  });
}
