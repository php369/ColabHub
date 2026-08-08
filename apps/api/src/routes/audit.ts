import express, { Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth';
import { adminGuard } from '../middleware/rbac';
import { asyncHandler } from '../middleware/errorHandler';
import { listAuditLogs, listAuditLogsForExport, getAuditFacets } from '../services/auditService';
import { buildCsv } from '../utils/csv';

/**
 * Phase 8 — Master Control audit viewer's backend, read-only. The AuditLog
 * collection + audit() write helper existed since P0; this is the first
 * route that reads it back. G11: also reachable by view-only (Institute
 * Registry's read-only mirror of this same tab) — that branch bypasses
 * adminGuard()'s legacy checkUserAuthorization recheck entirely (admin's own
 * path is untouched) and the route handler hard-pins `instituteId` to the
 * caller's own institute, ignoring any query override, so a view-only
 * session can never see another institute's — or the unscoped/legacy — rows.
 */
const router: express.Router = express.Router();

/** Admin keeps its existing adminGuard() check untouched; view-only is let through here and hard-scoped in each handler below. */
function auditViewGuard() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.user?.role === 'view-only') {
      next();
      return;
    }
    adminGuard()(req, res, next);
  };
}

function parseFilters(req: Request) {
  const { actorUserId, actorEmail, entity, action, termId, instituteId, dateFrom, dateTo, limit, skip } = req.query;
  return {
    actorUserId: typeof actorUserId === 'string' ? actorUserId : undefined,
    actorEmail: typeof actorEmail === 'string' ? actorEmail : undefined,
    entity: typeof entity === 'string' ? entity : undefined,
    action: typeof action === 'string' ? action : undefined,
    termId: typeof termId === 'string' ? termId : undefined,
    instituteId: req.user?.role === 'view-only' ? req.user.instituteId : (typeof instituteId === 'string' ? instituteId : undefined),
    dateFrom: typeof dateFrom === 'string' ? dateFrom : undefined,
    dateTo: typeof dateTo === 'string' ? dateTo : undefined,
    limit: limit ? parseInt(limit as string, 10) : undefined,
    skip: skip ? parseInt(skip as string, 10) : undefined,
  };
}

/** GET /api/v1/audit — filtered, paginated audit trail (admin, or view-only pinned to their own institute). */
router.get('/', authenticate, auditViewGuard(), asyncHandler(async (req: Request, res: Response) => {
  const result = await listAuditLogs(parseFilters(req));
  res.json({ success: true, data: result });
}));

/** GET /api/v1/audit/facets — distinct entity/action values for filter dropdowns. */
router.get('/facets', authenticate, auditViewGuard(), asyncHandler(async (_req: Request, res: Response) => {
  const facets = await getAuditFacets();
  res.json({ success: true, data: facets });
}));

/** GET /api/v1/audit/export.csv — same filters, unpaginated CSV download. */
router.get('/export.csv', authenticate, auditViewGuard(), asyncHandler(async (req: Request, res: Response) => {
  const logs = await listAuditLogsForExport(parseFilters(req));
  const header = ['Timestamp', 'Actor Email', 'Actor Role', 'Action', 'Entity', 'Entity ID', 'Term ID', 'IP'];
  const rows = logs.map((log: any) => [
    log.createdAt,
    log.actor?.email ?? (log.actor?.kind === 'system' ? 'system' : ''),
    log.actor?.role ?? '',
    log.action,
    log.entity,
    log.entityId ?? '',
    log.termId ?? '',
    log.ip ?? '',
  ]);
  const csv = buildCsv([header, ...rows]);

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
}));

export default router;
