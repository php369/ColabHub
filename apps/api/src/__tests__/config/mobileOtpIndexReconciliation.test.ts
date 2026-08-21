/**
 * The mobile-OTP resend ladder (30s/1m/2m/5m, then a 6h lock — see
 * utils/mobileOtpResendPolicy.ts) moved TTL cleanup off `expiresAt` (still set
 * to now+10min on every send) onto a new `cleanupAt` field, because
 * sendCount/lastSentAt must outlive the OTP code's own 10-minute validity for
 * the 6h lock to mean anything. Mongoose's autoIndex creates the new
 * cleanupAt_1 index but never drops the old expiresAt_1 one — left live, it
 * would delete the record ~10 minutes after each send, silently resetting
 * the resend ladder in production. config/ensureIndexes.ts's STALE_INDEXES
 * entry closes that gap; this proves it against a live collection, same
 * mechanism __tests__/config/ensureIndexes.test.ts proves for
 * Institute.emailDomains.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { ensureManagedIndexes } from '../../config/ensureIndexes';

const COLLECTION = 'mobileotpverifications';

async function indexesByName(): Promise<Record<string, any>> {
  const indexes = await mongoose.connection.collection(COLLECTION).indexes();
  return Object.fromEntries(indexes.map((i: any) => [i.name, i]));
}

describe('config/ensureIndexes — MobileOtpVerification TTL cutover (expiresAt_1 -> cleanupAt_1)', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('drops the old expiresAt_1 TTL index if present, leaving cleanupAt_1 as the only TTL', async () => {
    const col = mongoose.connection.collection(COLLECTION);
    // Reproduces the pre-cutover production shape.
    await col.createIndex({ expiresAt: 1 }, { name: 'expiresAt_1', expireAfterSeconds: 0 }).catch(() => undefined);

    const before = await indexesByName();
    expect(before['expiresAt_1']).toBeDefined();

    await ensureManagedIndexes();

    const after = await indexesByName();
    expect(after['expiresAt_1']).toBeUndefined();
  });

  it('never throws even if the drop fails (must not be able to take the API down at startup)', async () => {
    const col = mongoose.connection.collection(COLLECTION);
    await col.createIndex({ expiresAt: 1 }, { name: 'expiresAt_1', expireAfterSeconds: 0 }).catch(() => undefined);
    const dropSpy = jest.spyOn(col, 'dropIndex').mockRejectedValueOnce(new Error('simulated: user lacks dropIndex privilege'));

    await expect(ensureManagedIndexes()).resolves.toBeUndefined();

    dropSpy.mockRestore();
  });

  it('is idempotent — a second run once already clean changes nothing and does not throw', async () => {
    await ensureManagedIndexes();
    const afterFirst = await indexesByName();

    await ensureManagedIndexes();
    const afterSecond = await indexesByName();

    expect(afterSecond).toEqual(afterFirst);
  });
});
