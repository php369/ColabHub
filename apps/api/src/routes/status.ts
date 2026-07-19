import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { logger } from '../utils/logger';

const router: Router = Router();

/**
 * @swagger
 * /api/v1/status:
 *   get:
 *     summary: Detailed system status
 *     description: Returns comprehensive system status including database connectivity, environment info, and service health
 *     tags: [System]
 *     responses:
 *       200:
 *         description: System status information
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: 'operational'
 *                 timestamp:
 *                   type: string
 *                   format: date-time
 *                 version:
 *                   type: string
 *                   example: '1.0.0'
 *                 environment:
 *                   type: string
 *                   example: 'production'
 *                 uptime:
 *                   type: number
 *                   description: Server uptime in seconds
 *                 services:
 *                   type: object
 *                   properties:
 *                     database:
 *                       type: object
 *                       properties:
 *                         status:
 *                           type: string
 *                           example: 'connected'
 *                         responseTime:
 *                           type: number
 *                           description: Database response time in milliseconds
 *                     oauth:
 *                       type: object
 *                       properties:
 *                         configured:
 *                           type: boolean
 *                     fileStorage:
 *                       type: object
 *                       properties:
 *                         configured:
 *                           type: boolean
 *       503:
 *         description: Service unavailable
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const startTime = Date.now();
    
    // Check database connectivity
    let dbStatus = 'disconnected';
    let dbResponseTime = 0;
    
    try {
      const dbStart = Date.now();
      await mongoose.connection.db?.admin().ping();
      dbResponseTime = Date.now() - dbStart;
      dbStatus = 'connected';
    } catch (error) {
      logger.error('Database health check failed:', error);
      dbStatus = 'error';
    }
    
    // Check OAuth configuration
    const oauthConfigured = !!(
      config.GOOGLE_CLIENT_ID && 
      config.GOOGLE_CLIENT_SECRET && 
      config.GOOGLE_REDIRECT_URI
    );
    
    // Check file storage configuration
    const fileStorageConfigured = !!(
      config.R2_ACCOUNT_ID &&
      config.R2_ACCESS_KEY_ID &&
      config.R2_SECRET_ACCESS_KEY &&
      config.R2_BUCKET
    );
    
    // Determine overall status
    const isHealthy = dbStatus === 'connected' && oauthConfigured;
    const overallStatus = isHealthy ? 'operational' : 'degraded';
    const statusCode = isHealthy ? 200 : 503;
    
    const statusResponse = {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      environment: config.NODE_ENV,
      uptime: Math.floor(process.uptime()),
      responseTime: Date.now() - startTime,
      services: {
        database: {
          status: dbStatus,
          responseTime: dbResponseTime,
          host: mongoose.connection.host || 'unknown',
          name: mongoose.connection.name || 'unknown'
        },
        oauth: {
          configured: oauthConfigured,
          provider: 'google',
          clientIdPrefix: config.GOOGLE_CLIENT_ID ? 
            config.GOOGLE_CLIENT_ID.substring(0, 20) + '...' : 'not-configured'
        },
        fileStorage: {
          configured: fileStorageConfigured,
          provider: 'cloudflare-r2',
          bucket: config.R2_BUCKET || 'not-configured'
        }
      },
      system: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        memory: {
          used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
          total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
          external: Math.round(process.memoryUsage().external / 1024 / 1024)
        },
        cpu: {
          usage: process.cpuUsage()
        }
      }
    };
    
    res.status(statusCode).json(statusResponse);
    
  } catch (error) {
    logger.error('Status check failed:', error);
    res.status(500).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      message: 'Status check failed',
      error: config.NODE_ENV === 'development' ? (error as Error).message : 'Internal server error'
    });
  }
});

/**
 * @swagger
 * /api/v1/status/ready:
 *   get:
 *     summary: Readiness probe
 *     description: Kubernetes-style readiness probe for deployment health checks
 *     tags: [System]
 *     responses:
 *       200:
 *         description: Service is ready to accept traffic
 *       503:
 *         description: Service is not ready
 */
router.get('/ready', async (_req: Request, res: Response) => {
  // Real dependency probe (9B.1 readiness sweep item 8): pings Mongo AND R2,
  // each behind a short timeout so the probe itself can't hang. Point uptime
  // monitoring here, not at /health (which answers even when Mongo is down).
  const withTimeout = <T>(p: Promise<T>, ms: number, label: string): Promise<T> =>
    Promise.race([
      p,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${label} probe timed out after ${ms}ms`)), ms).unref?.()),
    ]);

  const checks: Record<string, 'ok' | string> = { database: 'ok', storage: 'ok' };

  try {
    await withTimeout(
      Promise.resolve(mongoose.connection.db?.admin().ping()),
      2000,
      'mongodb'
    );
  } catch (error) {
    checks.database = (error as Error).message;
  }

  try {
    const { r2Client, STORAGE_BUCKET } = await import('../config/r2');
    const { HeadBucketCommand } = await import('@aws-sdk/client-s3');
    await withTimeout(
      r2Client.send(new HeadBucketCommand({ Bucket: STORAGE_BUCKET })),
      3000,
      'r2'
    );
  } catch (error) {
    checks.storage = (error as Error).message;
  }

  const ready = checks.database === 'ok' && checks.storage === 'ok';
  if (!ready) {
    logger.error('Readiness check failed:', checks);
  }

  res.status(ready ? 200 : 503).json({
    ready,
    checks: config.NODE_ENV === 'development' ? checks : {
      database: checks.database === 'ok' ? 'ok' : 'failed',
      storage: checks.storage === 'ok' ? 'ok' : 'failed',
    },
    timestamp: new Date().toISOString()
  });
});

/**
 * @swagger
 * /api/v1/status/live:
 *   get:
 *     summary: Liveness probe
 *     description: Kubernetes-style liveness probe for basic health checking
 *     tags: [System]
 *     responses:
 *       200:
 *         description: Service is alive
 */
router.get('/live', (_req: Request, res: Response) => {
  res.status(200).json({
    alive: true,
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime())
  });
});

export default router;