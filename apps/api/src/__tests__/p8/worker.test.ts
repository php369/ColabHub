/**
 * Phase 8 — worker/jobs.ts consolidation (D25). Replaces the P0-era
 * schedulerService.ts/simpleSchedulerService.ts duplicate pair with one
 * module boundary; verifies the registry, idempotent init/shutdown, and
 * that registerJob() (used by Wave F's TTL purge/digest/reminder jobs)
 * actually grows the registry.
 */
import { initializeJobs, shutdownJobs, getJobsStatus, registerJob } from '../../worker/jobs';

describe('P8 — worker job registry (D25)', () => {
  afterEach(() => {
    shutdownJobs();
  });

  it('starts uninitialized and reports the built-in window-status-update job', () => {
    const status = getJobsStatus();
    expect(status.initialized).toBe(false);
    expect(status.jobs.some((j) => j.name === 'window-status-update')).toBe(true);
    expect(status.jobs.some((j) => j.name === 'billing-dns-unverified-cycle-end')).toBe(true);
  });

  it('initializeJobs() is idempotent and reports mode after starting', () => {
    initializeJobs();
    const status = getJobsStatus();
    expect(status.initialized).toBe(true);
    expect(['cron', 'interval']).toContain(status.mode);

    // Calling again must not throw or double-schedule
    expect(() => initializeJobs()).not.toThrow();
  });

  it('shutdownJobs() resets state so a later initializeJobs() re-runs cleanly', () => {
    initializeJobs();
    expect(getJobsStatus().initialized).toBe(true);
    shutdownJobs();
    expect(getJobsStatus().initialized).toBe(false);
    expect(() => initializeJobs()).not.toThrow();
    expect(getJobsStatus().initialized).toBe(true);
  });

  it('registerJob() adds a new job to the registry (Wave F extension point)', () => {
    const before = getJobsStatus().jobs.length;
    registerJob({ name: 'test-only-job', schedule: '*/10 * * * *', run: async () => undefined });
    const after = getJobsStatus();
    expect(after.jobs.length).toBe(before + 1);
    expect(after.jobs.some((j) => j.name === 'test-only-job')).toBe(true);
  });
});
