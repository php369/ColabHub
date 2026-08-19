/**
 * M7 (docs/plan/MONETIZATION_PLAN.md) — proves the AuditLog index changes actually apply to a
 * *live* collection, not just the schema declaration (models/AuditLog.ts's own test only checks
 * the latter). Mongoose's autoIndex creates missing indexes but never alters or drops one whose
 * schema declaration changed or disappeared — config/ensureIndexes.ts's MANAGED_INDEXES/
 * STALE_INDEXES close that gap, same mechanism __tests__/config/ensureIndexes.test.ts already
 * proves for the unrelated Institute.emailDomains fix; these tests extend that proof to M7's
 * three AuditLog index changes.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { ensureManagedIndexes } from '../../config/ensureIndexes';
import { AUDIT_LOG_RETENTION_SECONDS } from '../../models/AuditLog';

const COLLECTION = 'auditlogs';

async function indexesByName(): Promise<Record<string, any>> {
  const indexes = await mongoose.connection.collection(COLLECTION).indexes();
  return Object.fromEntries(indexes.map((i: any) => [i.name, i]));
}

describe('config/ensureIndexes — AuditLog retention + stale-index cleanup (M7)', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  afterEach(async () => {
    // Reset back to whatever a real boot converges on, so tests don't leak state into each other.
    await ensureManagedIndexes();
  });

  it('adds the TTL option to the pre-existing createdAt_-1 index under the same name, not a second index', async () => {
    const col = mongoose.connection.collection(COLLECTION);
    await col.dropIndex('createdAt_-1').catch(() => undefined);
    await col.createIndex({ createdAt: -1 }, { name: 'createdAt_-1' }); // pre-M7 shape: no TTL

    const before = await indexesByName();
    expect(before['createdAt_-1'].expireAfterSeconds).toBeUndefined();

    await ensureManagedIndexes();

    const after = await indexesByName();
    expect(after['createdAt_-1']).toBeDefined();
    expect(after['createdAt_-1'].expireAfterSeconds).toBe(AUDIT_LOG_RETENTION_SECONDS);
    // No differently-named createdAt index was created alongside it.
    const createdAtIndexNames = Object.keys(after).filter((name) => name.startsWith('createdAt'));
    expect(createdAtIndexNames).toEqual(['createdAt_-1']);
  });

  it('drops the three stale indexes (entity+entityId+createdAt, termId+createdAt, and the untraceable createdAt_1) if present', async () => {
    const col = mongoose.connection.collection(COLLECTION);
    await col.createIndex({ entity: 1, entityId: 1, createdAt: -1 }, { name: 'entity_1_entityId_1_createdAt_-1' });
    await col.createIndex({ termId: 1, createdAt: -1 }, { name: 'termId_1_createdAt_-1' });
    // Reproduces the real anomaly found live in production post-deploy — untraceable to any
    // schema declaration in this codebase's history, dropped rather than left unexplained.
    await col.createIndex({ createdAt: 1 }, { name: 'createdAt_1', expireAfterSeconds: 94608000 });

    const before = await indexesByName();
    expect(before['entity_1_entityId_1_createdAt_-1']).toBeDefined();
    expect(before['termId_1_createdAt_-1']).toBeDefined();
    expect(before['createdAt_1']).toBeDefined();

    await ensureManagedIndexes();

    const after = await indexesByName();
    expect(after['entity_1_entityId_1_createdAt_-1']).toBeUndefined();
    expect(after['termId_1_createdAt_-1']).toBeUndefined();
    expect(after['createdAt_1']).toBeUndefined();
    // The real TTL index survives untouched — dropping the phantom doesn't touch retention.
    expect(after['createdAt_-1'].expireAfterSeconds).toBe(94608000);
  });

  it('is idempotent — a second run against an already-reconciled collection changes nothing and does not throw', async () => {
    await ensureManagedIndexes();
    const afterFirst = await indexesByName();

    await ensureManagedIndexes();
    const afterSecond = await indexesByName();

    expect(afterSecond).toEqual(afterFirst);
  });

  it('never throws even if a stale-index drop fails (must not be able to take the API down at startup)', async () => {
    const col = mongoose.connection.collection(COLLECTION);
    await col.createIndex({ termId: 1, createdAt: -1 }, { name: 'termId_1_createdAt_-1' });
    const dropSpy = jest.spyOn(col, 'dropIndex').mockRejectedValueOnce(new Error('simulated: user lacks dropIndex privilege'));

    await expect(ensureManagedIndexes()).resolves.toBeUndefined();

    dropSpy.mockRestore();
  });
});
