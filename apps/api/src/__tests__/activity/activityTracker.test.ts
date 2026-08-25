/**
 * activityTracker — lastSeen must reflect real activity without costing a
 * write per request.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { SystemConfig } from '../../models/SystemConfig';
import { touchLastSeen, clearActivityTracker } from '../../services/activityTracker';
import { invalidateInstituteCache, } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

/** touchLastSeen is fire-and-forget; give its update a tick to land. */
const settle = () => new Promise(resolve => setTimeout(resolve, 60));

describe('activityTracker', () => {
  let instituteId: mongoose.Types.ObjectId;
  let userId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  afterEach(async () => {
    await Promise.all([
      User.deleteMany({ instituteId }),
      SystemConfig.deleteMany({ instituteId }),
      Institute.deleteMany({ _id: instituteId }),
    ]);
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
    clearActivityTracker();
  });

  beforeEach(async () => {
    clearActivityTracker();
    const domain = `act-${Date.now()}.example`;
    const institute = await Institute.create({
      name: `Activity Test University ${Date.now()}`,
      status: 'active',
      emailDomains: [domain],
      timezone: 'Asia/Kolkata',
    });
    instituteId = institute._id;
    await SystemConfig.create({
      instituteId, instituteName: institute.name, allowedEmailDomains: [domain],
    });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);

    const user = await User.create({
      name: 'Active User',
      email: `active@${domain}`,
      googleId: `g-act-${Date.now()}`,
      role: 'student',
      instituteId,
      lastSeen: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // a month stale
    });
    userId = user._id;
  });

  it('refreshes a stale lastSeen', async () => {
    touchLastSeen(userId.toString());
    await settle();

    const user = await User.findById(userId).select('lastSeen').lean();
    expect(Date.now() - new Date(user!.lastSeen).getTime()).toBeLessThan(60_000);
  });

  it('does not write again for a user it just touched', async () => {
    touchLastSeen(userId.toString());
    await settle();
    const first = await User.findById(userId).select('lastSeen').lean();

    // Simulate the rest of a page load: many authenticated requests in a row.
    for (let i = 0; i < 25; i++) touchLastSeen(userId.toString());
    await settle();

    const second = await User.findById(userId).select('lastSeen').lean();
    expect(new Date(second!.lastSeen).getTime()).toBe(new Date(first!.lastSeen).getTime());
  });

  it('leaves a recently-active user alone even on a cold process', async () => {
    const fresh = new Date(Date.now() - 60 * 1000);
    await User.updateOne({ _id: userId }, { $set: { lastSeen: fresh } });

    // No in-memory record — the conditional update is the only thing stopping
    // a second server instance from rewriting a value that is already current.
    clearActivityTracker();
    touchLastSeen(userId.toString());
    await settle();

    const user = await User.findById(userId).select('lastSeen').lean();
    expect(new Date(user!.lastSeen).getTime()).toBe(fresh.getTime());
  });

  it('does not disturb the user document otherwise', async () => {
    const before = await User.findById(userId).lean();
    touchLastSeen(userId.toString());
    await settle();
    const after = await User.findById(userId).lean();

    expect(after!.role).toBe(before!.role);
    expect(after!.email).toBe(before!.email);
    expect(String(after!.instituteId)).toBe(String(before!.instituteId));
  });
});
