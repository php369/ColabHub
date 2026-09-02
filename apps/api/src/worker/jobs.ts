import { WindowService } from '../services/windowService';
import { purgeExpiredNotifications } from '../services/notifications/retentionService';
import { runDeadlineReminders } from '../services/deadlineReminderService';
import { runWindowTransitionNotifications } from '../services/windowTransitionNotifyService';
import { runGracePeriodExpiryCheck, runScheduledCancelExpiry, runUpcomingRenewalReminders, runBillingDataRetentionPurge, runCycleEndAccessWarnings } from '../services/paymentGateway/gracePeriodJob';
import { runPlanChangeEffectPrep, expireStalePlanChangeRequests } from '../services/paymentGateway/planChangeService';
import { runUnverifiedDnsSubscriptionExpiry } from '../services/paymentGateway/dnsUnverifiedJob';
import { purgeAbandonedEnrollments } from '../services/enrollmentCleanupService';
import { acquireJobLock } from './jobLock';
import { logger } from '../utils/logger';

/**
 * The single module boundary for background jobs (D25) — node-cron
 * scheduling, invoked today from the main API process (index.ts) since one
 * Render Standard instance carries the 3k-user launch comfortably (P9
 * capacity plan). worker.ts is the standalone entrypoint that will run this
 * same registry as a separate process once load tests justify it (9B) —
 * activating it is a deploy-config change, not a refactor.
 *
 * Replaces the P0-era schedulerService.ts/simpleSchedulerService.ts pair
 * (duplicate node-cron/setInterval implementations of the same one job) —
 * consolidated here so Phase 8's new jobs (notification TTL purge, digest
 * billing, deadline reminders) have one place to register, not a third
 * parallel scheduler.
 */

export interface JobDefinition {
  name: string;
  /** Standard 5-field cron expression, used when node-cron is available. */
  schedule: string;
  /**
   * How often the setInterval fallback runs this job if node-cron itself
   * fails to load/schedule (a rare, defensive path — real deploys use
   * node-cron). Required for anything that isn't a `*\/N * * * *` minute
   * repeat, since the fallback can't parse arbitrary cron syntax: without
   * this, a daily job would silently run every 5 minutes under the
   * fallback instead of once a day.
   */
  fallbackIntervalMs?: number;
  run: () => Promise<void>;
}

const jobs: JobDefinition[] = [
  {
    name: 'window-status-update',
    schedule: '*/5 * * * *',
    run: async () => {
      const result = await WindowService.updateWindowStatuses();
      if (result.updated > 0) {
        logger.info(`Scheduled update: updated ${result.updated} window statuses`);
      }
    },
  },
  {
    name: 'notification-retention-purge',
    schedule: '0 3 * * *', // daily, 3am
    fallbackIntervalMs: 24 * 60 * 60 * 1000,
    run: async () => { await purgeExpiredNotifications(); },
  },
  {
    // Announce a track's window opening / closing to its applicable audience.
    // Edge-free + dedupe-guarded, so running often is safe; every 10 min is
    // timely enough for a phase transition and light on the DB.
    name: 'window-transition-notifications',
    schedule: '*/10 * * * *',
    fallbackIntervalMs: 10 * 60 * 1000,
    run: async () => { await runWindowTransitionNotifications(); },
  },
  {
    name: 'deadline-reminders',
    schedule: '0 */6 * * *', // every 6 hours — safe to run often, dedupe-guarded per (student, window)
    fallbackIntervalMs: 6 * 60 * 60 * 1000,
    run: async () => {
      const result = await runDeadlineReminders();
      if (result.remindersSent > 0) {
        logger.info(`Deadline reminders: ${result.remindersSent} sent`);
      }
    },
  },
  {
    name: 'billing-grace-period-expiry',
    schedule: '*/15 * * * *', // every 15 min — timely enough against a 2-day grace window (MD4)
    fallbackIntervalMs: 15 * 60 * 1000,
    run: async () => {
      const result = await runGracePeriodExpiryCheck();
      if (result.suspended > 0) {
        logger.info(`Grace period expiry: suspended ${result.suspended} institute(s) for non-payment`);
      }
    },
  },
  {
    name: 'billing-scheduled-cancel-expiry',
    schedule: '*/15 * * * *',
    fallbackIntervalMs: 15 * 60 * 1000,
    run: async () => {
      const result = await runScheduledCancelExpiry();
      if (result.ended > 0) {
        logger.info(`Scheduled cancel expiry: ended access for ${result.ended} institute(s)`);
      }
    },
  },
  {
    name: 'billing-dns-unverified-cycle-end',
    schedule: '*/15 * * * *',
    fallbackIntervalMs: 15 * 60 * 1000,
    run: async () => {
      const result = await runUnverifiedDnsSubscriptionExpiry();
      if (result.scheduled > 0) {
        logger.info(`DNS-unverified cycle end: scheduled cancellation for ${result.scheduled} institute(s)`);
      }
    },
  },
  {
    // MD19/MD20: tier-change maintenance. Effect-prep cancel-schedules the outgoing sub ~24h
    // before renewal (or aborts a cycle-end change whose mandate is unauthorized / that is now
    // over the Standard cap); the expiry sweep clears an un-authorized *immediate* upgrade
    // request past its TTL. Runs alongside the other billing cadence jobs.
    name: 'billing-plan-change-effect-prep',
    schedule: '*/15 * * * *',
    fallbackIntervalMs: 15 * 60 * 1000,
    run: async () => {
      const result = await runPlanChangeEffectPrep();
      const expiry = await expireStalePlanChangeRequests();
      if (result.prepared > 0 || result.aborted > 0 || expiry.expired > 0) {
        logger.info(`Plan-change maintenance: ${result.prepared} prepared, ${result.aborted} aborted, ${expiry.expired} expired`);
      }
    },
  },
  {
    name: 'billing-upcoming-renewal-reminder',
    schedule: '0 9 * * *',
    fallbackIntervalMs: 24 * 60 * 60 * 1000,
    run: async () => {
      const result = await runUpcomingRenewalReminders();
      if (result.reminded > 0) {
        logger.info(`Upcoming renewal reminders: ${result.reminded} institute(s)`);
      }
    },
  },
  {
    name: 'billing-cycle-end-access-warning',
    schedule: '0 9 * * *',
    fallbackIntervalMs: 24 * 60 * 60 * 1000,
    run: async () => {
      const result = await runCycleEndAccessWarnings();
      if (result.warned > 0) {
        logger.info(`Cycle-end access warnings: ${result.warned} institute(s)`);
      }
    },
  },
  {
    name: 'billing-data-retention-purge',
    schedule: '20 3 * * *',
    fallbackIntervalMs: 24 * 60 * 60 * 1000,
    run: async () => {
      const result = await runBillingDataRetentionPurge();
      if (result.purged > 0) {
        logger.info(`Billing retention purge: removed academic data for ${result.purged} institute(s)`);
      }
    },
  },
  {
    // M2: /enroll is public and creates an Institute row per visitor before they fill anything
    // in, so abandoned clicks (and bots) would otherwise accumulate forever. Daily is ample
    // against a 7-day retention window; see enrollmentCleanupService for the deliberately
    // narrow eligibility rules (never touches a submitted row or an admin-generated link).
    name: 'abandoned-enrollment-purge',
    schedule: '30 3 * * *', // daily, 3:30am — offset from the 3am notification purge
    fallbackIntervalMs: 24 * 60 * 60 * 1000,
    run: async () => { await purgeAbandonedEnrollments(); },
  },
];

