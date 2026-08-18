import { resendCooldownMs, MAX_OTP_SENDS, msUntilResendAllowed } from '../../utils/pocOtpPolicy';

describe('pocOtpPolicy', () => {
  it('uses 30s cooldown for the first two sends', () => {
    expect(resendCooldownMs(1)).toBe(30_000);
    expect(resendCooldownMs(2)).toBe(30_000);
  });

  it('ramps cooldown by one minute per send after the second', () => {
    expect(resendCooldownMs(3)).toBe(60_000);
    expect(resendCooldownMs(4)).toBe(120_000);
    expect(resendCooldownMs(5)).toBe(180_000);
  });

  it('caps send attempts at five', () => {
    expect(MAX_OTP_SENDS).toBe(5);
  });

  it('computes remaining wait from lastSentAt', () => {
    const lastSentAt = new Date('2026-01-01T00:00:00.000Z');
    const now = lastSentAt.getTime() + 10_000;
    expect(msUntilResendAllowed(lastSentAt, 1, now)).toBe(20_000);
  });
});
