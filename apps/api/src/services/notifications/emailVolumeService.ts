import { Notification } from '../../models/Notification';

/**
 * Sent-mail counter (D19) — surfaced in Master Control so admin can watch
 * monthly volume against the Resend quota (Pro tier: 50k/mo per the P9
 * capacity plan). Counts 'sent' and 'logged' rows (logged = would have sent,
 * counted the same way so the number stays meaningful before Resend
 * credentials are configured) — 'pending'/'failed' are excluded.
 */
export async function getMonthlyEmailVolume(monthsBack = 6): Promise<Array<{ month: string; count: number }>> {
  const since = new Date();
  since.setMonth(since.getMonth() - (monthsBack - 1));
  since.setDate(1);
  since.setHours(0, 0, 0, 0);

  const rows = await Notification.aggregate([
    { $match: { channel: 'email', status: { $in: ['sent', 'logged'] }, createdAt: { $gte: since } } },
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
    channel: 'email', status: { $in: ['sent', 'logged'] }, createdAt: { $gte: start },
  });
}
