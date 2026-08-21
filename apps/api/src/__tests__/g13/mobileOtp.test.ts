/**
 * G13 — SMS OTP mobile verification, MSG91-backed (docs/plan/GENERALIZATION_PLAN.md).
 * Exercises the log-only flow end-to-end (verification criterion #1: "OTP
 * 'sends' (logged, not delivered), verification flow completable in a
 * dev/staging mode explicitly marked as such") — nothing here talks to MSG91.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { config } from '../../config/environment';
import { User, IUser } from '../../models/User';
import { Institute } from '../../models/Institute';
import { SystemConfig } from '../../models/SystemConfig';
import { MobileOtpVerification, MAX_ATTEMPTS } from '../../models/MobileOtpVerification';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { requestMobileOtp, verifyMobileOtp, MobileOtpError } from '../../services/mobileOtpService';
import { logger } from '../../utils/logger';

/** The log-only adapter logs `to=<phone> code=<6-digit>` — pull the code back out
 * of the spied log line rather than the DB (codeHash is one-way by design). */
function extractLoggedCode(spy: jest.SpyInstance): string {
  const call = spy.mock.calls.find(([msg]) => typeof msg === 'string' && msg.includes('[log-only SMS OTP]'));
  const match = (call?.[0] as string)?.match(/code=(\d{6})/);
  if (!match) throw new Error('No log-only OTP log line captured');
  return match[1];
}

