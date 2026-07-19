import mongoose, { Schema } from 'mongoose';
import { logger } from '../utils/logger';

/**
 * Per-job-run distributed lock (9B.1 readiness sweep item 10, D24: MongoDB
 * `findOneAndUpdate` TTL lock — deliberately NOT Redis, whose free tier is
 * ephemeral; a lock lost on Redis restart could double-run jobs).
 *
 * node-cron fires per process, so the moment two instances coexist — Render's
 * zero-downtime deploy overlap today, a second API/worker instance after 9B.2
 * — every job would run twice. Each run must first win the lock; instances
 * that lose skip silently. The TTL lets a crashed holder's lock expire
 * instead of wedging the job forever.
 */

interface IJobLock {
  _id: string; // job name
  holder: string;
  expiresAt: Date;
}

const JobLockSchema = new Schema<IJobLock>({
  _id: { type: String, required: true },
  holder: { type: String, required: true },
  expiresAt: { type: Date, required: true },
}, { collection: 'job_locks' });

const JobLock = mongoose.model<IJobLock>('JobLock', JobLockSchema);

/** Unique per process — instance id for lock ownership/diagnostics. */
const INSTANCE_ID = `${process.env.RENDER_INSTANCE_ID ?? 'local'}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

// Must exceed cross-instance cron-firing skew (seconds) but stay under the
// shortest job interval (5 min) — otherwise a still-live lock from the
// previous firing would wrongly skip the next one.
const DEFAULT_TTL_MS = 4 * 60 * 1000;

/**
 * Try to win the right to run `jobName` now. Returns true iff this process
 * holds the lock. Fails OPEN (returns true) when Mongo is unreachable —
 * a skipped purge is worse than a double-run of these idempotent jobs.
 */
export async function acquireJobLock(jobName: string, ttlMs: number = DEFAULT_TTL_MS): Promise<boolean> {
  const now = new Date();
  try {
    await JobLock.findOneAndUpdate(
      { _id: jobName, expiresAt: { $lte: now } },
      { $set: { holder: INSTANCE_ID, expiresAt: new Date(now.getTime() + ttlMs) } },
      { upsert: true }
    );
    return true;
  } catch (error: any) {
    if (error?.code === 11000) {
      // Another instance holds an unexpired lock (upsert hit the _id unique
      // index because our expiry filter excluded the live document).
      return false;
    }
    logger.warn(`Job lock check for "${jobName}" failed, running anyway:`, error);
    return true;
  }
}
