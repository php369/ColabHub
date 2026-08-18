import express, { Request, Response } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { listAuditLogs, listAuditLogsForExport, getAuditFacets } from '../services/auditService';
import { buildCsv } from '../utils/csv';

/**
 * Phase 8 — Master Control audit viewer's backend, read-only. The AuditLog
 * collection + audit() write helper existed since P0; this is the first
 * route that reads it back. (G11 briefly opened this to view-only for an
 * Institute Registry audit tab; that tab was dropped — view-only doesn't see
 * audit logs at all.)
 *
 * M3: institute-admin's scoped Master-Control Audit Logs tab reuses these
 * same three routes. `adminGuard()` (rbac.ts) hardcodes `role === 'admin'`
 * with no way to widen it, so this switched to the generic `authorize()` —
 * every handler below now pins a non-admin caller's own `instituteId` over
 * whatever `?instituteId=` it sends, same pattern as every other MD7 route
 * M1 widened. `/facets` stays unpinned: it only returns distinct entity/
 * action label strings, never row data, so there's nothing to leak
 * cross-institute.
 */
const router: express.Router = express.Router();

function parseFilters(req: Request) {
  const { actorUserId, actorEmail, entity, action, termId, instituteId, dateFrom, dateTo, limit, skip } = req.query;
  const scopedInstituteId = req.user!.role === 'admin'
    ? (typeof instituteId === 'string' ? instituteId : undefined)
    : req.user!.instituteId;
  return {
    actorUserId: typeof actorUserId === 'string' ? actorUserId : undefined,
    actorEmail: typeof actorEmail === 'string' ? actorEmail : undefined,
    entity: typeof entity === 'string' ? entity : undefined,
    action: typeof action === 'string' ? action : undefined,
    termId: typeof termId === 'string' ? termId : undefined,
    instituteId: scopedInstituteId,
    dateFrom: typeof dateFrom === 'string' ? dateFrom : undefined,
    dateTo: typeof dateTo === 'string' ? dateTo : undefined,
    limit: limit ? parseInt(limit as string, 10) : undefined,
    skip: skip ? parseInt(skip as string, 10) : undefined,
  };
}

/** GET /api/v1/audit — filtered, paginated audit trail. */
router.get('/', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
  const result = await listAuditLogs(parseFilters(req));
  res.json({ success: true, data: result });
}));

/** GET /api/v1/audit/facets — distinct entity/action values for filter dropdowns. */
router.get('/facets', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (_req: Request, res: Response) => {
  const facets = await getAuditFacets();
  res.json({ success: true, data: facets });
}));

/** GET /api/v1/audit/export.csv — same filters, unpaginated CSV download. */
router.get('/export.csv', authenticate, authorize('admin', 'institute-admin'), asyncHandler(async (req: Request, res: Response) => {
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
