import { Notification } from '../../models/Notification';
import { User } from '../../models/User';
import { getEffectiveSystemConfig } from '../systemConfigService';
import { getResolvableInstitutes } from '../instituteService';
import { logger } from '../../utils/logger';

/**
 * D23 TTL retention: read > readDays gets purged, everything > allDays gets
 * purged regardless of read state — admin-configurable per institute via
 * SystemConfig.notificationRetention (PUT /admin/system-config).
 *
 * G9: `Notification` carries no `instituteId` of its own — resolved via each
 * institute's own user ids instead of denormalizing a new field onto a
 * high-volume collection purely for a background sweep. Applied per
 * institute so institute A's shorter retention window can't reach into
 * institute B's notifications (or vice versa). A notification with no
 * `userId` (email-only, sent to a raw address rather than a user — no
 * institute to resolve) falls back to the generic default via
 * `getEffectiveSystemConfig()`'s own no-instituteId fallback chain.
 */
export async function purgeExpiredNotifications(): Promise<{ readPurged: number; agedPurged: number }> {
  const now = Date.now();
  let readPurged = 0;
  let agedPurged = 0;

  const institutes = await getResolvableInstitutes();
  const scopedUserIds: import('mongoose').Types.ObjectId[] = [];

  for (const institute of institutes) {
    const { readDays, allDays } = (await getEffectiveSystemConfig(institute._id)).notificationRetention;
    const readCutoff = new Date(now - readDays * 24 * 60 * 60 * 1000);
    const allCutoff = new Date(now - allDays * 24 * 60 * 60 * 1000);
    const userIds = await User.find({ instituteId: institute._id }).distinct('_id');
    scopedUserIds.push(...userIds);
    if (userIds.length === 0) continue;

    const [readResult, agedResult] = await Promise.all([
      Notification.deleteMany({ userId: { $in: userIds }, readAt: { $exists: true, $lte: readCutoff } }),
      Notification.deleteMany({ userId: { $in: userIds }, createdAt: { $lte: allCutoff } }),
    ]);
    readPurged += readResult.deletedCount ?? 0;
    agedPurged += agedResult.deletedCount ?? 0;
  }

  // Notifications with no userId, or a userId not in any resolvable
  // institute (a since-suspended institute's users) — generic fallback.
  // Deliberately `$nin` over every scoped user id (not the cheaper
  // `{userId: {$exists: false}}`) so suspended-institute/deleted-user rows
  // still get purged rather than accumulating forever — correctness over
  // the leaner query. Revisit if this list grows into the tens of thousands
  // (unrealistic at this plan's per-institute scale today).
  const { readDays, allDays } = (await getEffectiveSystemConfig()).notificationRetention;
  const readCutoff = new Date(now - readDays * 24 * 60 * 60 * 1000);
  const allCutoff = new Date(now - allDays * 24 * 60 * 60 * 1000);
  const [readResult, agedResult] = await Promise.all([
    Notification.deleteMany({ userId: { $nin: scopedUserIds }, readAt: { $exists: true, $lte: readCutoff } }),
    Notification.deleteMany({ userId: { $nin: scopedUserIds }, createdAt: { $lte: allCutoff } }),
  ]);
  readPurged += readResult.deletedCount ?? 0;
  agedPurged += agedResult.deletedCount ?? 0;

  if (readPurged > 0 || agedPurged > 0) {
    logger.info(`Notification retention purge: ${readPurged} read-expired, ${agedPurged} age-expired`);
  }
  return { readPurged, agedPurged };
}
