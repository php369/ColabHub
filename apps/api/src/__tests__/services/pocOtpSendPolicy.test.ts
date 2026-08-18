import {
  assertOtpSendAllowed,
  nextSendCount,
  OtpSendPolicyError,
  targetsMatch,
} from '../../services/pocOtpSendPolicy';

describe('pocOtpSendPolicy', () => {
  const baseRecord = {
    sendCount: 5,
    attempts: 5,
    email: 'old@example.com',
    phoneE164: '+919876543210',
    lastSentAt: new Date(),
    expiresAt: new Date(Date.now() + 600_000),
  };

  it('matches email targets case-insensitively', () => {
    expect(targetsMatch({ ...baseRecord, email: 'A@Example.com' }, 'a@example.com', 'email')).toBe(true);
    expect(targetsMatch(baseRecord, 'other@example.com', 'email')).toBe(false);
  });

  it('resets send count when the contact changes', () => {
    expect(nextSendCount(baseRecord, 'new@example.com', 'email')).toBe(1);
    expect(nextSendCount(baseRecord, '+919999999999', 'phone')).toBe(1);
    expect(nextSendCount(baseRecord, 'old@example.com', 'email')).toBe(6);
  });

  it('allows send for a new email after send and verify limits on the old one', () => {
    expect(() => assertOtpSendAllowed(baseRecord, 'new@example.com', 'email')).not.toThrow();
  });

  it('blocks resend for the same email when verify attempts are exhausted', () => {
    expect(() => assertOtpSendAllowed(baseRecord, 'old@example.com', 'email')).toThrow(OtpSendPolicyError);
    try {
      assertOtpSendAllowed(baseRecord, 'old@example.com', 'email');
    } catch (error) {
      expect(error).toBeInstanceOf(OtpSendPolicyError);
      const policyError = error as OtpSendPolicyError;
      expect(policyError.code).toBe('VERIFY_LOCKED');
      expect(policyError.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  it('blocks send when the same address hit the send cap', () => {
    const record = { ...baseRecord, attempts: 0 };
    expect(() => assertOtpSendAllowed(record, 'old@example.com', 'email')).toThrow(OtpSendPolicyError);
    try {
      assertOtpSendAllowed(record, 'old@example.com', 'email');
    } catch (error) {
      const policyError = error as OtpSendPolicyError;
      expect(policyError.code).toBe('TOO_MANY_SENDS');
      expect(policyError.retryAfterSeconds).toBeGreaterThan(0);
    }
  });
});
