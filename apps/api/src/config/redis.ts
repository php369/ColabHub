import Redis from 'ioredis';
import { logger } from '../utils/logger';

/**
 * Lazy, degrade-gracefully Redis access (D24). Render Key Value free tier,
 * SSE pub/sub fan-out only — never a source of truth (Mongo is). Every
 * caller must treat a null return as "Redis is unavailable right now" and
 * fall back to the in-process path; see notificationBus.ts for the pattern.
 *
 * Two separate clients: ioredis dedicates a connection to subscribe mode
 * (it can't run other commands once subscribed), so publish and subscribe
 * need their own client each.
 */

let publisher: Redis | null | undefined;
let subscriber: Redis | null | undefined;

function createClient(label: string): Redis | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  try {
    const client = new Redis(url, {
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => Math.min(times * 500, 5000),
      lazyConnect: true,
    });
    client.on('error', (err) => {
      logger.warn(`Redis ${label} error (degrading to in-process fallback): ${err.message}`);
    });
    client.connect().catch((err) => {
      logger.warn(`Redis ${label} initial connect failed (degrading to in-process fallback): ${err.message}`);
    });
    return client;
  } catch (error) {
    logger.warn(`Redis ${label} client construction failed:`, error);
    return null;
  }
}

export function getRedisPublisher(): Redis | null {
  if (publisher === undefined) publisher = createClient('publisher');
  return publisher;
}

export function getRedisSubscriber(): Redis | null {
  if (subscriber === undefined) subscriber = createClient('subscriber');
  return subscriber;
}

export function isRedisConfigured(): boolean {
  return !!process.env.REDIS_URL;
}

/** Test-only: forces both clients to be re-created on next access. */
export function resetRedisClientsForTests(): void {
  publisher?.disconnect();
  subscriber?.disconnect();
  publisher = undefined;
  subscriber = undefined;
}
