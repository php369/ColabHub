// Suppress punycode deprecation warning
process.removeAllListeners('warning');
process.on('warning', (warning) => {
  if (warning.name === 'DeprecationWarning' && warning.message.includes('punycode')) {
    return; // Ignore punycode deprecation warnings
  }
  console.warn(warning.name, warning.message);
});

import { validateOAuthConfig } from './config/environment';
import { connectDatabase } from './config/database';
import { logger } from './utils/logger';
import { createApp } from './app';
import { SchedulerService } from './services/schedulerService';
import { monitoring } from './utils/monitoring';

async function startServer() {
  try {
    // Validate OAuth configuration
    validateOAuthConfig();

    // Connect to database
    await connectDatabase();

    const app = createApp();

    // Start system monitoring
    monitoring.startSystemMonitoring(60000); // Every minute

    // Initialize scheduler service for automatic tasks
    try {
      SchedulerService.initialize();
    } catch (error) {
      logger.error('Failed to initialize SchedulerService, using fallback:', error);
      // Fallback to simple interval-based scheduling
      const { SimpleSchedulerService } = await import('./services/simpleSchedulerService');
      SimpleSchedulerService.initialize();
    }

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

    if (shouldBindToAllInterfaces) {
      app.listen(PORT, () => {
        logger.info(`🚀 Server running on port ${PORT} (all interfaces - 0.0.0.0)`);
        logger.info(`📊 Health check: /health`);
        logger.info(`📚 API docs: /docs`);
      });
    } else {
      app.listen(PORT, 'localhost', () => {
        logger.info(`🚀 Server running on localhost:${PORT}`);
        logger.info(`📊 Health check: http://localhost:${PORT}/health`);
        logger.info(`📚 API docs: http://localhost:${PORT}/docs`);
      });
    }


    // Graceful shutdown
    process.on('SIGTERM', () => {
      logger.info('SIGTERM received, shutting down gracefully');
      try {
        SchedulerService.shutdown();
      } catch (error) {
        logger.warn('Error shutting down SchedulerService:', error);
      }
      process.exit(0);
    });

    process.on('SIGINT', () => {
      logger.info('SIGINT received, shutting down gracefully');
      try {
        SchedulerService.shutdown();
      } catch (error) {
        logger.warn('Error shutting down SchedulerService:', error);
      }
      process.exit(0);
    });

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
