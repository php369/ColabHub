import mongoose from 'mongoose';
import { logger } from '../utils/logger';
import { AUDIT_LOG_RETENTION_SECONDS } from '../models/AuditLog';

/**
 * Startup index reconciliation.
 *
 * Mongoose's autoIndex creates indexes that are *missing*, but it never alters an existing
 * index whose name matches yet whose options have since changed in the schema, and never drops
 * one whose schema declaration was removed entirely. That gap produced a real production outage:
 * `Institute.emailDomains` was originally a plain unique index and later gained a
 * `partialFilterExpression` in the schema, but the live database kept the plain one. Under a
 * plain unique index an empty array indexes as `undefined` and a missing field as `null` —
 * either way a single shared slot, so only ONE Institute document could exist without email
 * domains. Every self-serve enrollment (which creates exactly such a row) failed E11000 once one
 * existed.
 *
 * This reconciles the specific indexes known to have drifted (`MANAGED_INDEXES`, options changed
 * but the key/name stayed the same — drop + recreate under that name) and the specific indexes
 * known to be stale (`STALE_INDEXES`, dropped from the schema entirely with no replacement of the
 * same name — drop only, M7's AuditLog cleanup is the first user of this list). Deliberately NOT
 * `Model.syncIndexes()`: that drops any database index absent from the schema, and
 * `scripts/migrate-institute-model.ts` intentionally created several by hand (SystemConfig's
 * instituteId, Term's compound, User's two partial indexes) that a blanket sync would destroy.
 *
 * Contract: never throws. A failure here must not take the API down — the worst case without
 * it is one broken feature, whereas a failed startup is total. Failures log at `error` with
 * enough detail (including the resulting live spec) to diagnose from the deploy logs alone.
 */

interface ManagedIndex {
  collection: string;
  indexName: string;
  keys: Record<string, 1 | -1>;
  options: mongoose.mongo.CreateIndexesOptions;
  /** Why this index is managed here — surfaced in logs when it actually changes something. */
  reason: string;
}

interface StaleIndex {
  collection: string;
  indexName: string;
  /** Why this index no longer belongs — surfaced in logs when it's actually dropped. */
  reason: string;
}

const MANAGED_INDEXES: ManagedIndex[] = [
  {
    collection: 'institutes',
    indexName: 'emailDomains_1',
    keys: { emailDomains: 1 },
    options: {
      unique: true,
      // Only index documents whose array actually has an element. A domain still resolves to
      // exactly one tenant (the constraint's real job), but any number of not-yet-submitted
      // enrollment rows may carry an empty array.
      partialFilterExpression: { 'emailDomains.0': { $exists: true } },
    },
    reason: 'pending/self-serve enrollment rows legitimately share an empty emailDomains array',
  },
  {
    collection: 'auditlogs',
    indexName: 'createdAt_-1',
    keys: { createdAt: -1 },
    options: {
      // M7 (docs/plan/MONETIZATION_PLAN.md): the pre-existing plain createdAt index gains a 3-year
      // TTL — same key/name as before (models/AuditLog.ts explains why the name is kept unchanged
      // rather than flipped to ascending), so this is purely an options change, not a missing index.
      // Constant imported from the model itself so the two declarations can't drift apart.
      expireAfterSeconds: AUDIT_LOG_RETENTION_SECONDS,
    },
    reason: 'M7 AuditLog retention — a plain (non-TTL) createdAt index predates the retention window',
  },
];

// M7: the two AuditLog indexes dropped from models/AuditLog.ts's schema declaration — see that
// file's comment for why each one stopped earning its keep. autoIndex never removes an index
// whose schema declaration disappears, so without this list they'd survive in production forever.
const STALE_INDEXES: StaleIndex[] = [
  {
    collection: 'projecttypes',
    indexName: 'code_1',
    // ProjectType became institute-scoped (models/ProjectType.ts): `code` is now
    // unique per institute, not globally, via the compound
    // {instituteId:1, code:1} index autoIndex builds from the schema. The old
    // plain global-unique `code_1` predates that and, left live, keeps blocking
    // a second institute from defining a code the first one already uses —
    // exactly the multi-tenant dead-end this change removes.
    reason: 'ProjectType.code is now unique per institute (compound instituteId+code) — the global code_1 index is obsolete',
  },
  {
    collection: 'auditlogs',
    indexName: 'entity_1_entityId_1_createdAt_-1',
    reason: 'entityId is never a query filter — replaced by a single-field entity_1 index',
  },
  {
    collection: 'auditlogs',
    indexName: 'termId_1_createdAt_-1',
    reason: 'termId is parsed by the API but never sent by any current frontend caller',
  },
  {
    collection: 'auditlogs',
    indexName: 'createdAt_1',
    // Found live in production post-deploy, not traceable to any schema declaration in this
    // codebase's git history (models/AuditLog.ts has only ever declared {createdAt:-1}) — almost
    // certainly a manual/exploratory leftover from earlier development, not something this app's
    // own code created. Harmless to drop regardless of origin: a single-field index is scannable
    // in either direction, so `createdAt_-1` (this same file's MANAGED_INDEXES entry) already
    // covers everything this one could, including the identical 3-year TTL.
    reason: 'redundant with createdAt_-1 (same field, same TTL) — untraceable to any schema declaration, dropped rather than left unexplained',
  },
  {
    collection: 'mobileotpverifications',
    indexName: 'expiresAt_1',
    // The mobile-OTP resend ladder (30s/1m/2m/5m, then a 6h lock — see
    // utils/mobileOtpResendPolicy.ts) added sendCount/lastSentAt to this
    // model, which must outlive the OTP code itself for the 6h lock to mean
    // anything. TTL cleanup moved to the new cleanupAt_1 index accordingly;
    // left live, this old TTL on expiresAt (still set to now+10min on every
    // send) would delete the record ~10 minutes after each send — silently
    // resetting sendCount and turning the 6h lock into a 10-minute one.
    reason: 'TTL cleanup moved to cleanupAt_1 so sendCount/lastSentAt survive past the code\'s own 10-minute validity',
  },
];

