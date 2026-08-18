import express, { Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { rbacGuard } from '../middleware/rbac';
import { asyncHandler } from '../middleware/errorHandler';
import { getViewOnlyOverview } from '../services/viewOnlyOverviewService';

/**
 * Institute-wide read-only overview backing the view-only dashboard (D11).
 * Admin can also read it (superset access), matching the pattern used
 * everywhere else in this codebase (admin never has less access than a
 * narrower role). M3: institute-admin's scoped Master-Control Groups tab
 * reuses this same endpoint, hard-pinned below same as view-only.
 */
const router: express.Router = express.Router();

router.get('/overview', authenticate, rbacGuard('view-only', 'admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  // G10/G11: view-only is hard-pinned to its own institute (a view-only
  // account belongs to exactly one, no picker); admin passes an explicit
  // `?instituteId=` selection (its ControlPanel/Master Control picker) or
  // none at all (cross-institute, GD8 — matches G6's "stays global" precedent).
  const instituteId = req.user!.role === 'admin'
    ? (req.query.instituteId as string | undefined)
    : req.user!.instituteId;
  const data = await getViewOnlyOverview(instituteId);
  res.json({ success: true, data });
}));

export default router;