/** Jobs register themselves here (Wave F: TTL purge, digests, reminders). */
export function registerJob(job: JobDefinition): void {
  jobs.push(job);
}

type SchedulerMode = 'cron' | 'interval' | null;

let cronTasks: Array<{ destroy?: () => void; stop?: () => void }> = [];
let intervalTimers: NodeJS.Timeout[] = [];
let mode: SchedulerMode = null;

function fallbackIntervalFor(job: JobDefinition): number {
  if (job.fallbackIntervalMs) return job.fallbackIntervalMs;
  const match = job.schedule.match(/^\*\/(\d+) \* \* \* \*$/);
  return match ? parseInt(match[1], 10) * 60 * 1000 : 5 * 60 * 1000;
}

async function runSafely(job: JobDefinition): Promise<void> {
  try {
    // Leader lock (9B.1, D24): only one instance runs each firing — matters
    // during Render's zero-downtime deploy overlap and once a second
    // API/worker instance exists (9B.2).
    if (!(await acquireJobLock(job.name))) {
      logger.debug(`Worker job "${job.name}" skipped — another instance holds the lock`);
      return;
    }
    await job.run();
  } catch (error) {
    logger.error(`Worker job "${job.name}" failed:`, error);
  }
}

/**
 * Idempotent. Tries node-cron first (real cron semantics); falls back to
 * setInterval if requiring/scheduling node-cron itself throws — the same
 * defensive posture the old schedulerService/simpleSchedulerService pair
 * had, now for every registered job instead of duplicated per-job.
 */
export function initializeJobs(): void {
  if (mode) {
    logger.warn('Worker jobs already initialized');
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cron = require('node-cron');
    cronTasks = jobs.map((job) => cron.schedule(job.schedule, () => { void runSafely(job); }));
    mode = 'cron';
    logger.info(`Worker jobs initialized via node-cron (${jobs.length} job${jobs.length === 1 ? '' : 's'})`);
  } catch (error) {
    logger.error('node-cron initialization failed, falling back to setInterval:', error);
    intervalTimers = jobs.map((job) => setInterval(() => { void runSafely(job); }, fallbackIntervalFor(job)));
    mode = 'interval';
    logger.info(`Worker jobs initialized via setInterval fallback (${jobs.length} job${jobs.length === 1 ? '' : 's'})`);
  }
}

export function shutdownJobs(): void {
  if (!mode) return;
  cronTasks.forEach((task) => task.destroy?.() ?? task.stop?.());
  intervalTimers.forEach((timer) => clearInterval(timer));
  cronTasks = [];
  intervalTimers = [];
  mode = null;
  logger.info('Worker jobs shut down');
}

export function getJobsStatus() {
  return {
    initialized: mode !== null,
    mode,
    jobs: jobs.map((j) => ({ name: j.name, schedule: j.schedule })),
  };
}
