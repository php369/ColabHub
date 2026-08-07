/**
 * Institute enrollment form — point-of-contact WhatsApp OTP (unauthenticated,
 * token-scoped). Mirrors g13/mobileOtp.test.ts's route-level shape for the
 * authenticated flow; this is the public-form counterpart.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { config } from '../../config/environment';
import { Institute } from '../../models/Institute';
import { InstitutePocOtpVerification } from '../../models/InstitutePocOtpVerification';
import { invalidateInstituteCache } from '../../services/instituteService';
import { logger } from '../../utils/logger';

function extractLoggedCode(spy: jest.SpyInstance): string {
  const call = spy.mock.calls.find(([msg]) => typeof msg === 'string' && msg.includes('[log-only WhatsApp OTP]'));
  const match = (call?.[0] as string)?.match(/code=(\d{6})/);
  if (!match) throw new Error('No log-only OTP log line captured');
  return match[1];
}

describe('Institute enrollment — point-of-contact mobile OTP (log-only)', () => {
  const app = createApp();
  let token: string;
  let instituteId: mongoose.Types.ObjectId;
  let originalAccessToken: string | undefined;
  let originalPhoneId: string | undefined;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    token = `poc-otp-${Date.now()}`;
    const institute = await Institute.create({ name: 'POC OTP Test University', status: 'pending', enrollmentToken: token });
    instituteId = institute._id;
    invalidateInstituteCache();
    originalAccessToken = config.WHATSAPP_ACCESS_TOKEN;
    originalPhoneId = config.WHATSAPP_PHONE_NUMBER_ID;
  });

  afterEach(async () => {
    (config as any).WHATSAPP_ACCESS_TOKEN = originalAccessToken;
    (config as any).WHATSAPP_PHONE_NUMBER_ID = originalPhoneId;
    await InstitutePocOtpVerification.deleteMany({});
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
  });

  it('returns 503 when no WhatsApp credentials are configured', async () => {
    (config as any).WHATSAPP_ACCESS_TOKEN = undefined;
    (config as any).WHATSAPP_PHONE_NUMBER_ID = undefined;

    const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/send`).send({ phone: '9876543210' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('MOBILE_VERIFICATION_UNAVAILABLE');
  });

  it('404s on an invalid token', async () => {
    (config as any).WHATSAPP_ACCESS_TOKEN = 'test-token';
    (config as any).WHATSAPP_PHONE_NUMBER_ID = 'test-phone-id';

    const res = await request(app).post('/api/v1/institutes/onboarding/does-not-exist/mobile/send').send({ phone: '9876543210' });
    expect(res.status).toBe(404);
  });

  it('rejects a malformed phone number', async () => {
    (config as any).WHATSAPP_ACCESS_TOKEN = 'test-token';
    (config as any).WHATSAPP_PHONE_NUMBER_ID = 'test-phone-id';

    const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/send`).send({ phone: '123' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('send + verify succeeds end-to-end, log-only without a template, and sets pointOfContact.phoneVerified', async () => {
    (config as any).WHATSAPP_ACCESS_TOKEN = 'test-token';
    (config as any).WHATSAPP_PHONE_NUMBER_ID = 'test-phone-id';
    const logSpy = jest.spyOn(logger, 'info');

    const sendRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/send`).send({ phone: '9876543210' });
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.data.loggedOnly).toBe(true);

    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();

    const badRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/verify`).send({ code: '000000' });
    expect(badRes.status).toBe(400);

    const verifyRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/verify`).send({ code });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verified).toBe(true);

    const institute = await Institute.findById(instituteId).lean();
    expect(institute?.pointOfContact?.phoneVerified).toBe(true);
    expect(institute?.pointOfContact?.phone).toBe('+919876543210');
  });

  it('phoneVerified survives the full submit — verify OTP, then submit with the same E.164 phone', async () => {
    (config as any).WHATSAPP_ACCESS_TOKEN = 'test-token';
    (config as any).WHATSAPP_PHONE_NUMBER_ID = 'test-phone-id';
    const logSpy = jest.spyOn(logger, 'info');

    await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/send`).send({ phone: '9876543210' });
    const code = extractLoggedCode(logSpy);
    logSpy.mockRestore();
    await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/verify`).send({ code });

    const submitRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send({
      name: 'POC OTP Test University',
      shortName: 'POCU',
      website: 'https://pocotp-test.edu',
      emailDomains: ['pocotp-test.edu'],
      expectedStudentCount: { min: 100, max: 500 },
      expectedFacultyCount: { min: 10, max: 50 },
      pointOfContact: { name: 'Test Contact', email: 'contact@pocotp-test.edu', phone: '+919876543210' },
      studentIdFormat: { mask: 'AP###', example: 'AP123' },
      facultyIdFormat: { mask: 'FAC###', example: 'FAC123' },
      timezone: 'Asia/Kolkata',
      mobileCountryCode: '+91',
    });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.submitted).toBe(true);

    const institute = await Institute.findById(instituteId).lean();
    expect(institute?.pointOfContact?.phoneVerified).toBe(true);
    expect(institute?.pointOfContact?.phone).toBe('+919876543210');
  });

  it('GET /onboarding/:token reports mobileVerificationEnabled based on server credentials', async () => {
    (config as any).WHATSAPP_ACCESS_TOKEN = undefined;
    (config as any).WHATSAPP_PHONE_NUMBER_ID = undefined;
    const disabledRes = await request(app).get(`/api/v1/institutes/onboarding/${token}`);
    expect(disabledRes.body.data.mobileVerificationEnabled).toBe(false);

    (config as any).WHATSAPP_ACCESS_TOKEN = 'test-token';
    (config as any).WHATSAPP_PHONE_NUMBER_ID = 'test-phone-id';
    const enabledRes = await request(app).get(`/api/v1/institutes/onboarding/${token}`);
    expect(enabledRes.body.data.mobileVerificationEnabled).toBe(true);
  });
});
