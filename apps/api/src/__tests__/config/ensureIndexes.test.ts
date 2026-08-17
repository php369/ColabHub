/**
 * Regression test for the production outage where every self-serve enrollment failed with
 * `E11000 ... index: emailDomains_1 dup key: { emailDomains: undefined }`.
 *
 * Root cause: `Institute.emailDomains` was a plain unique index in the live database while the
 * schema had since gained a `partialFilterExpression`. Mongoose's autoIndex creates missing
 * indexes but never alters an existing one of the same name, so the drift persisted silently.
 * Under a plain unique index an empty array indexes as `undefined` (verified, not assumed —
 * see the first test below), so only ONE document could ever have no email domains — and every
 * pending enrollment row is exactly that.
 *
 * These tests reproduce the broken index deliberately, then assert ensureManagedIndexes() both
 * fixes it AND preserves the uniqueness guarantee the index exists for.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { ensureManagedIndexes } from '../../config/ensureIndexes';

const COLLECTION = 'institutes';
const INDEX_NAME = 'emailDomains_1';

async function currentIndex(): Promise<any | undefined> {
  const indexes = await mongoose.connection.collection(COLLECTION).indexes();
  return indexes.find((i: any) => i.name === INDEX_NAME);
}

/** Rebuilds the collection with the *pre-fix* plain unique index, reproducing production. */
async function installPlainUniqueIndex(): Promise<void> {
  const col = mongoose.connection.collection(COLLECTION);
  await col.dropIndex(INDEX_NAME).catch(() => undefined);
  await col.createIndex({ emailDomains: 1 }, { unique: true, name: INDEX_NAME });
}

/** Raw inserts: bypasses the Mongoose model so these test the *index*, not schema validation. */
async function insertRaw(doc: Record<string, unknown>): Promise<void> {
  await mongoose.connection.collection(COLLECTION).insertOne({
    name: 'Index Test Institute',
    status: 'pending',
    timezone: 'Asia/Kolkata',
    requireDnsVerification: false,
    ...doc,
  } as any);
}

describe('config/ensureIndexes — Institute.emailDomains index drift', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  afterEach(async () => {
    await mongoose.connection.collection(COLLECTION).deleteMany({ name: 'Index Test Institute' });
  });

  it('reproduces the production failure: under a plain unique index, two empty-array rows collide as `undefined`', async () => {
    await installPlainUniqueIndex();

    await insertRaw({ emailDomains: [] });
    await expect(insertRaw({ emailDomains: [] })).rejects.toMatchObject({ code: 11000 });

    // The exact production error text — confirms this test reproduces the real thing, not an
    // adjacent failure that happens to also be an E11000.
    await insertRaw({ emailDomains: [] }).catch((error: any) => {
      expect(String(error.message)).toContain('emailDomains: undefined');
    });
  });

  it('reconciliation replaces the stale plain index with the partial-filter one', async () => {
    await installPlainUniqueIndex();
    expect((await currentIndex())?.partialFilterExpression).toBeUndefined();

    await ensureManagedIndexes();

    const fixed = await currentIndex();
    expect(fixed?.unique).toBe(true);
    expect(fixed?.partialFilterExpression).toEqual({ 'emailDomains.0': { $exists: true } });
  });

  it('after reconciliation, many pending enrollment rows can coexist (the actual bug)', async () => {
    await installPlainUniqueIndex();
    await ensureManagedIndexes();

    await insertRaw({ emailDomains: [] });
    await insertRaw({ emailDomains: [] });
    await insertRaw({ emailDomains: [] });
    // A row that omits the field entirely (pre-M2 admin-generated links) must also be fine.
    await insertRaw({});

    const count = await mongoose.connection.collection(COLLECTION).countDocuments({ name: 'Index Test Institute' });
    expect(count).toBe(4);
  });

  it('still rejects a genuinely duplicate domain — the constraint the index exists for survives', async () => {
    await installPlainUniqueIndex();
    await ensureManagedIndexes();

    await insertRaw({ emailDomains: ['index-test-dupe.example'] });
    await expect(insertRaw({ emailDomains: ['index-test-dupe.example'] })).rejects.toMatchObject({ code: 11000 });
  });

  it('is idempotent — a second run against an already-correct index changes nothing', async () => {
    await installPlainUniqueIndex();
    await ensureManagedIndexes();
    const afterFirst = await currentIndex();

    await ensureManagedIndexes();
    const afterSecond = await currentIndex();

    expect(afterSecond).toEqual(afterFirst);
  });

  it('never throws, even when the drop fails (must not be able to take the API down at startup)', async () => {
    await installPlainUniqueIndex();
    const dropSpy = jest
      .spyOn(mongoose.connection.collection(COLLECTION), 'dropIndex')
      .mockRejectedValueOnce(new Error('simulated: user lacks dropIndex privilege'));

    await expect(ensureManagedIndexes()).resolves.toBeUndefined();

    dropSpy.mockRestore();
  });
});
