// Suppress punycode deprecation warning
process.removeAllListeners('warning');
process.on('warning', (warning) => {
  if (warning.name === 'DeprecationWarning' && warning.message.includes('punycode')) {
    return; // Ignore punycode deprecation warnings
  }
  console.warn(warning.name, warning.message);
});

import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config, validateOAuthConfig } from './config/environment';
import { connectDatabase } from './config/database';
import { errorHandler } from './middleware/errorHandler';
import { logger } from './utils/logger';
import { setupRoutes } from './routes';
import { SchedulerService } from './services/schedulerService';
import { performanceMonitoring } from './middleware/performanceMonitoring';
import { developmentLogger } from './middleware/developmentLogger';
import { requestIdMiddleware } from './middleware/requestId';
import { userRateLimiter } from './middleware/userRateLimit';
import { monitoring } from './utils/monitoring';
import { compressionMiddleware } from './middleware/compression';
import { payloadGuard } from './middleware/payloadGuard';

// Import models to register them with Mongoose
import './models';

async function startServer() {
  try {
    // Validate OAuth configuration
    validateOAuthConfig();

    // Connect to database
    await connectDatabase();

    // Initialize Redis (Lazy)
    // We import and reference it to ensure the module is loaded if needed, 
    // but actual connection happens on first getRedisClient() call in services.
    // const { initializeRedis } = await import('./config/redis');
    // initializeRedis();

    // Create Express app
    const app = express();

    // Health check endpoint - BEFORE all middleware for fastest response
    // This ensures uptime monitors get instant responses even during cold starts
    app.get('/health', (_req: Request, res: Response) => {
      res.status(200).json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: config.NODE_ENV,
      });
    });

    // Parse allowed origins for CORS
    // Explicitly add the new Vercel domains + any from environment
    const allowedOrigins = [
      config.FRONTEND_URL,
      "https://projects-srmap.vercel.app",
      "https://srmap-urop-web.vercel.app",
      "https://projects.srmap.poojanhp.com",
      ...(config.ALLOWED_ORIGINS ? config.ALLOWED_ORIGINS.split(',').map(o => o.trim()) : [])
    ].filter(Boolean);

    // Security middleware
    app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
        },
      },
      frameguard: false, // Disable X-Frame-Options to allow iframe embedding
    }));

    // CORS configuration
    const corsOptions = {
      origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
        // Allow requests with no origin (like mobile apps, curl, or internal health checks)
        if (!origin) {
          return callback(null, true);
        }

        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }

        // Don't throw error, just deny
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
    };

    app.use(cors(corsOptions));

    // Explicitly allow preflight requests globally
    app.options('*', cors(corsOptions));

    // Rate limiting (per-user instead of per-IP)
    app.use(userRateLimiter);

    // Body parsing middleware (P0 hardening)
    // Eligibility uploads carry CSV data in JSON and get a higher ceiling;
    // binary uploads go through multer (multipart), not these parsers.
    app.use('/api/v1/eligibility', express.json({ limit: '8mb' }));
    app.use(express.json({ limit: config.JSON_BODY_LIMIT }));
    app.use(express.urlencoded({ extended: true, limit: config.JSON_BODY_LIMIT }));

    // Reject oversized string fields / absurd structures a schema might miss
    app.use(payloadGuard({
      overrides: [{ pathPrefix: '/api/v1/eligibility', maxStringLength: 8_000_000 }],
    }));

    // Request ID middleware (must be early in the chain)
    app.use(requestIdMiddleware);

    // Response compression middleware (add early for maximum benefit)
    app.use(compressionMiddleware);

    // Performance monitoring middleware
    app.use(performanceMonitoring);

    // Monitoring metrics middleware
    app.use(monitoring.requestMetricsMiddleware());

    // Development logging middleware
    app.use(developmentLogger);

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



    // OAuth debug endpoint (development only)
    if (config.NODE_ENV === 'development') {
      app.get('/debug/oauth', (_req: Request, res: Response) => {
        res.status(200).json({
          clientId: config.GOOGLE_CLIENT_ID.substring(0, 20) + '...',
          redirectUri: config.GOOGLE_REDIRECT_URI,
          frontendUrl: config.FRONTEND_URL,
          expectedRedirectUri: `${config.FRONTEND_URL}/auth/callback`,
          isRedirectUriMatch: config.GOOGLE_REDIRECT_URI === `${config.FRONTEND_URL}/auth/callback`,
          environment: config.NODE_ENV,
        });
      });
    }

    // Setup routes
    setupRoutes(app);

    // Error handling middleware (must be last)
    app.use(errorHandler);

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