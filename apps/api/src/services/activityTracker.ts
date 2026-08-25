import { User } from '../models/User';
import { logger } from '../utils/logger';

/**
 * Keeps `User.lastSeen` meaning what its name says.
 *
 * It used to be written only in the Google login handler, so with remember-me
 * sessions and refresh tokens a daily user could go weeks without touching it —
 * which made any "active users" figure derived from it badly undercount.
 *
 * Writing on every authenticated request would be the obvious fix and the wrong
 * one: a single dashboard load fires several API calls, so that is ~30 writes
 * per user per day to record one fact. Active-user figures are bucketed by day,
 * so refreshing at most once every few hours yields identical weekly/monthly
 * numbers for a fraction of the writes.
 *
 * Two gates:
 *   1. An in-process map skips the database entirely for users touched
 *      recently — the common case costs nothing at all.
 *   2. The update itself is conditional, so a second instance that hasn't seen
 *      this user cannot double-write.
 *
 * Deliberately `updateOne`, never `user.save()`: the User save hook calls
 * invalidateAuthContext, which would evict the auth cache, force a reload on
 * the next request, and trigger another write — a self-sustaining loop.
 * updateOne bypasses the hooks, which is exactly what a bookkeeping field wants.
 */

/** How stale lastSeen must be before it is worth another write. */
const REFRESH_AFTER_MS = 6 * 60 * 60 * 1000;

/** Bounded like authContextCache — cleared wholesale rather than evicted per key. */
const MAX_ENTRIES = 10_000;

const lastWriteByUser = new Map<string, number>();

/**
 * Records that a user was active, at most once per REFRESH_AFTER_MS.
 * Fire-and-forget: never awaited on the request path, and a failure here must
 * never fail the request it came from.
 */
export function touchLastSeen(userId: string): void {
  const now = Date.now();
  const lastWrite = lastWriteByUser.get(userId);
  if (lastWrite && now - lastWrite < REFRESH_AFTER_MS) return;

  if (lastWriteByUser.size >= MAX_ENTRIES) lastWriteByUser.clear();
  // Record the attempt before awaiting, so a burst of concurrent requests
  // issues one write rather than one each.
  lastWriteByUser.set(userId, now);

  const cutoff = new Date(now - REFRESH_AFTER_MS);
  User.updateOne(
    { _id: userId, $or: [{ lastSeen: { $lt: cutoff } }, { lastSeen: { $exists: false } }] },
    { $set: { lastSeen: new Date(now) } }
  ).catch(err => {
    logger.warn('Failed to update lastSeen', { userId, error: (err as Error).message });
  });
}

/** Test-only. */
export function clearActivityTracker(): void {
  lastWriteByUser.clear();
}