describe('G13 — mobile OTP service (log-only)', () => {
  let instituteId: mongoose.Types.ObjectId;
  let domain: string;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    domain = `g13-${Date.now()}.example`;
    const institute = await Institute.create({
      name: 'G13 Test University', status: 'active', emailDomains: [domain],
      timezone: 'Asia/Kolkata', mobileCountryCode: '+91',
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [domain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId });
    await MobileOtpVerification.deleteMany({});
    await SystemConfig.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
  });

  async function makeUser(overrides: Partial<{ mobileNumber: string }> = {}): Promise<IUser> {
    return User.create({
      name: 'G13 Test User', email: `g13-user-${Date.now()}@${domain}`,
      googleId: `g-g13-${Date.now()}`, role: 'student', instituteId,
      mobileNumber: overrides.mobileNumber ?? '9876543210',
    });
  }

  it('send -> verify happy path: code logged, then accepted, User.mobileVerified flips true', async () => {
    const user = await makeUser();
    const logSpy = jest.spyOn(logger, 'info');

    const sendResult = await requestMobileOtp(user);
    expect(sendResult.loggedOnly).toBe(true);

    const record = await MobileOtpVerification.findOne({ userId: user._id });
    expect(record?.phoneE164).toBe('+919876543210');

    const code = extractLoggedCode(logSpy);
    await verifyMobileOtp(user, code);

    const reloaded = await User.findById(user._id);
    expect(reloaded?.mobileVerified).toBe(true);
    expect(reloaded?.mobileVerifiedAt).toBeInstanceOf(Date);
    expect(await MobileOtpVerification.findOne({ userId: user._id })).toBeNull();

    logSpy.mockRestore();
  });

  it('wrong code increments attempts and is rejected; correct code still works until the cap is hit', async () => {
    const user = await makeUser();
    const logSpy = jest.spyOn(logger, 'info');
    await requestMobileOtp(user);
    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();

    await expect(verifyMobileOtp(user, '000000')).rejects.toThrow(MobileOtpError);
    const afterOneMiss = await MobileOtpVerification.findOne({ userId: user._id });
    expect(afterOneMiss?.attempts).toBe(1);

    await verifyMobileOtp(user, code);
    const reloaded = await User.findById(user._id);
    expect(reloaded?.mobileVerified).toBe(true);
  });

  it('locks out after MAX_ATTEMPTS wrong guesses, even with the right code still pending', async () => {
    const user = await makeUser();
    const logSpy = jest.spyOn(logger, 'info');
    await requestMobileOtp(user);
    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();

    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await expect(verifyMobileOtp(user, '000000')).rejects.toThrow();
    }
    // The cap trips on this next call — even the correct code no longer verifies.
    await expect(verifyMobileOtp(user, code)).rejects.toThrow(/Too many incorrect attempts/);
    // The record is deliberately NOT deleted here (unlike the old behavior):
    // it also carries the resend ladder's sendCount/lastSentAt, and deleting
    // it on a bad-code lockout would let someone bypass the 6h resend lock
    // just by failing verification a few times. The lockout persists.
    await expect(verifyMobileOtp(user, code)).rejects.toThrow(/Too many incorrect attempts/);
  });

  it('changing mobileNumber via PATCH-style update resets mobileVerified (pre findOneAndUpdate hook)', async () => {
    const user = await makeUser();
    const logSpy = jest.spyOn(logger, 'info');
    await requestMobileOtp(user);
    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();
    await verifyMobileOtp(user, code);
    expect((await User.findById(user._id))?.mobileVerified).toBe(true);

    await User.findByIdAndUpdate(user._id, { $set: { mobileNumber: '9999999999' } });
    const afterNumberChange = await User.findById(user._id);
    expect(afterNumberChange?.mobileVerified).toBe(false);
    expect(afterNumberChange?.mobileVerifiedAt).toBeUndefined();
  });

  it('re-sending the SAME already-verified number (onboarding final-submit shape) does NOT reset mobileVerified', async () => {
    // Regression: UserOnboardingModal.handleSubmit's final PATCH /users/me
    // always includes mobileNumber in the payload, even when it was already
    // verified a step earlier and never changed — the reset hook must
    // compare against the stored value, not just check the key is present.
    const user = await makeUser();
    const logSpy = jest.spyOn(logger, 'info');
    await requestMobileOtp(user);
    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();
    await verifyMobileOtp(user, code);
    expect((await User.findById(user._id))?.mobileVerified).toBe(true);

    await User.findByIdAndUpdate(user._id, { $set: { mobileNumber: user.mobileNumber, firstName: 'Resubmitted' } });
    const afterResubmit = await User.findById(user._id);
    expect(afterResubmit?.mobileVerified).toBe(true);
    expect(afterResubmit?.mobileVerifiedAt).toBeInstanceOf(Date);
  });

  it('throws COUNTRY_CODE_NOT_CONFIGURED when the institute has no mobileCountryCode', async () => {
    const bareDomain = `g13-bare-${Date.now()}.example`;
    const bareInstitute = await Institute.create({
      name: 'G13 No Country Code University', status: 'active', emailDomains: [bareDomain], timezone: 'Asia/Kolkata',
    });
    await SystemConfig.create({ instituteId: bareInstitute._id, instituteName: bareInstitute.name, allowedEmailDomains: [bareDomain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(bareInstitute._id);
    const user = await User.create({
      name: 'G13 Bare User', email: `g13-bare-${Date.now()}@${bareDomain}`,
      googleId: `g-g13-bare-${Date.now()}`, role: 'student', instituteId: bareInstitute._id, mobileNumber: '9876543210',
    });

    await expect(requestMobileOtp(user)).rejects.toMatchObject({ code: 'COUNTRY_CODE_NOT_CONFIGURED' });

    await User.deleteOne({ _id: user._id });
    await SystemConfig.deleteOne({ instituteId: bareInstitute._id });
    await Institute.deleteOne({ _id: bareInstitute._id });
    invalidateInstituteCache();
    invalidateSystemConfigCache(bareInstitute._id);
  });
});

describe('G13 — mobile-verification routes', () => {
  const app = createApp();
  let instituteId: mongoose.Types.ObjectId;
  let domain: string;
  let originalAuthKey: string | undefined;
  let originalTemplateId: string | undefined;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    domain = `g13r-${Date.now()}.example`;
    const institute = await Institute.create({
      name: 'G13 Route Test University', status: 'active', emailDomains: [domain],
      timezone: 'Asia/Kolkata', mobileCountryCode: '+91',
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [domain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
    originalAuthKey = config.MSG91_AUTH_KEY;
    originalTemplateId = config.MSG91_TEMPLATE_ID;
  });

  afterEach(async () => {
    (config as any).MSG91_AUTH_KEY = originalAuthKey;
    (config as any).MSG91_TEMPLATE_ID = originalTemplateId;
    await User.deleteMany({ instituteId });
    await MobileOtpVerification.deleteMany({});
    await SystemConfig.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
  });

  async function studentToken(): Promise<{ token: string; user: IUser }> {
    const user = await User.create({
      name: 'G13 Route Student', email: `g13r-student-${Date.now()}@${domain}`,
      googleId: `g-g13r-${Date.now()}`, role: 'student', instituteId, mobileNumber: '9876543210',
    });
    const token = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: 'student' as any });
    return { token, user };
  }

  it('rejects an unauthenticated request', async () => {
    const res = await request(app).post('/api/v1/mobile-verification/send').send({});
    expect(res.status).toBe(401);
  });

  it('returns 503 when no MSG91 credentials are configured at all (default test env)', async () => {
    (config as any).MSG91_AUTH_KEY = undefined;
    const { token } = await studentToken();

    const res = await request(app).post('/api/v1/mobile-verification/send').set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('MOBILE_VERIFICATION_UNAVAILABLE');
  });

  it('send + verify succeeds end-to-end once credentials exist, still log-only without a template (criterion #1)', async () => {
    (config as any).MSG91_AUTH_KEY = 'test-auth-key';
    // Template intentionally left unset — real MSG91 send must NOT be attempted.
    const { token } = await studentToken();
    const logSpy = jest.spyOn(logger, 'info');

    const sendRes = await request(app).post('/api/v1/mobile-verification/send').set('Authorization', `Bearer ${token}`).send({});
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.data.loggedOnly).toBe(true);

    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();

    const badRes = await request(app).post('/api/v1/mobile-verification/verify').set('Authorization', `Bearer ${token}`).send({ code: '000000' });
    expect(badRes.status).toBe(400);

    const verifyRes = await request(app).post('/api/v1/mobile-verification/verify').set('Authorization', `Bearer ${token}`).send({ code });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verified).toBe(true);
  });

  it('PATCH /users/me refuses to complete onboarding (studentId set) while unverified, once the feature is active', async () => {
    (config as any).MSG91_AUTH_KEY = 'test-auth-key';
    (config as any).MSG91_TEMPLATE_ID = 'test-template-id';
    const { token } = await studentToken();

    const blockedRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ studentId: '12345678901' });
    expect(blockedRes.status).toBe(400);
    expect(blockedRes.body.error.code).toBe('MOBILE_NOT_VERIFIED');

    const logSpy = jest.spyOn(logger, 'info');
    await request(app).post('/api/v1/mobile-verification/send').set('Authorization', `Bearer ${token}`).send({});
    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();
    await request(app).post('/api/v1/mobile-verification/verify').set('Authorization', `Bearer ${token}`).send({ code });

    const allowedRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ studentId: '12345678901' });
    expect(allowedRes.status).toBe(200);
  });

  it('rejects a malformed code before touching the DB', async () => {
    (config as any).MSG91_AUTH_KEY = 'test-auth-key';
    const { token } = await studentToken();

    const res = await request(app).post('/api/v1/mobile-verification/verify').set('Authorization', `Bearer ${token}`).send({ code: 'abc' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('G13 — mobile OTP resend policy (30s/1m/2m/5m ladder, then 6h lock)', () => {
  let instituteId: mongoose.Types.ObjectId;
  let domain: string;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    domain = `g13-resend-${Date.now()}.example`;
    const institute = await Institute.create({
      name: 'G13 Resend Test University', status: 'active', emailDomains: [domain],
      timezone: 'Asia/Kolkata', mobileCountryCode: '+91',
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [domain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId });
    await MobileOtpVerification.deleteMany({});
    await SystemConfig.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId);
  });

  async function makeUser(): Promise<IUser> {
    return User.create({
      name: 'G13 Resend Test User', email: `g13-resend-user-${Date.now()}@${domain}`,
      googleId: `g-g13-resend-${Date.now()}`, role: 'student', instituteId,
      mobileNumber: '9876543210',
    });
  }

  it('a resend within the 30s cooldown is blocked and echoes attemptsLeft', async () => {
    const user = await makeUser();

    const first = await requestMobileOtp(user);
    expect(first.sendCount).toBe(1);
    expect(first.attemptsLeft).toBe(4);
    expect(first.resendAfterSeconds).toBe(30);

    await expect(requestMobileOtp(user)).rejects.toMatchObject({
      code: 'RESEND_COOLDOWN',
      attemptsLeft: 4,
    });
  });

  it('reaches the 6h lock tier after 5 sends, and the lock survives a wrong-code verify lockout (anti-bypass)', async () => {
    const user = await makeUser();
    const logSpy = jest.spyOn(logger, 'info');

    let last = await requestMobileOtp(user);
    for (let i = 2; i <= 5; i++) {
      // Fast-forward past whatever ladder cooldown applies — the resend
      // policy only cares about elapsed time since lastSentAt, not real
      // clock time, so backdating it is equivalent to waiting.
      await MobileOtpVerification.updateOne(
        { userId: user._id },
        { $set: { lastSentAt: new Date(Date.now() - 6 * 60 * 60 * 1000) } },
      );
      last = await requestMobileOtp(user);
      expect(last.sendCount).toBe(i);
    }
    expect(last.attemptsLeft).toBe(0);

    // The 6th send, requested immediately, falls into the 6h lock tier.
    await expect(requestMobileOtp(user)).rejects.toMatchObject({ code: 'RESEND_LOCKED', attemptsLeft: 0 });

    // Fail verification repeatedly — this must NOT clear the lock. (The old
    // deleteOne-on-lockout behavior would have wiped sendCount/lastSentAt
    // here, silently resetting the ladder.)
    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await expect(verifyMobileOtp(user, '000000')).rejects.toThrow();
    }
    await expect(verifyMobileOtp(user, code)).rejects.toThrow(/Too many incorrect attempts/);

    // Still locked — the resend ladder state survived the verify lockout.
    await expect(requestMobileOtp(user)).rejects.toMatchObject({ code: 'RESEND_LOCKED' });
  });

  it('an expired code does not reset the resend ladder (anti-bypass)', async () => {
    const user = await makeUser();
    await requestMobileOtp(user);

    // Simulate the 10-minute code TTL elapsing without touching
    // lastSentAt/sendCount, which the resend cooldown depends on.
    await MobileOtpVerification.updateOne({ userId: user._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(verifyMobileOtp(user, '000000')).rejects.toThrow(/expired/i);

    const record = await MobileOtpVerification.findOne({ userId: user._id });
    expect(record?.sendCount).toBe(1);
    expect(record?.lastSentAt).toBeInstanceOf(Date);

    // The 30s cooldown from the original send is still in effect — proof
    // the ladder state survived the expired-code verify call.
    await expect(requestMobileOtp(user)).rejects.toMatchObject({ code: 'RESEND_COOLDOWN' });
  });
});
