import { attemptsLeft, isLockTier, msUntilResendAllowed } from '../utils/mobileOtpResendPolicy';

interface OtpSendRecord {
  sendCount: number;
  lastSentAt?: Date;
}

export class MobileOtpSendPolicyError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number,
    public readonly retryAfterSeconds?: number,
    public readonly attemptsLeft?: number,
  ) {
    super(message);
  }
}

function formatWait(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.ceil((seconds % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

/** Throws when a resend must wait — either the short per-step cooldown, or
 * (once the ladder is exhausted) the 6h terminal lock. */
export function assertMobileOtpSendAllowed(record: OtpSendRecord | null): void {
  if (!record?.lastSentAt || !record.sendCount) return;

  const waitMs = msUntilResendAllowed(record.lastSentAt, record.sendCount);
  if (waitMs <= 0) return;

  const waitSec = Math.ceil(waitMs / 1000);
  if (isLockTier(record.sendCount)) {
    throw new MobileOtpSendPolicyError(
      'RESEND_LOCKED',
      `Too many codes requested — try again in ${formatWait(waitSec)}`,
      429,
      waitSec,
      0,
    );
  }

  throw new MobileOtpSendPolicyError(
    'RESEND_COOLDOWN',
    `Please wait ${waitSec} second${waitSec === 1 ? '' : 's'} before requesting another code`,
    429,
    waitSec,
    attemptsLeft(record.sendCount),
  );
}

export function nextSendCount(record: OtpSendRecord | null): number {
  return (record?.sendCount ?? 0) + 1;
}
