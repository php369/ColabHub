import express, { Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { rbacGuard } from '../middleware/rbac';
import { asyncHandler } from '../middleware/errorHandler';
import { getViewOnlyOverview } from '../services/viewOnlyOverviewService';

/**
 * Institute-wide read-only overview backing the view-only dashboard (D11).
 * Admin can also read it (superset access), matching the pattern used
 * everywhere else in this codebase (admin never has less access than a
 * narrower role).
 */
const router: express.Router = express.Router();

router.get('/overview', authenticate, rbacGuard('view-only', 'admin'), asyncHandler(async (_req: Request, res: Response) => {
  const data = await getViewOnlyOverview();
  res.json({ success: true, data });
}));

export default router;
