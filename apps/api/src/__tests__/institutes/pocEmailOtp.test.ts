/**
 * M2/MD10 — institute enrollment form's point-of-contact email OTP (unauthenticated,
 * token-scoped). Mirrors institutes/pocMobileOtp.test.ts's shape for the email sibling.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { Institute } from '../../models/Institute';
import { InstitutePocEmailOtpVerification } from '../../models/InstitutePocEmailOtpVerification';
import { invalidateInstituteCache } from '../../services/instituteService';
import { logger } from '../../utils/logger';
import { MAX_OTP_SENDS } from '../../utils/pocOtpPolicy';

function extractLoggedCode(spy: jest.SpyInstance): string {
  // The log-only email adapter logs the rendered body (which embeds the 6-digit code) at info
  // level — not debug, which production's default LOG_LEVEL silently drops (this regressed
  // once already: an admin testing against production with no RESEND_API_KEY had no way to
  // read the code at all).
  const call = spy.mock.calls.find(([msg]) => typeof msg === 'string' && msg.includes('[log-only email body]'));
  const match = (call?.[0] as string)?.match(/(\d{6})/);
  if (!match) throw new Error('No log-only email body log line captured');
  return match[1];
}

describe('Institute enrollment — point-of-contact email OTP (log-only)', () => {
  const app = createApp();
  let token: string;
  let instituteId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    token = `poc-email-otp-${Date.now()}`;
    const institute = await Institute.create({ name: 'POC Email OTP Test University', status: 'pending', enrollmentToken: token });
    instituteId = institute._id;
    invalidateInstituteCache();
  });

  afterEach(async () => {
    await InstitutePocEmailOtpVerification.deleteMany({});
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
  });

  it('404s on an invalid token', async () => {
    const res = await request(app).post('/api/v1/institutes/onboarding/does-not-exist/email/send').send({ email: 'poc@example.com' });
    expect(res.status).toBe(404);
  });

  it('rejects a malformed email', async () => {
    const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/send`).send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('send + verify succeeds end-to-end, log-only, and sets pointOfContact.email/emailVerified', async () => {
    const infoSpy = jest.spyOn(logger, 'info');
    const email = `poc-${Date.now()}@example.com`;

    const sendRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/send`).send({ email });
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.data.sent).toBe(true);
    expect(sendRes.body.data.loggedOnly).toBe(true);
    expect(sendRes.body.data.sendCount).toBe(1);
    expect(sendRes.body.data.resendAfterSeconds).toBe(30);

    const code = extractLoggedCode(infoSpy);
    infoSpy.mockRestore();

    const badRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/verify`).send({ code: '000000' });
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('INCORRECT_CODE');

    const verifyRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/verify`).send({ code });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verified).toBe(true);

    const institute = await Institute.findById(instituteId).lean();
    expect(institute?.pointOfContact?.emailVerified).toBe(true);
    expect(institute?.pointOfContact?.email).toBe(email);

    const getRes = await request(app).get(`/api/v1/institutes/onboarding/${token}`);
    expect(getRes.body.data.pointOfContactEmailVerified).toBe(true);
  });

  it('too many wrong attempts locks verification and blocks resend for the same address', async () => {
    const email = `poc-${Date.now()}@example.com`;
    await request(app).post(`/api/v1/institutes/onboarding/${token}/email/send`).send({ email });

    for (let i = 0; i < 4; i++) {
      const bad = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/verify`).send({ code: '000000' });
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe('INCORRECT_CODE');
    }
    const locked = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/verify`).send({ code: '000000' });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(locked.body.error.retryAfterSeconds).toBeGreaterThan(0);

    const resend = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/send`).send({ email });
    expect(resend.status).toBe(429);
    expect(resend.body.error.code).toBe('VERIFY_LOCKED');
    expect(resend.body.error.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('allows a fresh send when the email address changes after limits were hit', async () => {
    const email = `poc-${Date.now()}@example.com`;
    const otherEmail = `poc-other-${Date.now()}@example.com`;

    await InstitutePocEmailOtpVerification.create({
      instituteId,
      email,
      codeHash: 'hash',
      codeSalt: 'salt',
      attempts: 0,
      sendCount: MAX_OTP_SENDS,
      lastSentAt: new Date(Date.now() - 120_000),
      expiresAt: new Date(Date.now() + 600_000),
    });

    const blocked = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/send`).send({ email });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_SENDS');

    const fresh = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/send`).send({ email: otherEmail });
    expect(fresh.status).toBe(200);
    expect(fresh.body.data.sendCount).toBe(1);
  });

  it('verifying with no code requested yet is rejected', async () => {
    const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/verify`).send({ code: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_OTP_PENDING');
  });
});
