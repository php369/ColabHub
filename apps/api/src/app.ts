import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config/environment';
import { errorHandler } from './middleware/errorHandler';
import { setupRoutes } from './routes';
import { performanceMonitoring } from './middleware/performanceMonitoring';
import { developmentLogger } from './middleware/developmentLogger';
import { requestIdMiddleware } from './middleware/requestId';
import { userRateLimiter } from './middleware/userRateLimit';
import { monitoring } from './utils/monitoring';
import { compressionMiddleware } from './middleware/compression';
import { payloadGuard } from './middleware/payloadGuard';
import { auditSafetyNet } from './middleware/auditSafetyNet';
import { presignFileUrls } from './middleware/presignFileUrls';

// Import models to register them with Mongoose
import './models';

/**
 * Builds the Express app without binding a port or starting cron/scheduler
 * side effects — factored out of index.ts (Phase 8) so tests can mount the
 * *real* route graph (supertest) instead of hand-rolled mini-apps, e.g. the
 * view-only zero-write guard test in __tests__/p8/viewOnlyGuard.test.ts.
 * index.ts's startServer() is the only production caller; it still owns
 * app.listen() and the scheduler/graceful-shutdown lifecycle.
 */
export function createApp(): Express {
  const app = express();

  // Render terminates TLS at a single proxy hop; without this, req.ip is the
  // proxy's address, so every anonymous request shares one rate-limit bucket
  // and express-rate-limit's X-Forwarded-For validation fails.
  app.set('trust proxy', 1);

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: config.NODE_ENV,
    });
  });

  const allowedOrigins = [
    config.FRONTEND_URL,
    'https://colabhub.in',
    'https://www.colabhub.in',
    'https://projects-srmap.vercel.app',
    'https://srmap-urop-web.vercel.app',
    'https://projects.srmap.poojanhp.com',
    ...(config.ALLOWED_ORIGINS ? config.ALLOWED_ORIGINS.split(',').map(o => o.trim()) : []),
  ].filter(Boolean);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
      },
    },
    frameguard: false,
  }));

  const corsOptions = {
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
  };

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  app.use(userRateLimiter);

  app.use('/api/v1/eligibility', express.json({ limit: '8mb' }));
  // Razorpay webhook signature verification (M4) needs the exact raw byte stream, not a
  // re-serialized JSON object — registered ahead of the global express.json() below, same
  // precedent as the eligibility override above.
  app.use('/api/v1/billing/webhook', express.raw({ type: 'application/json', limit: '1mb' }));
  // SNS POSTs its notification as a JSON string, but under Content-Type text/plain (not
  // application/json) — express.json() below would silently skip it, leaving req.body empty.
  // routes/sesEvents.ts JSON.parses this itself after signature verification; type: () => true
  // means it's captured regardless of exactly what Content-Type SNS sends.
  app.use('/api/v1/ses-events', express.text({ type: () => true, limit: '1mb' }));
  app.use(express.json({ limit: config.JSON_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: config.JSON_BODY_LIMIT }));

  app.use(payloadGuard({
    overrides: [{ pathPrefix: '/api/v1/eligibility', maxStringLength: 8_000_000 }],
  }));

  app.use(requestIdMiddleware);
  app.use(presignFileUrls);
  app.use(auditSafetyNet);
  app.use(compressionMiddleware);
  app.use(performanceMonitoring);
  app.use(monitoring.requestMetricsMiddleware());
  app.use(developmentLogger);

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

  setupRoutes(app);

  app.use(errorHandler);

  return app;
}
