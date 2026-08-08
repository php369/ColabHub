import express, { Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { adminGuard } from '../middleware/rbac';
import { asyncHandler } from '../middleware/errorHandler';
import { listAuditLogs, listAuditLogsForExport, getAuditFacets } from '../services/auditService';
import { buildCsv } from '../utils/csv';

/**
 * Phase 8 — Master Control audit viewer's backend. Admin-only, read-only.
 * The AuditLog collection + audit() write helper existed since P0; this is
 * the first route that reads it back. (G11 briefly opened this to view-only
 * for an Institute Registry audit tab; that tab was dropped — view-only
 * doesn't see audit logs at all — so this stays admin-only.)
 */
const router: express.Router = express.Router();

function parseFilters(req: Request) {
  const { actorUserId, actorEmail, entity, action, termId, instituteId, dateFrom, dateTo, limit, skip } = req.query;
  return {
    actorUserId: typeof actorUserId === 'string' ? actorUserId : undefined,
    actorEmail: typeof actorEmail === 'string' ? actorEmail : undefined,
    entity: typeof entity === 'string' ? entity : undefined,
    action: typeof action === 'string' ? action : undefined,
    termId: typeof termId === 'string' ? termId : undefined,
    instituteId: typeof instituteId === 'string' ? instituteId : undefined,
    dateFrom: typeof dateFrom === 'string' ? dateFrom : undefined,
    dateTo: typeof dateTo === 'string' ? dateTo : undefined,
    limit: limit ? parseInt(limit as string, 10) : undefined,
    skip: skip ? parseInt(skip as string, 10) : undefined,
  };
}

/** GET /api/v1/audit — filtered, paginated audit trail (admin only). */
router.get('/', authenticate, adminGuard(), asyncHandler(async (req: Request, res: Response) => {
  const result = await listAuditLogs(parseFilters(req));
  res.json({ success: true, data: result });
}));

/** GET /api/v1/audit/facets — distinct entity/action values for filter dropdowns. */
router.get('/facets', authenticate, adminGuard(), asyncHandler(async (_req: Request, res: Response) => {
  const facets = await getAuditFacets();
  res.json({ success: true, data: facets });
}));

/** GET /api/v1/audit/export.csv — same filters, unpaginated CSV download. */
router.get('/export.csv', authenticate, adminGuard(), asyncHandler(async (req: Request, res: Response) => {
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
