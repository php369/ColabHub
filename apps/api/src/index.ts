// Suppress punycode deprecation warning
process.removeAllListeners('warning');
process.on('warning', (warning) => {
  if (warning.name === 'DeprecationWarning' && warning.message.includes('punycode')) {
    return; // Ignore punycode deprecation warnings
  }
  // logger is import-hoisted, so it's initialized by the time a warning fires
  logger.warn(`${warning.name}: ${warning.message}`);
});

import { validateOAuthConfig } from './config/environment';
import { connectDatabase, mongoose } from './config/database';
import { ensureManagedIndexes } from './config/ensureIndexes';
import { logger } from './utils/logger';
import { createApp } from './app';
import { initializeJobs, shutdownJobs } from './worker/jobs';
import { monitoring } from './utils/monitoring';
import { initSentry } from './config/sentry';

async function startServer() {
  try {
    // Error tracking first, so startup failures are captured too (no-op
    // without SENTRY_DSN)
    initSentry();

    // Validate OAuth configuration
    validateOAuthConfig();

    // Connect to database
    await connectDatabase();

    // Reconcile indexes whose schema options have drifted from the live database (Mongoose's
    // autoIndex creates missing indexes but never alters an existing one). Never throws — see
    // config/ensureIndexes.ts.
    await ensureManagedIndexes();

    const app = createApp();

    // Start system monitoring
    monitoring.startSystemMonitoring(60000); // Every minute

    // Background jobs (D25) — runs in-process until a worker instance is split off (9B)
    initializeJobs();

    // Start server - following Render's recommended pattern
    const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3001;

    // Debug port configuration
    logger.info(`🔧 Port Configuration: process.env.PORT=${process.env.PORT}, final PORT=${PORT}`);
    logger.info(`🔧 Environment: NODE_ENV=${process.env.NODE_ENV}`);

    // Force production behavior on Render (when PORT is set by Render)
    // Render automatically sets PORT, so if it exists, we're likely on Render
    const isOnRender = !!process.env.PORT && process.env.PORT !== '3001';
    const shouldBindToAllInterfaces = process.env.NODE_ENV === 'production' || isOnRender;

    logger.info(`🔧 Binding Configuration: isOnRender=${isOnRender}, shouldBindToAllInterfaces=${shouldBindToAllInterfaces}`);

    let server: import('http').Server;
    if (shouldBindToAllInterfaces) {
      server = app.listen(PORT, () => {
        logger.info(`🚀 Server running on port ${PORT} (all interfaces - 0.0.0.0)`);
        logger.info(`📊 Health check: /health`);
        logger.info(`📚 API docs: /docs`);
      });
    } else {
      server = app.listen(PORT, 'localhost', () => {
        logger.info(`🚀 Server running on localhost:${PORT}`);
        logger.info(`📊 Health check: http://localhost:${PORT}/health`);
        logger.info(`📚 API docs: http://localhost:${PORT}/docs`);
      });
    }

    // Graceful drain (9B.1): Render sends SIGTERM on every deploy. Stop
    // accepting new connections, let in-flight requests finish, then close
    // Mongo and exit — with a hard 15s ceiling in case something hangs
    // (long-lived SSE connections would otherwise hold close() open forever).
    let shuttingDown = false;
    const gracefulShutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info(`${signal} received, draining connections`);
      shutdownJobs();

      const forceExit = setTimeout(() => {
        logger.warn('Graceful shutdown timed out after 15s, forcing exit');
        process.exit(0);
      }, 15_000);
      forceExit.unref();

      server.close(() => {
        void mongoose.connection.close().finally(() => {
          logger.info('Shutdown complete');
          process.exit(0);
        });
      });
      // Idle keep-alive sockets and SSE streams won't close on their own
      server.closeIdleConnections?.();
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
