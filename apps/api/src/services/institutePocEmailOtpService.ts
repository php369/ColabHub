import crypto from 'crypto';
import { Institute, IInstitute } from '../models/Institute';
import { InstitutePocEmailOtpVerification, MAX_ATTEMPTS, OTP_TTL_MINUTES } from '../models/InstitutePocEmailOtpVerification';
import { sendNotification } from './notifications/notificationService';
import { audit } from './auditService';
import { CustomError } from '../middleware/errorHandler';
import { assertOtpSendAllowed, nextSendCount, OtpSendPolicyError, resendAfterSeconds } from './pocOtpSendPolicy';
import type { Request } from 'express';

/**
 * M2/MD10: email OTP for the Standard-tier onboarding form's point of
 * contact — sibling of institutePocOtpService.ts (SMS), same trust model
 * (unauthenticated public form, keyed by instituteId). Dispatches through
 * sendNotification()/the existing email adapter rather than a bespoke
 * sender, per MD10 — 'onboarding.email-otp' is a dedicated template
 * (templates.ts), not the generic passthrough.
 */

export class InstitutePocEmailOtpError extends CustomError {
  public readonly retryAfterSeconds?: number;

  constructor(code: string, message: string, statusCode = 400, retryAfterSeconds?: number) {
    super(message, statusCode, code);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function hashCode(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function generateCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export async function requestInstitutePocEmailOtp(institute: IInstitute, email: string, req?: Request): Promise<{ loggedOnly: boolean; sendCount: number; resendAfterSeconds: number; expiresAt: string }> {
  const existing = await InstitutePocEmailOtpVerification.findOne({ instituteId: institute._id }).lean();
  try {
    assertOtpSendAllowed(existing, email, 'email');
  } catch (error) {
    if (error instanceof OtpSendPolicyError) {
      throw new InstitutePocEmailOtpError(error.code, error.message, error.statusCode, error.retryAfterSeconds);
    }
    throw error;
  }

  const code = generateCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);
  const sendCount = nextSendCount(existing, email, 'email');
  const lastSentAt = new Date();

  await InstitutePocEmailOtpVerification.findOneAndUpdate(
    { instituteId: institute._id },
    { email, codeHash: hashCode(code, salt), codeSalt: salt, attempts: 0, sendCount, lastSentAt, expiresAt },
    { upsert: true, setDefaultsOnInsert: true },
  );

  const result = await sendNotification({
    email,
    templateKey: 'onboarding.email-otp',
    data: { code },
    channels: ['email'],
  });
  // sendNotification never throws — a real send failure lands in result.errors instead, and
  // we still tell the caller a code was "sent" (matching the SMS adapter's own catch-and-throw
  // contract would require a different shape here, so this checks the outcome instead).
  if (result.errors.length > 0 && result.notifications.length === 0) {
    throw new InstitutePocEmailOtpError('SEND_FAILED', 'Could not send the verification code — try again shortly', 502);
  }
  const loggedOnly = result.notifications[0]?.status === 'logged';

  await audit({
    req,
    action: 'institute.poc-email-verify-request',
    entity: 'Institute',
    entityId: institute._id,
    after: { email, loggedOnly, sendCount },
  });

  return { loggedOnly, sendCount, resendAfterSeconds: resendAfterSeconds(sendCount), expiresAt: expiresAt.toISOString() };
}

export async function verifyInstitutePocEmailOtp(institute: IInstitute, submittedCode: string, req?: Request): Promise<void> {
  const record = await InstitutePocEmailOtpVerification.findOne({ instituteId: institute._id });
  if (!record) {
    throw new InstitutePocEmailOtpError('NO_OTP_PENDING', 'Request a code first');
  }
  if (record.expiresAt.getTime() < Date.now()) {
    await record.deleteOne();
    throw new InstitutePocEmailOtpError('OTP_EXPIRED', 'That code expired — request a new one');
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    const retryAfterSeconds = Math.max(0, Math.ceil((record.expiresAt.getTime() - Date.now()) / 1000));
    throw new InstitutePocEmailOtpError(
      'TOO_MANY_ATTEMPTS',
      'Too many incorrect attempts for this email.',
      429,
      retryAfterSeconds || undefined,
    );
  }

  const submittedHash = hashCode(submittedCode.trim(), record.codeSalt);
  if (submittedHash !== record.codeHash) {
    record.attempts += 1;
    await record.save();
    if (record.attempts >= MAX_ATTEMPTS) {
      const retryAfterSeconds = Math.max(0, Math.ceil((record.expiresAt.getTime() - Date.now()) / 1000));
      throw new InstitutePocEmailOtpError(
        'TOO_MANY_ATTEMPTS',
        'Too many incorrect attempts for this email.',
        429,
        retryAfterSeconds || undefined,
      );
    }
    throw new InstitutePocEmailOtpError('INCORRECT_CODE', 'Incorrect code');
  }

  const email = record.email;
  await record.deleteOne();

  // Dot-path $set, same reasoning as the SMS verifier: pointOfContact.name/phone may not exist
  // yet at this point in the wizard, so a whole-object overwrite would clobber them.
  await Institute.updateOne(
    { _id: institute._id },
    { $set: { 'pointOfContact.email': email, 'pointOfContact.emailVerified': true } },
  );

  await audit({
    req,
    action: 'institute.poc-email-verify-confirm',
    entity: 'Institute',
    entityId: institute._id,
    after: { email, emailVerified: true },
  });
}
