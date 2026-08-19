/**
 * M7 (docs/plan/MONETIZATION_PLAN.md) — AuditLog retention: index consolidation (5 -> 4, one of
 * them now TTL-bearing) and a size guard on audit()'s before/after payloads. The schema-level
 * shape is checked here; whether the *live* collection actually matches (autoIndex never drops
 * or alters an existing index) is __tests__/config/ensureIndexes.test.ts's job, extended for
 * these same AuditLog indexes.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { AuditLog, AUDIT_LOG_RETENTION_SECONDS } from '../../models/AuditLog';
import { audit } from '../../services/auditService';

describe('M7 — AuditLog index consolidation', () => {
  it('declares exactly 4 non-_id indexes, with the plain createdAt index carrying the TTL', () => {
    const indexes = AuditLog.schema.indexes();
    // [fields, options][] — the 4 explicit indexes below, plus whatever schema-field-level
    // `index: true` declarations exist (action carries one, single-field, untouched by M7).
    const compound = indexes.filter(([fields]) => Object.keys(fields).length > 1);
    expect(compound).toHaveLength(2); // instituteId+createdAt, actor.userId+createdAt

    const instituteIndex = compound.find(([fields]) => 'instituteId' in fields);
    expect(instituteIndex).toBeDefined();
    expect(instituteIndex![0]).toEqual({ instituteId: 1, createdAt: -1 });

    const actorIndex = compound.find(([fields]) => 'actor.userId' in fields);
    expect(actorIndex).toBeDefined();
    expect(actorIndex![0]).toEqual({ 'actor.userId': 1, createdAt: -1 });

    // Single-field entity index — keeps getAuditFacets()'s distinct('entity') off a collection scan
    // now that the 3-field {entity,entityId,createdAt} index (which never actually served an
    // entity-filtered, createdAt-sorted query — see models/AuditLog.ts) is gone.
    const entityIndex = indexes.find(([fields], i) => Object.keys(fields).length === 1 && 'entity' in fields && !indexes[i][1]?.expireAfterSeconds);
    expect(entityIndex).toBeDefined();
    expect(entityIndex![0]).toEqual({ entity: 1 });

    // Kept at its pre-existing key/direction/name ({createdAt:-1} -> "createdAt_-1") specifically
    // so config/ensureIndexes.ts's reconciliation can drop+recreate it under the same name rather
    // than autoIndex creating a second, differently-named createdAt index alongside the old one.
    const ttlIndex = indexes.find(([, options]) => options && 'expireAfterSeconds' in options);
    expect(ttlIndex).toBeDefined();
    expect(ttlIndex![0]).toEqual({ createdAt: -1 });
    expect(ttlIndex![1].expireAfterSeconds).toBe(AUDIT_LOG_RETENTION_SECONDS);
    expect(AUDIT_LOG_RETENTION_SECONDS).toBe(3 * 365 * 24 * 60 * 60);

    // The two dropped indexes (entity+entityId+createdAt, termId+createdAt) are gone — no
    // remaining index carries entityId or termId at all.
    for (const [fields] of indexes) {
      expect('entityId' in fields).toBe(false);
      expect('termId' in fields).toBe(false);
    }
  });
});

describe('M7 — audit() before/after size guard', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  afterEach(async () => {
    await AuditLog.deleteMany({ action: /^m7-size-guard/ });
  });

  it('stores a small diff verbatim', async () => {
    await audit({ action: 'm7-size-guard.small', entity: 'Test', before: { status: 'a' }, after: { status: 'b' } });
    const row = await AuditLog.findOne({ action: 'm7-size-guard.small' });
    expect(row!.before).toEqual({ status: 'a' });
    expect(row!.after).toEqual({ status: 'b' });
  });

  it('truncates and flags an oversized diff instead of storing it whole', async () => {
    const oversized = { blob: 'x'.repeat(30_000) };
    await audit({ action: 'm7-size-guard.oversized', entity: 'Test', after: oversized });
    const row = await AuditLog.findOne({ action: 'm7-size-guard.oversized' });
    const after = row!.after as any;
    expect(after.truncated).toBe(true);
    expect(after.originalBytes).toBeGreaterThan(20_000);
    expect(Buffer.byteLength(after.preview, 'utf8')).toBeLessThanOrEqual(20_000);
  });

  it('leaves before/after unset when neither is passed', async () => {
    await audit({ action: 'm7-size-guard.unset', entity: 'Test' });
    const row = await AuditLog.findOne({ action: 'm7-size-guard.unset' });
    expect(row!.before).toBeUndefined();
    expect(row!.after).toBeUndefined();
  });
});
