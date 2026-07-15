import { Notification } from '../../models/Notification';
import { getEffectiveSystemConfig } from '../systemConfigService';
import { logger } from '../../utils/logger';

/**
 * D23 TTL retention: read > readDays gets purged, everything > allDays gets
 * purged regardless of read state — admin-configurable via
 * SystemConfig.notificationRetention (PUT /admin/system-config). Keeps the
 * collection well under 1 GB at any realistic scale (~400 B/doc).
 */
export async function purgeExpiredNotifications(): Promise<{ readPurged: number; agedPurged: number }> {
  const { readDays, allDays } = (await getEffectiveSystemConfig()).notificationRetention;
  const now = Date.now();
  const readCutoff = new Date(now - readDays * 24 * 60 * 60 * 1000);
  const allCutoff = new Date(now - allDays * 24 * 60 * 60 * 1000);

  const [readResult, agedResult] = await Promise.all([
    Notification.deleteMany({ readAt: { $exists: true, $lte: readCutoff } }),
    Notification.deleteMany({ createdAt: { $lte: allCutoff } }),
  ]);

  const readPurged = readResult.deletedCount ?? 0;
  const agedPurged = agedResult.deletedCount ?? 0;
  if (readPurged > 0 || agedPurged > 0) {
    logger.info(`Notification retention purge: ${readPurged} read-expired, ${agedPurged} age-expired`);
  }
  return { readPurged, agedPurged };
}
