/** Client mirror of apps/api/src/utils/mobileOtpResendPolicy.ts — keep in sync. */

export const MAX_RESENDS_BEFORE_LOCK = 5;
export const LOCK_DURATION_SECONDS = 6 * 60 * 60;

const LADDER_SECONDS = [30, 60, 120, 300];

export function resendCooldownSeconds(sendCount: number): number {
  if (sendCount >= MAX_RESENDS_BEFORE_LOCK) return LOCK_DURATION_SECONDS;
  return LADDER_SECONDS[Math.max(0, sendCount - 1)] ?? LADDER_SECONDS[0];
}

export function attemptsLeft(sendCount: number): number {
  return Math.max(0, MAX_RESENDS_BEFORE_LOCK - sendCount);
}

export function formatOtpCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}:${String(s).padStart(2, '0')}`;
  return `0:${String(s).padStart(2, '0')}`;
}
