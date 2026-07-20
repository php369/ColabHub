import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth';
import {
  getCalendarAuthUrl,
  handleCalendarCallback,
  disconnectCalendar,
  getCalendarStatus,
} from '../services/googleCalendarService';
import { audit } from '../services/auditService';
import { logger } from '../utils/logger';

const router: Router = Router();

/**
 * Per-user Google Calendar connect flow (P4, item 26, D12). Mirrors the
 * existing login OAuth shape in this repo: Google redirects the BROWSER to a
 * frontend page (CalendarCallbackPage.tsx at /dashboard/meetings/settings/calendar/callback, not
 * this API), which then calls POST /exchange as an authenticated request —
 * same pattern as AuthCallbackPage.tsx calling /auth/callback. Mounted at
 * /api/v1/google-calendar.
 */

// Calendar sync is a personal productivity feature tied to meeting
// attendance, not the institute-wide read access D11 grants view-only
// accounts — they have no meetings to sync, so the whole router is off.
router.use(authenticate, (req: Request, res: Response, next: NextFunction) => {
  if (req.user!.role === 'view-only') {
    return res.status(403).json({
      success: false,
      error: { code: 'VIEW_ONLY_READ_ONLY', message: 'Calendar sync is not available for view-only accounts' },
    });
  }
  next();
});

router.get('/status', async (req: Request, res: Response) => {
  const status = await getCalendarStatus(req.user!.id);
  res.json({ success: true, data: status });
});

router.get('/connect', (req: Request, res: Response) => {
  const url = getCalendarAuthUrl(req.user!.id);
  res.json({ success: true, data: { url } });
});

router.post('/exchange', async (req: Request, res: Response) => {
  const { code, state } = req.body;
  if (typeof code !== 'string' || typeof state !== 'string') {
    return res.status(400).json({ success: false, error: { code: 'MISSING_PARAMS', message: 'code and state are required' } });
  }
  try {
    await handleCalendarCallback(code, state, req.user!.id);
    await audit({ req, action: 'google-calendar.connect', entity: 'GoogleCalendarToken', entityId: req.user!.id });
    res.json({ success: true, message: 'Google Calendar connected' });
  } catch (err: any) {
    logger.error('Google Calendar exchange failed:', err);
    res.status(400).json({ success: false, error: { code: 'CALENDAR_CONNECT_FAILED', message: err.message || 'Failed to connect Google Calendar' } });
  }
});

router.delete('/disconnect', async (req: Request, res: Response) => {
  await disconnectCalendar(req.user!.id);
  await audit({ req, action: 'google-calendar.disconnect', entity: 'GoogleCalendarToken', entityId: req.user!.id });
  res.json({ success: true, message: 'Google Calendar disconnected' });
});

export default router;
