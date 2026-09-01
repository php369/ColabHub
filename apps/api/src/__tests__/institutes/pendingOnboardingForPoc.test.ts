/**
 * findPendingOnboardingForPoc — drives the "your request is in review" screen the OAuth routes
 * show when the exact point of contact of a submitted-but-not-yet-provisioned onboarding
 * request signs in via Google (before a real institute-admin User exists). Browser-reproducing
 * that screen needs a controlled POC Google account, so these assertions are the coverage
 * substitute.
 *
 * NOTE: this suite must not disturb the global seed Institute ("Test University") that
 * globalSetup.ts creates for getSoleInstitute()'s fallback — it only ever deletes the rows it
 * creates itself (tracked by _id), never `Institute.deleteMany({})`.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { findPendingOnboardingForPoc } from '../../services/instituteService';

describe('findPendingOnboardingForPoc', () => {
  const created: mongoose.Types.ObjectId[] = [];

  const makeInstitute = async (over: Record<string, unknown> = {}) => {
    const doc = await Institute.create({
      name: 'Review-Window University',
      status: 'pending',
      enrollmentToken: `pend-onb-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      requestedTier: 'institution',
      submittedAt: new Date(),
      emailDomains: [],
      pointOfContact: { name: 'Dr. POC', email: 'Poc@Uni.Edu', emailVerified: true },
      ...over,
    });
    created.push(doc._id);
    return doc;
  };

  beforeAll(async () => {
    await connectDatabase();
  });

  afterEach(async () => {
    if (created.length) {
      await Institute.deleteMany({ _id: { $in: created.splice(0) } });
    }
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('matches a submitted Institution-tier request by the exact POC address (case-insensitively)', async () => {
    await makeInstitute();

    const result = await findPendingOnboardingForPoc('poc@uni.edu');
    expect(result).not.toBeNull();
    expect(result?.instituteName).toBe('Review-Window University');
    expect(result?.requestedTier).toBe('institution');
    expect(result?.paymentLinkSent).toBe(false);
  });

  it('matches a submitted Standard-tier request too', async () => {
    await makeInstitute({ requestedTier: 'standard' });

    const result = await findPendingOnboardingForPoc('poc@uni.edu');
    expect(result?.requestedTier).toBe('standard');
    expect(result?.paymentLinkSent).toBe(false);
  });

  it('does NOT match a colleague at the same email domain — only the exact POC address', async () => {
    await makeInstitute();

    expect(await findPendingOnboardingForPoc('registrar@uni.edu')).toBeNull();
    expect(await findPendingOnboardingForPoc('poc@uni.edu')).not.toBeNull();
  });

  it('reports paymentLinkSent once an Institution deal has been priced (adminSetPrice stamped)', async () => {
    await makeInstitute({ adminSetPrice: 4_500_00 });

    expect((await findPendingOnboardingForPoc('poc@uni.edu'))?.paymentLinkSent).toBe(true);
  });

  it('never reports paymentLinkSent for Standard, even if adminSetPrice somehow got set', async () => {
    await makeInstitute({ requestedTier: 'standard', adminSetPrice: 999_00 });

    expect((await findPendingOnboardingForPoc('poc@uni.edu'))?.paymentLinkSent).toBe(false);
  });

  it('returns null when the request was never submitted', async () => {
    await makeInstitute({ submittedAt: undefined });

    expect(await findPendingOnboardingForPoc('poc@uni.edu')).toBeNull();
  });

  it('is not shadowed by an earlier abandoned draft for the same POC', async () => {
    // An older row the same person started and never submitted must not win the findOne and
    // suppress the real, submitted one.
    await makeInstitute({ submittedAt: undefined });
    await makeInstitute();

    const result = await findPendingOnboardingForPoc('poc@uni.edu');
    expect(result).not.toBeNull();
    expect(result?.instituteName).toBe('Review-Window University');
  });

  it('returns null once the institute has been provisioned (status no longer pending)', async () => {
    await makeInstitute({ status: 'active' });

    expect(await findPendingOnboardingForPoc('poc@uni.edu')).toBeNull();
  });

  it('returns null for a legacy admin-generated link with no requestedTier', async () => {
    await makeInstitute({ requestedTier: undefined });

    expect(await findPendingOnboardingForPoc('poc@uni.edu')).toBeNull();
  });

  it('tolerates junk input without throwing', async () => {
    expect(await findPendingOnboardingForPoc('')).toBeNull();
    expect(await findPendingOnboardingForPoc('not-an-email')).toBeNull();
    expect(await findPendingOnboardingForPoc('  ')).toBeNull();
  });
});
