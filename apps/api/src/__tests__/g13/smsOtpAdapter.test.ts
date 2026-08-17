/**
 * MSG91 Send OTP adapter — mocked fetch only. Confirms we hit /api/v5/otp
 * (OTP templates with ##OTP##) rather than /api/v5/flow (SMS Flow templates).
 */
import { config } from '../../config/environment';
import { getSmsOtpAdapter, resetSmsOtpAdapter } from '../../services/smsOtpAdapter';

describe('MSG91 Send OTP adapter', () => {
  const originalFetch = global.fetch;
  const originalAuthKey = config.MSG91_AUTH_KEY;
  const originalTemplateId = config.MSG91_TEMPLATE_ID;
  const originalSenderId = config.MSG91_SENDER_ID;

  afterEach(() => {
    global.fetch = originalFetch;
    (config as any).MSG91_AUTH_KEY = originalAuthKey;
    (config as any).MSG91_TEMPLATE_ID = originalTemplateId;
    (config as any).MSG91_SENDER_ID = originalSenderId;
    resetSmsOtpAdapter();
  });

  it('POSTs our 6-digit code to Send OTP, not Flow', async () => {
    (config as any).MSG91_AUTH_KEY = 'test-auth-key';
    (config as any).MSG91_TEMPLATE_ID = 'otp-template-id';
    (config as any).MSG91_SENDER_ID = 'CLBHUB';
    resetSmsOtpAdapter();

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ type: 'success', request_id: 'req-1' }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await getSmsOtpAdapter().sendOtp('+919876543210', '036910');
    expect(result.loggedOnly).toBe(false);
    expect(result.id).toBe('req-1');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('https://control.msg91.com/api/v5/otp?');
    expect(url).not.toContain('/flow');
    const parsed = new URL(url);
    expect(parsed.searchParams.get('template_id')).toBe('otp-template-id');
    expect(parsed.searchParams.get('mobile')).toBe('919876543210');
    expect(parsed.searchParams.get('otp')).toBe('036910');
    expect(parsed.searchParams.get('otp_length')).toBe('6');
    expect(parsed.searchParams.get('otp_expiry')).toBe('10');
    expect(parsed.searchParams.get('realTimeResponse')).toBe('1');
    expect(parsed.searchParams.get('sender')).toBe('CLBHUB');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authkey).toBe('test-auth-key');
  });

  it('throws when MSG91 returns type=error (so the caller does not store a dead hash)', async () => {
    (config as any).MSG91_AUTH_KEY = 'test-auth-key';
    (config as any).MSG91_TEMPLATE_ID = 'otp-template-id';
    resetSmsOtpAdapter();

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ type: 'error', message: 'Template ID not found' }),
    }) as unknown as typeof fetch;

    await expect(getSmsOtpAdapter().sendOtp('+919876543210', '123456'))
      .rejects.toThrow(/Template ID not found/);
  });
});