/** Matches migrate-institute-model.ts's own dropIndexSafely: IndexNotFound is a no-op, not a failure. */
async function dropIndexIfPresent(collection: string, indexName: string): Promise<void> {
  try {
    await mongoose.connection.collection(collection).dropIndex(indexName);
    logger.info(`Index reconciliation: dropped stale ${collection}.${indexName}`);
  } catch (error: any) {
    if (error?.codeName === 'IndexNotFound' || error?.code === 27) {
      // Concurrent boot (Render keeps the old instance serving while the new one starts) —
      // the other process already dropped it. Its createIndex below is identical, so both
      // converge on the same result.
      logger.info(`Index reconciliation: ${collection}.${indexName} already absent — skipping drop`);
      return;
    }
    throw error;
  }
}

/** Options this reconciliation currently tracks drift on — extend here, not with a new ad-hoc diff, as more managed indexes gain option-level changes. */
function optionsDrifted(existing: any, wanted: ManagedIndex['options']): boolean {
  const wantedPfe = JSON.stringify(wanted.partialFilterExpression ?? null);
  const actualPfe = JSON.stringify(existing?.partialFilterExpression ?? null);
  if (wantedPfe !== actualPfe) return true;

  const wantedTtl = wanted.expireAfterSeconds ?? null;
  const actualTtl = existing?.expireAfterSeconds ?? null;
  if (wantedTtl !== actualTtl) return true;

  return false;
}

async function reconcileOne(spec: ManagedIndex): Promise<void> {
  const collection = mongoose.connection.collection(spec.collection);

  let existing: mongoose.mongo.IndexDescription | undefined;
  try {
    const indexes = await collection.indexes();
    existing = indexes.find((i: any) => i.name === spec.indexName);
  } catch (error: any) {
    // An empty/not-yet-created collection has no indexes to list — nothing to reconcile, and
    // autoIndex will create the correct one from the schema on first write.
    if (error?.codeName === 'NamespaceNotFound' || error?.code === 26) return;
    throw error;
  }

  if (existing && !optionsDrifted(existing, spec.options)) return; // already correct — the steady-state path, silent

  if (existing) {
    logger.warn(
      `Index reconciliation: ${spec.collection}.${spec.indexName} is stale ` +
      `(${JSON.stringify({ partialFilterExpression: (existing as any)?.partialFilterExpression, expireAfterSeconds: (existing as any)?.expireAfterSeconds })}) — ${spec.reason}`
    );
    await dropIndexIfPresent(spec.collection, spec.indexName);
  }

  // Idempotent: an identical createIndex is a no-op, so a concurrently-booting instance
  // racing this same block converges rather than conflicting.
  await collection.createIndex(spec.keys as any, { ...spec.options, name: spec.indexName });

  const after = (await collection.indexes()).find((i: any) => i.name === spec.indexName);
  logger.info(
    `Index reconciliation: ${spec.collection}.${spec.indexName} now ` +
    `${JSON.stringify({ unique: (after as any)?.unique, partialFilterExpression: (after as any)?.partialFilterExpression, expireAfterSeconds: (after as any)?.expireAfterSeconds })}`
  );
}

async function dropStaleOne(spec: StaleIndex): Promise<void> {
  const collection = mongoose.connection.collection(spec.collection);

  let existing: mongoose.mongo.IndexDescription | undefined;
  try {
    const indexes = await collection.indexes();
    existing = indexes.find((i: any) => i.name === spec.indexName);
  } catch (error: any) {
    if (error?.codeName === 'NamespaceNotFound' || error?.code === 26) return;
    throw error;
  }
  if (!existing) return; // already gone — the steady-state path, silent

  logger.warn(`Index reconciliation: ${spec.collection}.${spec.indexName} is stale — ${spec.reason}`);
  await dropIndexIfPresent(spec.collection, spec.indexName);
}

export async function ensureManagedIndexes(): Promise<void> {
  for (const spec of MANAGED_INDEXES) {
    try {
      await reconcileOne(spec);
    } catch (error) {
      // Most likely cause if this ever fires in production: the connection string's user lacks
      // dropIndex privileges. Logged loudly (rather than thrown) so the API still serves every
      // other route, and so the deploy log says plainly whether the fix landed.
      logger.error(
        `Index reconciliation FAILED for ${spec.collection}.${spec.indexName} — reconcile manually:`,
        error
      );
    }
  }

  for (const spec of STALE_INDEXES) {
    try {
      await dropStaleOne(spec);
    } catch (error) {
      logger.error(
        `Stale index drop FAILED for ${spec.collection}.${spec.indexName} — drop manually:`,
        error
      );
    }
  }
}
