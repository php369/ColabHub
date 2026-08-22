import { Express, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from '../config/swagger';
import { logger } from '../utils/logger';

// Import route modules
import authRoutes from './auth';
import projectRoutes from './projects';
import groupRoutes from './groups';
import applicationRoutes from './applications';
import assessmentRoutes from './assessments';
import submissionRoutes from './submissions';
import groupSubmissionRoutes from './groupSubmissions';
import studentEvaluationRoutes from './studentEvaluations';
import adminRoutes from './admin';
import performanceRoutes from './performance';
import healthRoutes from './health';
import statusRoutes from './status';
import meetingRoutes from './meetings';
import windowRoutes from './windows';
import fileRoutes from './files';
import { createDebugRoutes } from '../middleware/developmentLogger';
import userRoutes from './users';
import controlRoutes from './control';
import eligibilityRoutes from './eligibility';
import feedbackRoutes from './feedback';
import termRoutes from './terms';
import applicationPhaseRoutes from './applicationPhase';
import googleCalendarRoutes from './googleCalendar';
import publicRoutes from './public';
import panelRoutes from './panels';
import auditRoutes from './audit';
import exportRoutes from './exports';
import analyticsRoutes from './analytics';
import viewOnlyRoutes from './viewOnly';
import notificationRoutes from './notifications';
import instituteRoutes from './institutes';
import mobileVerificationRoutes from './mobileVerification';
import billingRoutes from './billing';
import promoCodeRoutes from './promoCodes';
import sesEventsRoutes from './sesEvents';

export function setupRoutes(app: Express): void {
  // API version prefix
  const API_PREFIX = '/api/v1';

  // Root route handler
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      message: 'SRM Project Portal API',
      version: '1.0.0',
      status: 'running',
      documentation: '/docs',
      health: '/health',
      api: API_PREFIX
    });
  });

  // Health check (already defined in main server file)

  // Authentication routes
  app.use(`${API_PREFIX}/auth`, authRoutes);
  
  // Compatibility route for frontend URL duplication issue
  // Frontend is calling /api/v1/api/v1/auth/* instead of /api/v1/auth/*
  app.use(`${API_PREFIX}${API_PREFIX}/auth`, authRoutes);
  
  // Debug endpoint to test route registration
  app.get(`${API_PREFIX}/debug/routes`, (_req: Request, res: Response) => {
    res.json({
      success: true,
      message: 'Routes are properly registered',
      timestamp: new Date().toISOString(),
      availableRoutes: [
        'GET /api/v1/projects',
        'GET /api/v1/groups', 
        'GET /api/v1/users',
        'GET /api/v1/applications',
        'GET /api/v1/assessments',
        'POST /api/v1/auth/google',
        'POST /api/v1/auth/callback'
      ]
    });
  });

  // Project routes
  app.use(`${API_PREFIX}/projects`, projectRoutes);

  // Group routes
  app.use(`${API_PREFIX}/groups`, groupRoutes);

  // Application routes
  app.use(`${API_PREFIX}/applications`, applicationRoutes);

  // Assessment routes
  app.use(`${API_PREFIX}/assessments`, assessmentRoutes);

  // Submission routes
  app.use(`${API_PREFIX}/submissions`, submissionRoutes);

  // Group submission routes
  app.use(`${API_PREFIX}/group-submissions`, groupSubmissionRoutes);

  // Student evaluation routes
  app.use(`${API_PREFIX}/student-evaluations`, studentEvaluationRoutes);

  // Admin routes
  app.use(`${API_PREFIX}/admin`, adminRoutes);

  // Performance routes
  app.use(`${API_PREFIX}/performance`, performanceRoutes);

  // Health routes
  app.use('/health', healthRoutes);

  // Status routes
  app.use(`${API_PREFIX}/status`, statusRoutes);

  // Meeting routes
  app.use(`${API_PREFIX}/meetings`, meetingRoutes);

  // Window routes
  app.use(`${API_PREFIX}/windows`, windowRoutes);

  // File streaming routes
  app.use(`${API_PREFIX}/files`, fileRoutes);

  // Development debug routes (only in development)
  if (process.env.NODE_ENV === 'development') {
    app.use(`${API_PREFIX}/debug`, createDebugRoutes());
  }

  // User routes
  app.use(`${API_PREFIX}/users`, userRoutes);

  // Control panel routes (Coordinator)
  app.use(`${API_PREFIX}/control`, controlRoutes);

  // Eligibility upload routes (Admin)
  app.use(`${API_PREFIX}/eligibility`, eligibilityRoutes);

  // Feedback routes
  app.use(`${API_PREFIX}/feedback`, feedbackRoutes);

  // Public, unauthenticated routes (institution branding for logged-out pages)
  app.use(`${API_PREFIX}/public`, publicRoutes);

  // Term plan routes (Admin — terms, tracks, project types)
  app.use(`${API_PREFIX}/terms`, termRoutes);

  // Application-phase routes (P3 — split flow, marketplace, join/merge engine,
  // extension requests, application-phase meeting requests)
  app.use(`${API_PREFIX}/application-phase`, applicationPhaseRoutes);

  // Google Calendar per-user connect flow (P4, D12)
  app.use(`${API_PREFIX}/google-calendar`, googleCalendarRoutes);

  // External evaluation panels (P6, D8/D9)
  app.use(`${API_PREFIX}/panels`, panelRoutes);

  // Master Control audit viewer (P8, item 33)
  app.use(`${API_PREFIX}/audit`, auditRoutes);

  // Export framework — roster + marks, CSV/XLSX (P8)
  app.use(`${API_PREFIX}/exports`, exportRoutes);

  // Admin analytics — performance, mark distributions, term comparisons (P8)
  app.use(`${API_PREFIX}/analytics`, analyticsRoutes);

  // View-only institute-wide overview (P8, D11)
  app.use(`${API_PREFIX}/view-only`, viewOnlyRoutes);

  // Notification center + SSE stream (P8, D23)
  app.use(`${API_PREFIX}/notifications`, notificationRoutes);

  // Institute Enrolment admin flow (G2) — admin-authenticated management
  // routes plus the unauthenticated public onboarding-request form
  app.use(`${API_PREFIX}/institutes`, instituteRoutes);

  // SMS OTP mobile verification (GD2, G13 — MSG91)
  app.use(`${API_PREFIX}/mobile-verification`, mobileVerificationRoutes);

  // Razorpay checkout/subscriptions/webhooks + billing status (M4)
  app.use(`${API_PREFIX}/billing`, billingRoutes);

  // SES bounce/complaint delivery via SNS — unauthenticated (SNS sends no
  // bearer token), trust comes from snsSignatureVerifier.ts's RSA check.
  app.use(`${API_PREFIX}/ses-events`, sesEventsRoutes);

  // Global-admin promo-code management (M5)
  app.use(`${API_PREFIX}/promo-codes`, promoCodeRoutes);

  /**
   * @swagger
   * /api/v1/status:
   *   get:
   *     summary: API status and endpoint information
   *     description: Returns the current API status and available endpoints
   *     tags: [System]
   *     responses:
   *       200:
   *         description: API status information
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 message:
   *                   type: string
   *                   example: 'SRM Project Portal API is running'
   *                 version:
   *                   type: string
   *                   example: '1.0.0'
   *                 timestamp:
   *                   type: string
   *                   format: date-time
   *                   example: '2024-01-01T12:00:00.000Z'
   *                 endpoints:
   *                   type: object
   *                   properties:
   *                     health:
   *                       type: string
   *                       example: '/health'
   *                     docs:
   *                       type: string
   *                       example: '/docs'
   *                     auth:
   *                       type: string
   *                       example: '/api/v1/auth'
   *                     assessments:
   *                       type: string
   *                       example: '/api/v1/assessments'
   *                     submissions:
   *                       type: string
   *                       example: '/api/v1/submissions'
   *                     users:
   *                       type: string
   *                       example: '/api/v1/users'
   *                     admin:
   *                       type: string
   *                       example: '/api/v1/admin'
   */
  // API status endpoint
  app.get(`${API_PREFIX}/status`, (_req: Request, res: Response) => {
    res.json({
      message: 'SRM Project Portal API is running',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      endpoints: {
        health: '/health',
        docs: '/docs',
        auth: `${API_PREFIX}/auth`,
        projects: `${API_PREFIX}/projects`,
        groups: `${API_PREFIX}/groups`,
        applications: `${API_PREFIX}/applications`,
        assessments: `${API_PREFIX}/assessments`,
        submissions: `${API_PREFIX}/submissions`,
        studentEvaluations: `${API_PREFIX}/student-evaluations`,
        users: `${API_PREFIX}/users`,
        admin: `${API_PREFIX}/admin`,
        meetings: `${API_PREFIX}/meetings`,
        performance: `${API_PREFIX}/performance`,
        debug: process.env.NODE_ENV === 'development' ? `${API_PREFIX}/debug` : undefined,
      }
    });
  });

  // API documentation with Swagger UI
  app.use('/docs', swaggerUi.serve);
  app.get('/docs', swaggerUi.setup(swaggerSpec, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'SRM Project Portal API Documentation',
    customfavIcon: '/favicon.ico',
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      docExpansion: 'none',
      filter: true,
      showExtensions: true,
      showCommonExtensions: true,
    },
  }));

  // OpenAPI JSON endpoint
  app.get('/docs/openapi.json', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
  });

  // 404 handler for API routes
  app.use(`${API_PREFIX}/*`, (req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: `Route ${req.method} ${req.path} not found`,
        timestamp: new Date().toISOString()
      }
    });
  });

  logger.info('✅ Routes configured successfully');
}