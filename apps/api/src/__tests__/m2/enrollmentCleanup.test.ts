/**
 * M2 database hygiene: the abandoned-enrollment purge job.
 *
 * /enroll is public and creates an Institute row per visitor before they type anything, so
 * abandoned clicks and bot traffic would accumulate without bound. These tests pin the
 * eligibility rules — most importantly the ones that must NEVER match, since a false positive
 * here silently deletes a real prospect or a paying customer.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { Institute } from '../../models/Institute';
import { InstitutePocEmailOtpVerification } from '../../models/InstitutePocEmailOtpVerification';
import { invalidateInstituteCache } from '../../services/instituteService';
import {
  purgeAbandonedEnrollments,
  ABANDONED_ENROLLMENT_RETENTION_DAYS,
} from '../../services/enrollmentCleanupService';

const RETENTION_MS = ABANDONED_ENROLLMENT_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const wellPast = () => new Date(Date.now() - RETENTION_MS - 60_000);
const recent = () => new Date(Date.now() - 60_000);

/** createdAt is managed by `timestamps: true`, so it needs a direct write to backdate. */
async function createInstitute(overrides: Record<string, unknown>, createdAt: Date) {
  const institute = await Institute.create({
    name: '(unnamed enrollment)',
    status: 'pending',
    timezone: 'Asia/Kolkata',
    requireDnsVerification: true,
    ...overrides,
  } as any);
  await Institute.collection.updateOne({ _id: institute._id }, { $set: { createdAt } });
  return institute;
}

describe('M2 — abandoned enrollment purge', () => {
  const tracked: mongoose.Types.ObjectId[] = [];

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  afterEach(async () => {
    if (tracked.length) {
      await Institute.deleteMany({ _id: { $in: tracked } });
      tracked.length = 0;
    }
    invalidateInstituteCache();
  });

  it('deletes a never-submitted self-serve row past the retention window', async () => {
    const stale = await createInstitute({ requestedTier: 'standard', enrollmentToken: `cleanup-stale-${Date.now()}` }, wellPast());
    tracked.push(stale._id);

    const result = await purgeAbandonedEnrollments();

    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect(await Institute.findById(stale._id)).toBeNull();
  });

  it('keeps a self-serve row that is still inside the retention window', async () => {
    const fresh = await createInstitute({ requestedTier: 'standard', enrollmentToken: `cleanup-fresh-${Date.now()}` }, recent());
    tracked.push(fresh._id);

    await purgeAbandonedEnrollments();

    expect(await Institute.findById(fresh._id)).not.toBeNull();
  });

  it('NEVER deletes a submitted row — an abandoned checkout is a real lead the owner must keep seeing', async () => {
    const submitted = await createInstitute(
      {
        name: 'Submitted But Unpaid University',
        requestedTier: 'standard',
        enrollmentToken: `cleanup-submitted-${Date.now()}`,
        emailDomains: [`cleanup-submitted-${Date.now()}.example`],
        submittedAt: new Date(),
      },
      wellPast()
    );
    tracked.push(submitted._id);

    await purgeAbandonedEnrollments();

    expect(await Institute.findById(submitted._id)).not.toBeNull();
  });

  it('NEVER deletes an admin-generated link, however old (no requestedTier)', async () => {
    const adminLink = await createInstitute(
      { name: 'Admin Generated University', enrollmentToken: `cleanup-admin-${Date.now()}` },
      wellPast()
    );
    tracked.push(adminLink._id);

    await purgeAbandonedEnrollments();

    expect(await Institute.findById(adminLink._id)).not.toBeNull();
  });

  it('NEVER deletes a row that has paid (accessState set) or has a subscription anchored to it', async () => {
    const paid = await createInstitute(
      { requestedTier: 'standard', enrollmentToken: `cleanup-paid-${Date.now()}`, accessState: 'frozen-pending-dns' },
      wellPast()
    );
    const subscribed = await createInstitute(
      { requestedTier: 'standard', enrollmentToken: `cleanup-sub-${Date.now()}`, razorpaySubscriptionId: 'sub_cleanup_test' },
      wellPast()
    );
    tracked.push(paid._id, subscribed._id);

    await purgeAbandonedEnrollments();

    expect(await Institute.findById(paid._id)).not.toBeNull();
    expect(await Institute.findById(subscribed._id)).not.toBeNull();
  });

  it('also removes OTP verifications keyed to a purged row, so nothing dangles', async () => {
    const stale = await createInstitute({ requestedTier: 'standard', enrollmentToken: `cleanup-otp-${Date.now()}` }, wellPast());
    tracked.push(stale._id);
    await InstitutePocEmailOtpVerification.create({
      instituteId: stale._id,
      email: 'poc@cleanup-otp.example',
      codeHash: 'hash',
      codeSalt: 'salt',
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    await purgeAbandonedEnrollments();

    expect(await InstitutePocEmailOtpVerification.findOne({ instituteId: stale._id })).toBeNull();
  });
});

describe('M2 — the internal placeholder name never reaches the client', () => {
  const app = createApp();
  let instituteId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  afterEach(async () => {
    if (instituteId) await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
  });

  it('GET /onboarding/:token withholds the placeholder, so no visitor ever sees "(unnamed enrollment)"', async () => {
    const startRes = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'standard' });
    expect(startRes.status).toBe(201);
    const token = startRes.body.data.token as string;

    const institute = await Institute.findOne({ enrollmentToken: token });
    instituteId = institute!._id;
    // The row itself still carries it — `name` is schema-required, so something must fill it.
    expect(institute!.name).toBe('(unnamed enrollment)');

    const getRes = await request(app).get(`/api/v1/institutes/onboarding/${token}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.name).toBeUndefined();
  });

  it('still returns a real name for an admin-generated link (the misdirected-link sanity check)', async () => {
    const institute = await Institute.create({
      name: 'Real Named University',
      status: 'pending',
      timezone: 'Asia/Kolkata',
      requireDnsVerification: false,
      enrollmentToken: `placeholder-admin-${Date.now()}`,
    });
    instituteId = institute._id;

    const getRes = await request(app).get(`/api/v1/institutes/onboarding/${institute.enrollmentToken}`);
    expect(getRes.body.data.name).toBe('Real Named University');
  });
});
