import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import { getRedisPublisher, getRedisSubscriber } from '../../config/redis';
import { logger } from '../../utils/logger';

/**
 * Realtime fan-out for the notification center (D23/D24). Publishes a
 * *nudge*, never the notification payload itself: Mongo stays the source of
 * truth, the SSE route just tells a connected client "go refetch your
 * unread count / recent list." This makes duplicate delivery harmless
 * (idempotent refetch) and means a missed message (Redis restart, a
 * dropped connection) self-heals on the next nudge or on reconnect's
 * unread-fetch — no ordering or exactly-once guarantee needed anywhere.
 *
 * Always publishes to the local EventEmitter first — that is the whole
 * mechanism in a single-process deployment, and it is the path every unit
 * test in this repo actually exercises (no Redis in this sandbox). When
 * REDIS_URL is set, the same event is also published to Redis tagged with
 * this process's instanceId; the Redis subscriber drops any message whose
 * instanceId matches its own, so a multi-instance deployment never double-
 * delivers to a client connected to the instance that originated the event.
 */

const INSTANCE_ID = randomUUID();
const CHANNEL_PREFIX = 'notif:';

const localBus = new EventEmitter();
localBus.setMaxListeners(0);

let redisSubscriptionStarted = false;

function ensureRedisSubscription(): void {
  if (redisSubscriptionStarted) return;
  const sub = getRedisSubscriber();
  if (!sub) return;
  redisSubscriptionStarted = true;

  sub.psubscribe(`${CHANNEL_PREFIX}*`).catch((err) => {
    logger.warn('Redis psubscribe failed (falling back to local-only fan-out):', err.message);
  });

  sub.on('pmessage', (_pattern: string, channel: string, message: string) => {
    try {
      const payload = JSON.parse(message) as { instanceId: string };
      if (payload.instanceId === INSTANCE_ID) return; // this instance already emitted locally
      const userId = channel.slice(CHANNEL_PREFIX.length);
      localBus.emit(userId);
    } catch (error) {
      logger.warn('Failed to parse notification bus message:', error);
    }
  });
}

/** Called by notificationService.sendNotification() after every in-app row it creates. */
export function publishNudge(userId: string): void {
  localBus.emit(userId);

  const pub = getRedisPublisher();
  if (pub) {
    ensureRedisSubscription();
    pub.publish(`${CHANNEL_PREFIX}${userId}`, JSON.stringify({ instanceId: INSTANCE_ID })).catch((err) => {
      logger.warn('Redis publish failed (local delivery already happened):', err.message);
    });
  }
}

/** SSE route subscribes per connection; returns an unsubscribe function. */
export function subscribeToUser(userId: string, listener: () => void): () => void {
  ensureRedisSubscription();
  localBus.on(userId, listener);
  return () => localBus.off(userId, listener);
}
