/**
 * Resend policy for the authenticated user's own mobile-number OTP (GD2,
 * G13) — distinct from the institute enrollment POC's ladder in
 * pocOtpPolicy.ts. That flow is unauthenticated and tracks a short-lived
 * form session, so it resets fast (its record's own 10-minute TTL). This
 * flow always knows the account (userId) up front, so it throttles that
 * account specifically and can afford — and needs — a much longer terminal
 * lock to make SMS-cost abuse actually expensive to attempt.
 *
 * Ladder: 30s -> 1m -> 2m -> 5m for the first four resends, then every
 * resend after that requires a full 6h wait since the last send.
 */

export const MAX_RESENDS_BEFORE_LOCK = 5;
export const LOCK_DURATION_MS = 6 * 60 * 60 * 1000;

const LADDER_MS = [30_000, 60_000, 120_000, 300_000];

/** Cooldown before the next resend is allowed, based on how many sends have completed. */
export function resendCooldownMs(sendCount: number): number {
  if (sendCount >= MAX_RESENDS_BEFORE_LOCK) return LOCK_DURATION_MS;
  return LADDER_MS[Math.max(0, sendCount - 1)] ?? LADDER_MS[0];
}

export function resendAvailableAt(lastSentAt: Date, sendCount: number): Date {
  return new Date(lastSentAt.getTime() + resendCooldownMs(sendCount));
}

export function msUntilResendAllowed(lastSentAt: Date, sendCount: number, now = Date.now()): number {
  return Math.max(0, resendAvailableAt(lastSentAt, sendCount).getTime() - now);
}

/** True once the next resend would fall into the terminal 6h-lock tier. */
export function isLockTier(sendCount: number): boolean {
  return sendCount >= MAX_RESENDS_BEFORE_LOCK;
}

/** Resends remaining before the next one falls into the 6h lock tier. */
export function attemptsLeft(sendCount: number): number {
  return Math.max(0, MAX_RESENDS_BEFORE_LOCK - sendCount);
}
