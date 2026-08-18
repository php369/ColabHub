import request from 'supertest';
import type { Express } from 'express';
import { logger } from '../../utils/logger';
import { config } from '../../config/environment';

function extractLoggedSmsCode(spy: jest.SpyInstance): string {
  const call = spy.mock.calls.find(([msg]) => typeof msg === 'string' && msg.includes('[log-only SMS OTP]'));
  const match = (call?.[0] as string)?.match(/code=(\d{6})/);
  if (!match) throw new Error('No log-only SMS OTP log line captured');
  return match[1];
}

function extractLoggedEmailCode(spy: jest.SpyInstance): string {
  const call = spy.mock.calls.find(([msg]) => typeof msg === 'string' && msg.includes('[log-only email body]'));
  const match = (call?.[0] as string)?.match(/(\d{6})/);
  if (!match) throw new Error('No log-only email body log line captured');
  return match[1];
}

/** Completes institute POC email OTP in log-only test mode. */
export async function verifyInstitutePocEmailInTests(app: Express, token: string, email: string): Promise<void> {
  const infoSpy = jest.spyOn(logger, 'info');
  const sendRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/send`).send({ email });
  if (sendRes.status !== 200) {
    infoSpy.mockRestore();
    throw new Error(`POC email send failed: ${sendRes.status} ${JSON.stringify(sendRes.body)}`);
  }
  const code = extractLoggedEmailCode(infoSpy);
  infoSpy.mockRestore();
  const verifyRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/verify`).send({ code });
  if (verifyRes.status !== 200) {
    throw new Error(`POC email verify failed: ${verifyRes.status} ${JSON.stringify(verifyRes.body)}`);
  }
}

/** Completes institute POC SMS OTP when MSG91 credentials are present (log-only in tests). */
export async function verifyInstitutePocMobileInTests(app: Express, token: string, phone: string): Promise<void> {
  (config as any).MSG91_AUTH_KEY = 'test-auth-key';
  const logSpy = jest.spyOn(logger, 'info');
  const sendRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/send`).send({ phone });
  if (sendRes.status !== 200) {
    logSpy.mockRestore();
    throw new Error(`POC mobile send failed: ${sendRes.status} ${JSON.stringify(sendRes.body)}`);
  }
  const code = extractLoggedSmsCode(logSpy);
  logSpy.mockRestore();
  const verifyRes = await request(app).post(`/api/v1/institutes/onboarding/${token}/mobile/verify`).send({ code });
  if (verifyRes.status !== 200) {
    throw new Error(`POC mobile verify failed: ${verifyRes.status} ${JSON.stringify(verifyRes.body)}`);
  }
}

/** Email always; mobile when the SMS route is available in this environment. */
export async function verifyInstitutePocContactInTests(
  app: Express,
  token: string,
  email: string,
  phone: string,
): Promise<void> {
  await verifyInstitutePocEmailInTests(app, token, email);
  await verifyInstitutePocMobileInTests(app, token, phone);
}
