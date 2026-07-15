import { Notification, INotification } from '../../models/Notification';

/**
 * The read side of the notification system (D23) — P0-P7 only ever wrote
 * Notification rows via sendNotification(); nothing ever listed them back
 * to the user until now. Scoped to channel:'in-app' throughout — the email
 * rows in the same collection are delivery-status records, not inbox items.
 */

export interface ListNotificationsResult {
  items: Array<Pick<INotification, 'userId' | 'templateKey' | 'subject' | 'body' | 'data' | 'readAt' | 'createdAt'> & { _id: unknown }>;
  total: number;
  unread: number;
  limit: number;
  skip: number;
}

export async function listNotifications(userId: string, opts: { limit?: number; skip?: number } = {}): Promise<ListNotificationsResult> {
  const limit = Math.min(Math.max(opts.limit ?? 15, 1), 100);
  const skip = Math.max(opts.skip ?? 0, 0);
  const query = { userId, channel: 'in-app' as const };

  const [items, total, unread] = await Promise.all([
    Notification.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(query),
    Notification.countDocuments({ ...query, readAt: { $exists: false } }),
  ]);

  return { items, total, unread, limit, skip };
}

export async function getUnreadCount(userId: string): Promise<number> {
  return Notification.countDocuments({ userId, channel: 'in-app', readAt: { $exists: false } });
}

/** Returns false if the notification doesn't exist or isn't the caller's own. */
export async function markRead(userId: string, notificationId: string): Promise<boolean> {
  const result = await Notification.updateOne(
    { _id: notificationId, userId, channel: 'in-app' },
    { $set: { readAt: new Date() } }
  );
  return result.matchedCount > 0;
}

export async function markAllRead(userId: string): Promise<number> {
  const result = await Notification.updateMany(
    { userId, channel: 'in-app', readAt: { $exists: false } },
    { $set: { readAt: new Date() } }
  );
  return result.modifiedCount;
}

export async function clearAll(userId: string): Promise<number> {
  const result = await Notification.deleteMany({ userId, channel: 'in-app' });
  return result.deletedCount ?? 0;
}
