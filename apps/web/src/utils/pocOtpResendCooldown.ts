/** Client mirror of apps/api/src/utils/pocOtpPolicy.ts — keep in sync. */

export const MAX_OTP_SENDS = 5;

export function resendCooldownSeconds(sendCount: number): number {
  if (sendCount <= 2) return 30;
  return (sendCount - 2) * 60;
}

export function formatOtpCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  if (m > 0) return `${m}:${String(s).padStart(2, '0')}`;
  return `0:${String(s).padStart(2, '0')}`;
}
