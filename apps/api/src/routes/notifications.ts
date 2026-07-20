import express, { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { generateSseToken, verifySseToken } from '../services/jwtService';
import { subscribeToUser } from '../services/notifications/notificationBus';
import {
  listNotifications, getUnreadCount, markRead, markAllRead, clearAll,
} from '../services/notifications/notificationCenterService';

/**
 * Notification center (D23) — list/unread-count/mark-read/mark-all-read/
 * clear, plus the SSE realtime stream. Every route here is self-scoped to
 * req.user.id; there is no cross-user read or write surface at all.
 */
const router: express.Router = express.Router();

// View-only accounts (D11) have institute-wide *read* access to portal
// domain data, but notifications are personal event mail tied to actions
// (applications, meetings, grading) this role never triggers or receives —
// so the whole notification center is off, not just the write routes.
// Skips /stream: that route is deliberately NOT header-authenticated (it's
// EventSource-driven, so it takes a short-lived query-string token via
// sseAuth below instead) — running `authenticate` in front of it would
// reject every real subscriber with 401 before sseAuth ever runs.
router.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/stream') return next();
  authenticate(req, res, () => {
    if (req.user!.role === 'view-only') {
      return res.status(403).json({
        success: false,
        error: { code: 'VIEW_ONLY_READ_ONLY', message: 'Notifications are not available for view-only accounts' },
      });
    }
    next();
  });
});

router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
  const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;
  const data = await listNotifications(req.user!.id, { limit, skip });
  res.json({ success: true, data });
}));

router.get('/unread-count', asyncHandler(async (req: Request, res: Response) => {
  const count = await getUnreadCount(req.user!.id);
  res.json({ success: true, data: { count } });
}));

router.patch('/read-all', asyncHandler(async (req: Request, res: Response) => {
  const updated = await markAllRead(req.user!.id);
  res.json({ success: true, data: { updated } });
}));

router.patch('/:id/read', asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid notification ID' } });
  }
  const found = await markRead(req.user!.id, req.params.id);
  if (!found) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Notification not found' } });
  }
  res.json({ success: true });
}));

router.delete('/', asyncHandler(async (req: Request, res: Response) => {
  const deleted = await clearAll(req.user!.id);
  res.json({ success: true, data: { deleted } });
}));

/**
 * Mints a 60s-lived, stream-scoped token (services/jwtService's
 * generateSseToken) — EventSource can't set an Authorization header, so the
 * client fetches this via a normal authenticated request first, then opens
 * the stream with the token in the query string.
 */
router.post('/stream-token', asyncHandler(async (req: Request, res: Response) => {
  const token = generateSseToken(req.user!.id);
  res.json({ success: true, data: { token, expiresIn: 60 } });
}));

function sseAuth(req: Request, res: Response, next: NextFunction): void {
  const token = req.query.token;
  if (typeof token !== 'string' || !token) {
    res.status(401).json({ success: false, error: { code: 'NO_TOKEN', message: 'Stream token required' } });
    return;
  }
  try {
    const payload = verifySseToken(token);
    (req as any).sseUserId = payload.userId;
    next();
  } catch (error) {
    res.status(401).json({ success: false, error: { code: 'INVALID_STREAM_TOKEN', message: error instanceof Error ? error.message : 'Invalid token' } });
  }
}

/**
 * SSE stream — sends a heartbeat comment every 25s (keeps proxies/Render
 * from reaping the idle connection) and a `nudge` event whenever
 * notificationBus fires for this user. The event carries no data on
 * purpose: the client's job on receiving it is just "refetch unread-count
 * and the recent list," which is what it also does on connect/reconnect —
 * so a duplicate or out-of-order nudge is harmless and a dropped one
 * self-heals on the next one.
 */
router.get('/stream', sseAuth, (req: Request, res: Response) => {
  const userId = (req as any).sseUserId as string;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // disable nginx-style proxy buffering if present
  res.flushHeaders?.();
  req.socket.setTimeout(0);

  res.write(':connected\n\n');

  const sendNudge = () => {
    res.write('event: nudge\ndata: {}\n\n');
  };

  const unsubscribe = subscribeToUser(userId, sendNudge);

  const heartbeat = setInterval(() => {
    res.write(':hb\n\n');
  }, 25_000);

  const cleanup = () => {
    clearInterval(heartbeat);
    unsubscribe();
  };

  req.on('close', cleanup);
  res.on('error', cleanup);
});

export default router;
