import * as Sentry from '@sentry/node';
import { config } from './environment';
import { logger } from '../utils/logger';

/**
 * Error tracking (9B.1 readiness sweep item 7). No-op without SENTRY_DSN —
 * same absent-credential posture as the Resend-backed notification service.
 * Uncaught exceptions/rejections are captured by Sentry's default
 * integrations; handled errors reach it via captureException in the Express
 * error handler.
 */
let initialized = false;

export function initSentry(): void {
  if (!config.SENTRY_DSN) {
    logger.info('Sentry: no DSN configured, error tracking disabled');
    return;
  }
  try {
    Sentry.init({
      dsn: config.SENTRY_DSN,
      environment: config.NODE_ENV,
      // Errors are the point here; keep performance tracing off until 9B.2
      // load testing decides a sample rate worth paying for.
      tracesSampleRate: 0,
    });
    initialized = true;
    logger.info('Sentry initialized');
  } catch (error) {
    logger.error('Sentry initialization failed (continuing without it):', error);
  }
}

export function captureException(error: unknown): void {
  if (initialized) {
    Sentry.captureException(error);
  }
}
