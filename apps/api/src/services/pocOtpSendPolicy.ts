import { MAX_OTP_SENDS, msUntilResendAllowed, resendCooldownMs, secondsUntil } from '../utils/pocOtpPolicy';
import { MAX_ATTEMPTS as MAX_VERIFY_ATTEMPTS } from '../models/InstitutePocOtpVerification';

interface OtpSendRecord {
  sendCount: number;
  lastSentAt?: Date;
  attempts?: number;
  email?: string;
  phoneE164?: string;
  expiresAt?: Date;
}

export function targetsMatch(record: OtpSendRecord, target?: string, kind?: 'email' | 'phone'): boolean {
  if (!record || !target || !kind) return true;
  if (kind === 'email') return (record.email ?? '').toLowerCase() === target.toLowerCase();
  return record.phoneE164 === target;
}

function retryAfterExpiry(record: OtpSendRecord): number | undefined {
  if (!record.expiresAt) return undefined;
  const sec = secondsUntil(record.expiresAt);
  return sec > 0 ? sec : undefined;
}

export function assertOtpSendAllowed(record: OtpSendRecord | null, target?: string, kind?: 'email' | 'phone'): void {
  if (record && targetsMatch(record, target, kind) && (record.attempts ?? 0) >= MAX_VERIFY_ATTEMPTS) {
    throw new OtpSendPolicyError(
      'VERIFY_LOCKED',
      'Too many incorrect attempts for this address.',
      429,
      retryAfterExpiry(record),
    );
  }
  if (record && targetsMatch(record, target, kind) && record.sendCount >= MAX_OTP_SENDS) {
    throw new OtpSendPolicyError(
      'TOO_MANY_SENDS',
      'You have used all verification codes for this address.',
      429,
      retryAfterExpiry(record),
    );
  }
  if (record?.lastSentAt && record.sendCount > 0 && targetsMatch(record, target, kind)) {
    const waitMs = msUntilResendAllowed(record.lastSentAt, record.sendCount);
    if (waitMs > 0) {
      const waitSec = Math.ceil(waitMs / 1000);
      throw new OtpSendPolicyError(
        'RESEND_COOLDOWN',
        `Please wait ${waitSec} second${waitSec === 1 ? '' : 's'} before requesting another code`,
        429,
        waitSec,
      );
    }
  }
}

export class OtpSendPolicyError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

/** Increments send count for the same target; resets to 1 when the contact changes. */
export function nextSendCount(record: OtpSendRecord | null, target?: string, kind?: 'email' | 'phone'): number {
  if (!record) return 1;
  if (target && kind && !targetsMatch(record, target, kind)) return 1;
  return record.sendCount + 1;
}

export function resendAfterSeconds(sendCount: number): number {
  return Math.ceil(resendCooldownMs(sendCount) / 1000);
}
