import crypto from 'crypto';
import { Institute, IInstitute } from '../models/Institute';
import { InstitutePocOtpVerification, MAX_ATTEMPTS, OTP_TTL_MINUTES } from '../models/InstitutePocOtpVerification';
import { getSmsOtpAdapter } from './smsOtpAdapter';
import { audit } from './auditService';
import { CustomError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';
import type { Request } from 'express';

/**
 * SMS OTP for the institute enrollment form's point of contact —
 * unauthenticated (no session exists on the public form), keyed by
 * instituteId. Mirrors mobileOtpService.ts's logic near-exactly; kept
 * separate because the two flows have different trust models (see
 * InstitutePocOtpVerification.ts's own comment).
 */

export class InstitutePocOtpError extends CustomError {
  constructor(code: string, message: string, statusCode = 400) {
    super(message, statusCode, code);
  }
}

function hashCode(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function generateCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** This form assumes an Indian number, same as every other phone field in the
 * portal — no country-code picker here (the institute hasn't even set its own
 * mobileCountryCode yet at this point, that's a chicken-and-egg this form is
 * part of resolving). */
export function toIndianE164(tenDigits: string): string {
  if (!/^\d{10}$/.test(tenDigits)) {
    throw new InstitutePocOtpError('PHONE_NUMBER_REQUIRED', 'A valid 10-digit mobile number is required first');
  }
  return `+91${tenDigits}`;
}

export async function requestInstitutePocOtp(institute: IInstitute, phoneE164: string, req?: Request): Promise<{ loggedOnly: boolean }> {
  const code = generateCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  // Send first so a MSG91 rejection does not leave a hash for a code that
  // never went out. Resend upserts this same unique instituteId row and
  // refreshes expiresAt — it does not insert a second document.
  const result = await getSmsOtpAdapter().sendOtp(phoneE164, code).catch((error) => {
    logger.error('SMS OTP send failed (institute POC):', error);
    throw new InstitutePocOtpError('SEND_FAILED', 'Could not send the verification code — try again shortly', 502);
  });

  await InstitutePocOtpVerification.findOneAndUpdate(
    { instituteId: institute._id },
    { phoneE164, codeHash: hashCode(code, salt), codeSalt: salt, attempts: 0, expiresAt },
    { upsert: true, setDefaultsOnInsert: true },
  );

  await audit({
    req,
    action: 'institute.poc-mobile-verify-request',
    entity: 'Institute',
    entityId: institute._id,
    after: { phoneE164, loggedOnly: result.loggedOnly },
  });

  return { loggedOnly: result.loggedOnly };
}

export async function verifyInstitutePocOtp(institute: IInstitute, submittedCode: string, req?: Request): Promise<void> {
  const record = await InstitutePocOtpVerification.findOne({ instituteId: institute._id });
  if (!record) {
    throw new InstitutePocOtpError('NO_OTP_PENDING', 'Request a code first');
  }
  if (record.expiresAt.getTime() < Date.now()) {
    await record.deleteOne();
    throw new InstitutePocOtpError('OTP_EXPIRED', 'That code expired — request a new one');
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    await record.deleteOne();
    throw new InstitutePocOtpError('TOO_MANY_ATTEMPTS', 'Too many incorrect attempts — request a new code', 429);
  }

  const submittedHash = hashCode(submittedCode.trim(), record.codeSalt);
  if (submittedHash !== record.codeHash) {
    record.attempts += 1;
    await record.save();
    throw new InstitutePocOtpError('INCORRECT_CODE', 'Incorrect code');
  }

  const phoneE164 = record.phoneE164;
  await record.deleteOne();

  // Dot-path $set rather than loading+mutating the full Institute document —
  // pointOfContact.name/email may not exist yet at this point in the wizard
  // (this OTP step can happen before the rest of the form is filled), so a
  // whole-object overwrite would clobber fields that aren't set here.
  await Institute.updateOne(
    { _id: institute._id },
    { $set: { 'pointOfContact.phone': phoneE164, 'pointOfContact.phoneVerified': true } },
  );

  await audit({
    req,
    action: 'institute.poc-mobile-verify-confirm',
    entity: 'Institute',
    entityId: institute._id,
    after: { phoneE164, phoneVerified: true },
  });
}
