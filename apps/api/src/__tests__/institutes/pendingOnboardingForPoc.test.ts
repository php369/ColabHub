/**
 * findPendingInstitutionOnboardingForPoc — drives the "your request is in review"
 * message the OAuth routes show when the point of contact of a submitted-but-not-
 * yet-provisioned Institution-tier onboarding request signs in via Google (before
 * a real institute-admin User exists). Browser-reproducing that screen needs a
 * controlled POC Google account, so these assertions are the coverage substitute.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { findPendingInstitutionOnboardingForPoc } from '../../services/instituteService';

describe('findPendingInstitutionOnboardingForPoc', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Institute.deleteMany({});
  });

  const baseRow = (over: Record<string, unknown> = {}) => ({
    name: 'Review-Window University',
    status: 'pending',
    enrollmentToken: `pend-onb-${Date.now()}-${Math.random()}`,
    requestedTier: 'institution',
    submittedAt: new Date(),
    pointOfContact: { name: 'Dr. POC', email: 'Poc@Uni.Edu', emailVerified: true },
    ...over,
  });

  it('matches a submitted Institution-tier request case-insensitively by POC email', async () => {
    await Institute.create(baseRow());

    const result = await findPendingInstitutionOnboardingForPoc('poc@uni.edu');
    expect(result).not.toBeNull();
    expect(result?.instituteName).toBe('Review-Window University');
    expect(result?.paymentLinkSent).toBe(false);
  });

  it('reports paymentLinkSent once the deal has been priced (adminSetPrice stamped)', async () => {
    await Institute.create(baseRow({ adminSetPrice: 4_500_00 }));

    const result = await findPendingInstitutionOnboardingForPoc('poc@uni.edu');
    expect(result?.paymentLinkSent).toBe(true);
  });

  it('returns null for a Standard-tier request or one that was never submitted', async () => {
    await Institute.create(baseRow({ requestedTier: 'standard', enrollmentToken: `std-${Date.now()}` }));
    await Institute.create(baseRow({
      submittedAt: undefined,
      pointOfContact: { name: 'Dr. POC', email: 'draft@uni.edu', emailVerified: false },
      enrollmentToken: `draft-${Date.now()}`,
    }));

    expect(await findPendingInstitutionOnboardingForPoc('poc@uni.edu')).toBeNull();
    expect(await findPendingInstitutionOnboardingForPoc('draft@uni.edu')).toBeNull();
  });

  it('returns null once the institute has been provisioned (status no longer pending)', async () => {
    await Institute.create(baseRow({ status: 'active' }));

    expect(await findPendingInstitutionOnboardingForPoc('poc@uni.edu')).toBeNull();
  });
});
