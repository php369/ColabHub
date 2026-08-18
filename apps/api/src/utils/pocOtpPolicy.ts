/** Shared send/resend policy for institute POC SMS + email OTP (M2/MD10). */

export const MAX_OTP_SENDS = 5;

/** Cooldown before the next resend is allowed, based on how many sends have completed. */
export function resendCooldownMs(sendCount: number): number {
  if (sendCount <= 2) return 30_000;
  return (sendCount - 2) * 60_000;
}

export function resendAvailableAt(lastSentAt: Date, sendCount: number): Date {
  return new Date(lastSentAt.getTime() + resendCooldownMs(sendCount));
}

export function msUntilResendAllowed(lastSentAt: Date, sendCount: number, now = Date.now()): number {
  return Math.max(0, resendAvailableAt(lastSentAt, sendCount).getTime() - now);
}

/** Seconds until a Date (e.g. OTP record expiry). */
export function secondsUntil(date: Date, now = Date.now()): number {
  return Math.max(0, Math.ceil((date.getTime() - now) / 1000));
}
