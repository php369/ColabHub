import mongoose from 'mongoose';
import { logger } from '../utils/logger';

/**
 * Startup index reconciliation.
 *
 * Mongoose's autoIndex creates indexes that are *missing*, but it never alters an existing
 * index whose name matches yet whose options have since changed in the schema. That gap
 * produced a real production outage: `Institute.emailDomains` was originally a plain unique
 * index and later gained a `partialFilterExpression` in the schema, but the live database kept
 * the plain one. Under a plain unique index an empty array indexes as `undefined` and a missing
 * field as `null` — either way a single shared slot, so only ONE Institute document could exist
 * without email domains. Every self-serve enrollment (which creates exactly such a row) failed
 * E11000 once one existed.
 *
 * This reconciles the specific indexes whose options are known to have drifted. Deliberately
 * NOT `Model.syncIndexes()`: that drops any database index absent from the schema, and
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

  const wanted = JSON.stringify(spec.options.partialFilterExpression ?? null);
  const actual = JSON.stringify((existing as any)?.partialFilterExpression ?? null);
  if (existing && wanted === actual) return; // already correct — the steady-state path, silent

  if (existing) {
    logger.warn(
      `Index reconciliation: ${spec.collection}.${spec.indexName} is stale ` +
      `(partialFilterExpression=${actual}, expected ${wanted}) — ${spec.reason}`
    );
    await dropIndexIfPresent(spec.collection, spec.indexName);
  }

  // Idempotent: an identical createIndex is a no-op, so a concurrently-booting instance
  // racing this same block converges rather than conflicting.
  await collection.createIndex(spec.keys as any, { ...spec.options, name: spec.indexName });

  const after = (await collection.indexes()).find((i: any) => i.name === spec.indexName);
  logger.info(
    `Index reconciliation: ${spec.collection}.${spec.indexName} now ` +
    `${JSON.stringify({ unique: (after as any)?.unique, partialFilterExpression: (after as any)?.partialFilterExpression })}`
  );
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
        `Index reconciliation FAILED for ${spec.collection}.${spec.indexName} — ` +
        `run 'pnpm --filter @srm-portal/api fix-institute-email-domains-index --yes' manually:`,
        error
      );
    }
  }
}
