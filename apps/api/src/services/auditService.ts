import { Request } from 'express';
import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog';
import { logger } from '../utils/logger';
import { markAudited } from '../middleware/auditContext';

/**
 * audit() — the single write path for AuditLog (standing rule: every DB mutation
 * is audited). Fire-and-forget: it never throws, so instrumenting a route can
 * never break the mutation itself.
 */

export interface AuditActor {
  userId?: string | mongoose.Types.ObjectId;
  email?: string;
  role?: string;
}

export interface AuditParams {
  /** Authenticated actor; omit (or null) for system/script actions */
  actor?: AuditActor | null;
  /** Dotted verb, e.g. 'system-config.update', 'user.role-change', 'seed.run' */
  action: string;
  /** Entity/model name, e.g. 'SystemConfig', 'User' */
  entity: string;
  entityId?: string | mongoose.Types.ObjectId;
  before?: unknown;
  after?: unknown;
  termId?: string | mongoose.Types.ObjectId;
  /** Pass the request to capture actor, requestId and IP automatically */
  req?: Request;
}

// M7 (docs/plan/MONETIZATION_PLAN.md): `before`/`after` are typed `Mixed` with no cap — current
// callers are disciplined (verified by sampling, ~1KB/write, docs/FUTURE_PLANS.md's now-removed
// note), but nothing at the write path stopped a future caller from passing a full `doc.toObject()`
// on a large document. 20KB is generous headroom over that ~1KB baseline (comfortably covers every
// real `.toJSON()` snapshot call site — SystemConfig, ProjectType, Term/TermTrack, Window — none of
// which carry file content or large arrays) while still catching a genuine anomaly.
const MAX_AUDIT_DIFF_BYTES = 20_000;

function capAuditDiff(value: unknown): unknown {
  if (value === undefined) return undefined;
  let json: string;
  try {
    json = JSON.stringify(value);
  } catch {
    return { truncated: true, reason: 'unserializable' };
  }
  const byteLength = Buffer.byteLength(json, 'utf8');
  if (byteLength <= MAX_AUDIT_DIFF_BYTES) return value;
  return {
    truncated: true,
    originalBytes: byteLength,
    preview: json.slice(0, MAX_AUDIT_DIFF_BYTES),
  };
}

export async function audit(params: AuditParams): Promise<void> {
  // Marks the request as "explicitly audited" for the safety-net middleware
  // (middleware/auditSafetyNet.ts) regardless of whether the write below
  // succeeds — the developer's intent to audit is what the net cares about.
  markAudited();

  try {
    const { req } = params;

    const actorSource = params.actor ?? (req?.user
      ? { userId: req.user.id, email: req.user.email, role: req.user.role }
      : null);

    await AuditLog.create({
      actor: actorSource
        ? {
            kind: 'user',
            userId: actorSource.userId,
            email: actorSource.email,
            role: actorSource.role,
          }
        : { kind: 'system' },
      action: params.action,
      entity: params.entity,
      entityId: params.entityId?.toString(),
      before: capAuditDiff(params.before),
      after: capAuditDiff(params.after),
      // Best-effort, no extra query — audit() must stay fire-and-forget (G1).
      instituteId: req?.user?.instituteId,
      termId: params.termId,
      requestId: req?.header('x-request-id') ?? undefined,
      ip: req?.ip,
    });
  } catch (error) {
    // Auditing must never take down the mutation it documents.
    logger.error(`Audit write failed for action=${params.action} entity=${params.entity}:`, error);
  }
}

export interface AuditLogFilters {
  actorUserId?: string;
  actorEmail?: string;
  entity?: string;
  action?: string;
  termId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  skip?: number;
  /**
   * G10: only ~41 of 456 pre-G1 rows were backfilled with `instituteId`
   * (G1's own migration note) — filtering to one institute deliberately
   * EXCLUDES every `instituteId`-less row rather than guessing they belong
   * to whichever institute is selected. "All" (this field omitted) is
   * unaffected and still shows everything, backfilled or not.
   */
  instituteId?: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAuditQuery(filters: AuditLogFilters): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  if (filters.actorUserId) query['actor.userId'] = filters.actorUserId;
  if (filters.actorEmail) query['actor.email'] = new RegExp(escapeRegExp(filters.actorEmail), 'i');
  if (filters.entity) query.entity = filters.entity;
  if (filters.action) query.action = new RegExp(escapeRegExp(filters.action), 'i');
  if (filters.termId) query.termId = filters.termId;
  if (filters.instituteId) query.instituteId = filters.instituteId;
  if (filters.dateFrom || filters.dateTo) {
    const range: Record<string, Date> = {};
    if (filters.dateFrom) range.$gte = new Date(filters.dateFrom);
    if (filters.dateTo) range.$lte = new Date(filters.dateTo);
    query.createdAt = range;
  }
  return query;
}

/** Master Control audit viewer's data source (Phase 8): filter + paginate AuditLog. */
export async function listAuditLogs(filters: AuditLogFilters) {
  const query = buildAuditQuery(filters);
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const skip = Math.max(filters.skip ?? 0, 0);

  const [logs, total] = await Promise.all([
    AuditLog.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(query),
  ]);

  return { logs, total, limit, skip };
}

/** Same filters as listAuditLogs, unpaginated, for CSV export (capped to avoid unbounded scans). */
export async function listAuditLogsForExport(filters: Omit<AuditLogFilters, 'limit' | 'skip'>) {
  const query = buildAuditQuery(filters);
  return AuditLog.find(query).sort({ createdAt: -1 }).limit(10_000).lean();
}

/**
 * Distinct entity/action values for the viewer's filter dropdowns — cheap
 * because `entity` and `action` are both indexed.
 */
export async function getAuditFacets() {
  const [entities, actions] = await Promise.all([
    AuditLog.distinct('entity'),
    AuditLog.distinct('action'),
  ]);
  return { entities: entities.sort(), actions: actions.sort() };
}
