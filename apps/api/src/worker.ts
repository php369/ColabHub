/**
 * Standalone worker entrypoint (D25) — deploy-ready, not evidence-gated
 * into production yet. Runs the same job registry (worker/jobs.ts) as a
 * separate process with no HTTP server, so it can become a second Render
 * Standard instance the moment 9B load tests justify one; today the main
 * API process (index.ts) runs these jobs in-process instead.
 *
 * Not referenced by index.ts, render.yaml, or any start script — inert
 * scaffolding until a deploy config deliberately points at it.
 */
import { connectDatabase } from './config/database';
import { logger } from './utils/logger';
import { initializeJobs, shutdownJobs } from './worker/jobs';

// Import models to register them with Mongoose
import './models';

async function startWorker() {
  try {
    await connectDatabase();
    initializeJobs();
    logger.info('🛠️  Worker process started (jobs running in-process, no HTTP server)');
  } catch (error) {
    logger.error('Failed to start worker:', error);
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down worker gracefully');
  shutdownJobs();
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down worker gracefully');
  shutdownJobs();
  process.exit(0);
});

startWorker();
