import crypto from 'crypto';
import { IUser } from '../models/User';
import { MobileOtpVerification, MAX_ATTEMPTS, OTP_TTL_MINUTES } from '../models/MobileOtpVerification';
import { getInstituteByIdCached } from './instituteService';
import { getSmsOtpAdapter } from './smsOtpAdapter';
import { audit } from './auditService';
import { CustomError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';
import { LOCK_DURATION_MS, attemptsLeft as computeAttemptsLeft, resendCooldownMs } from '../utils/mobileOtpResendPolicy';
import { assertMobileOtpSendAllowed, nextSendCount, MobileOtpSendPolicyError } from './mobileOtpSendPolicy';
import type { Request } from 'express';

export class MobileOtpError extends CustomError {
  public readonly retryAfterSeconds?: number;
  public readonly attemptsLeft?: number;

  constructor(code: string, message: string, statusCode = 400, retryAfterSeconds?: number, attemptsLeft?: number) {
    super(message, statusCode, code);
    this.retryAfterSeconds = retryAfterSeconds;
    this.attemptsLeft = attemptsLeft;
  }
}

function hashCode(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function generateCode(): string {
  // 000000-999999, zero-padded — crypto.randomInt avoids Math.random()'s
  // non-cryptographic bias for something guessable-by-brute-force otherwise.
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** Resolves the E.164 address a code would be sent to, without sending — used to
 * fail fast (missing country code, malformed number) before generating/storing a code.
 *
 * Institute users take the country code from their tenant config (G13 — not
 * user-overridable, so `countryCodeOverride` is ignored for them). The global
 * admin (GD8) belongs to no institute and supplies its own `+NN` code per
 * request instead — there is nowhere tenant-scoped to read it from. */
export async function resolvePhoneE164(user: IUser, countryCodeOverride?: string): Promise<string> {
  if (!user.mobileNumber || !/^\d{10}$/.test(user.mobileNumber)) {
    throw new MobileOtpError('MOBILE_NUMBER_REQUIRED', 'A valid 10-digit mobile number is required first');
  }
  const institute = user.instituteId ? await getInstituteByIdCached(user.instituteId.toString()) : null;
  const adminOverride =
    user.role === 'admin' && countryCodeOverride && /^\+\d{1,4}$/.test(countryCodeOverride)
      ? countryCodeOverride
      : undefined;
  const countryCode = institute?.mobileCountryCode ?? adminOverride;
  if (!countryCode) {
    throw new MobileOtpError(
      'COUNTRY_CODE_NOT_CONFIGURED',
      institute
        ? "Your institute hasn't configured a mobile country code yet — contact an admin"
        : 'Select a country code for your mobile number first',
    );
  }
  return `${countryCode}${user.mobileNumber}`;
}

export async function requestMobileOtp(user: IUser, req?: Request, countryCodeOverride?: string): Promise<{ loggedOnly: boolean; sendCount: number; attemptsLeft: number; resendAfterSeconds: number }> {
  const phoneE164 = await resolvePhoneE164(user, countryCodeOverride);

  const existing = await MobileOtpVerification.findOne({ userId: user._id }).lean();
  try {
    assertMobileOtpSendAllowed(existing);
  } catch (error) {
    if (error instanceof MobileOtpSendPolicyError) {
      throw new MobileOtpError(error.code, error.message, error.statusCode, error.retryAfterSeconds, error.attemptsLeft);
    }
    throw error;
  }

  const code = generateCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const lastSentAt = new Date();
  const expiresAt = new Date(lastSentAt.getTime() + OTP_TTL_MINUTES * 60 * 1000);
  const sendCount = nextSendCount(existing);
  // Comfortably outlasts the longest possible resend lock so the ladder
  // state (sendCount/lastSentAt) survives until it's actually stale.
  const cleanupAt = new Date(lastSentAt.getTime() + LOCK_DURATION_MS + OTP_TTL_MINUTES * 60 * 1000);

  // Send first so a MSG91 rejection does not leave a hash for a code that
  // never went out. One active record per user (unique index on userId) —
  // a resend replaces the previous code/attempt count rather than stacking.
  const result = await getSmsOtpAdapter().sendOtp(phoneE164, code).catch((error) => {
    logger.error('SMS OTP send failed:', error);
    throw new MobileOtpError('SEND_FAILED', 'Could not send the verification code — try again shortly', 502);
  });

  await MobileOtpVerification.findOneAndUpdate(
    { userId: user._id },
    { phoneE164, codeHash: hashCode(code, salt), codeSalt: salt, attempts: 0, sendCount, lastSentAt, expiresAt, cleanupAt },
    { upsert: true, setDefaultsOnInsert: true },
  );

  await audit({
    req,
    actor: { userId: user._id, email: user.email, role: user.role },
    action: 'user.mobile-verify-request',
    entity: 'User',
    entityId: user._id,
    after: { phoneE164, loggedOnly: result.loggedOnly, sendCount },
  });

  return {
    loggedOnly: result.loggedOnly,
    sendCount,
    attemptsLeft: computeAttemptsLeft(sendCount),
    resendAfterSeconds: Math.ceil(resendCooldownMs(sendCount) / 1000),
  };
}

export async function verifyMobileOtp(user: IUser, submittedCode: string, req?: Request): Promise<void> {
  const record = await MobileOtpVerification.findOne({ userId: user._id });
  if (!record) {
    throw new MobileOtpError('NO_OTP_PENDING', 'Request a code first');
  }
  // Deliberately not deleted on expiry/lockout below: the record also carries
  // sendCount/lastSentAt for the resend ladder, and deleting it here would
  // let someone bypass the 6h lock just by waiting out the (much shorter)
  // 10-minute code expiry and calling verify once. It's overwritten on the
  // next legitimate resend (findOneAndUpdate upsert) and otherwise self-cleans
  // via the cleanupAt TTL once the lock window has long passed.
  if (record.expiresAt.getTime() < Date.now()) {
    throw new MobileOtpError('OTP_EXPIRED', 'That code expired — request a new one');
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    throw new MobileOtpError('TOO_MANY_ATTEMPTS', 'Too many incorrect attempts — request a new code', 429);
  }

  const submittedHash = hashCode(submittedCode.trim(), record.codeSalt);
  if (submittedHash !== record.codeHash) {
    record.attempts += 1;
    await record.save();
    throw new MobileOtpError('INCORRECT_CODE', 'Incorrect code');
  }

  await record.deleteOne();

  const before = { mobileVerified: user.mobileVerified ?? false };
  user.mobileVerified = true;
  user.mobileVerifiedAt = new Date();
  await user.save();

  await audit({
    req,
    actor: { userId: user._id, email: user.email, role: user.role },
    action: 'user.mobile-verify-confirm',
    entity: 'User',
    entityId: user._id,
    before,
    after: { mobileVerified: true },
  });
}
