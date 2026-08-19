import mongoose, { Document, Schema } from 'mongoose';

/**
 * AuditLog — append-only trail of every DB mutation.
 * Written exclusively through the audit() helper in services/auditService.ts.
 * Viewer UI lands in Phase 8; the collection and indexes are shaped for it now.
 */
export interface IAuditLog extends Document {
  actor: {
    userId?: mongoose.Types.ObjectId;
    email?: string;
    role?: string;
    /** 'user' for authenticated requests, 'system' for jobs/scripts */
    kind: 'user' | 'system';
  };
  action: string;      // e.g. 'system-config.update', 'seed.run'
  entity: string;      // model/collection name, e.g. 'SystemConfig'
  entityId?: string;
  before?: unknown;    // snapshot or partial diff before the mutation
  after?: unknown;     // snapshot or partial diff after the mutation
  /** Best-effort from the acting user's session (G1) — never a DB lookup, since audit() must stay fire-and-forget. Absent for system actions and pre-G1 rows. */
  instituteId?: mongoose.Types.ObjectId;
  termId?: mongoose.Types.ObjectId;
  requestId?: string;
  ip?: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>({
  actor: {
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    email: { type: String, trim: true, lowercase: true },
    role: { type: String, trim: true },
    kind: { type: String, enum: ['user', 'system'], required: true, default: 'user' },
  },
  action: { type: String, required: true, trim: true, maxlength: 200, index: true },
  entity: { type: String, required: true, trim: true, maxlength: 100 },
  entityId: { type: String, trim: true, maxlength: 100 },
  before: { type: Schema.Types.Mixed },
  after: { type: Schema.Types.Mixed },
  instituteId: { type: Schema.Types.ObjectId, ref: 'Institute' },
  termId: { type: Schema.Types.ObjectId, ref: 'Term' },
  requestId: { type: String, trim: true, maxlength: 100 },
  ip: { type: String, trim: true, maxlength: 64 },
}, {
  timestamps: { createdAt: true, updatedAt: false },
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

// M7 (docs/plan/MONETIZATION_PLAN.md): consolidated from 5 indexes down to 4, checked against the
// audit viewer's actual query shapes (services/auditService.ts's buildAuditQuery /
// routes/audit.ts's parseFilters) rather than reviewed in isolation — see docs/FUTURE_PLANS.md's
// now-removed entry for the original finding that they overlapped heavily. Mongoose's `autoIndex`
// only ever creates indexes that are *missing* — it never drops one whose schema declaration was
// removed or whose options changed — so the two drops and the createdAt option change below are
// NOT self-applying in production; config/ensureIndexes.ts's `MANAGED_INDEXES`/`STALE_INDEXES`
// reconcile the live collection to match on every boot, same mechanism as the Institute
// emailDomains fix that module's own comment documents.
//
// - {entity,entityId,createdAt} dropped: `entityId` is never a query filter anywhere in the app
//   (buildAuditQuery has no such branch) — a compound index can't use its own sort suffix
//   (createdAt) once a non-leading field (entityId) is left unconstrained, so this index never
//   actually served an `entity`-filtered, `createdAt`-sorted query the way it looked like it would.
//   Its one real use — `entity` alone, unsorted — is `getAuditFacets()`'s `distinct('entity')`,
//   replaced below by a dedicated single-field index rather than lost.
// - {termId,createdAt} dropped: `termId` is parsed by parseFilters but no frontend caller
//   (SystemAuditLogsModule.tsx) ever sends it — genuinely dead today, unlike the two kept below.
// - {instituteId,createdAt} kept: the default, most common query — Master Control's per-institute
//   scoped view (G10), always sorted by createdAt.
// - {'actor.userId',createdAt} kept: an exact-match, indexable, API-accepted filter distinct from
//   the free-text `actorEmail` regex (which is unanchored and can never use an index either way).
// - {entity} new, single-field: keeps getAuditFacets()'s `distinct('entity')` on a DISTINCT_SCAN
//   instead of degrading to a full collection scan once the 3-field index above is gone.
// - {createdAt} kept (same key/direction/name as before — only its options changed, which is why
//   this one needs reconciliation rather than just a missing-index create) for the global-admin
//   "all institutes" view (no instituteId filter), and is now also the TTL index (see below).
AuditLogSchema.index({ instituteId: 1, createdAt: -1 });
AuditLogSchema.index({ 'actor.userId': 1, createdAt: -1 });
AuditLogSchema.index({ entity: 1 });
// Retention (folded from docs/FUTURE_PLANS.md's "AuditLog retention policy" entry): a native Mongo
// TTL index rather than a scheduled purge job — audit rows need no per-institute-configurable
// window the way Notification's D23 retention does (accountability value doesn't vary by tenant),
// so a single fixed long window needs no app-level job/lock/schedule at all. 3 years, matching the
// FUTURE_PLANS note's "long TTL (2-3 years)" option — the plan's "better: export-to-R2" alternative
// is unwarranted at this row size (~100-200MB/year, confirmed 2026-08-09), so archiving before
// deletion isn't worth the added pipeline. Kept as {createdAt:-1} (the pre-existing key/direction,
// hence pre-existing index name `createdAt_-1`) rather than flipped to ascending — MongoDB rejects
// a createIndex on an existing key pattern whose options differ (IndexOptionsConflict), so adding
// expireAfterSeconds here is a same-name drop+recreate either way; keeping the name unchanged lets
// ensureIndexes.ts's existing reconciliation pattern do it deliberately instead of silently
// colliding with a same-key different-name index that autoIndex would otherwise just add alongside.
export const AUDIT_LOG_RETENTION_SECONDS = 3 * 365 * 24 * 60 * 60;
AuditLogSchema.index({ createdAt: -1 }, { expireAfterSeconds: AUDIT_LOG_RETENTION_SECONDS });

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
export default AuditLog;
