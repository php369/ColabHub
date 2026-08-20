import { config } from '../config/environment';
import { logger } from '../utils/logger';

/**
 * SMS OTP adapter (GD2, G13).
 *
 * MSG91-backed when MSG91_AUTH_KEY + MSG91_TEMPLATE_ID are both configured,
 * log-only otherwise — same "log-only when absent" pattern as
 * emailAdapter.ts/RESEND_API_KEY.
 *
 * Uses MSG91's **Send OTP** API (`POST /api/v5/otp`), not the Flow/SMS API.
 * A template created under MSG91 → OTP with `##OTP##` is only valid on Send
 * OTP; posting that same id to `/api/v5/flow` is MSG91 error 400 ("Template
 * ID missing, incorrect, or archived") — Flow looks up SMS templates, not
 * OTP templates. We still generate/hash/verify the code ourselves and pass it
 * as `otp` so MSG91 is transport only (and so we get 6 digits, not MSG91's
 * default 4).
 */

export interface OtpSendResult {
  /** Provider request id when actually sent */
  id?: string;
  /** true when the adapter only logged the OTP (no credentials/template) */
  loggedOnly: boolean;
}

export interface SmsOtpAdapter {
  readonly mode: 'msg91' | 'log-only';
  /** `to` must already be full E.164 (e.g. +919876543210) — callers resolve the country code. */
  sendOtp(to: string, code: string): Promise<OtpSendResult>;
}

class LogOnlySmsOtpAdapter implements SmsOtpAdapter {
  readonly mode = 'log-only' as const;

  async sendOtp(to: string, code: string): Promise<OtpSendResult> {
    // M8: the code only logs outside production — MSG91 is configured on Render, so this path
    // shouldn't fire in production traffic; if it ever does (the key got unset), production logs
    // are not a secrets-safe surface, so this fails toward "no code visible, go fix the config"
    // rather than leaking the OTP.
    if (config.NODE_ENV !== 'production') {
      logger.info(`📱 [log-only SMS OTP] to=${to} code=${code}`);
    } else {
      logger.info(`📱 [log-only SMS OTP] to=${to}`);
    }
    return { loggedOnly: true };
  }
}

class Msg91SmsOtpAdapter implements SmsOtpAdapter {
  readonly mode = 'msg91' as const;

  constructor(
    private readonly authKey: string,
    private readonly templateId: string,
    private readonly senderId: string | undefined,
  ) {}

  async sendOtp(to: string, code: string): Promise<OtpSendResult> {
    // MSG91 wants the mobile number with country code but no leading '+'
    // (e.g. 919876543210) — resolvePhoneE164()/toIndianE164() persist and
    // audit the '+' form, so it's stripped here at the transport boundary only.
    const mobile = to.replace(/^\+/, '');

    const params = new URLSearchParams({
      template_id: this.templateId,
      mobile,
      otp: code,
      otp_length: '6',
      otp_expiry: '10',
      realTimeResponse: '1',
    });
    if (this.senderId) params.set('sender', this.senderId);

    const response = await fetch(`https://control.msg91.com/api/v5/otp?${params.toString()}`, {
      method: 'POST',
      headers: {
        authkey: this.authKey,
        accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: '{}',
    });

    const errorBody = await response.text().catch(() => '');
    let data: { type?: string; message?: string; request_id?: string } = {};
    try {
      data = errorBody ? JSON.parse(errorBody) as typeof data : {};
    } catch {
      // non-JSON body — keep empty; we'll include the raw text in the throw
    }

    if (!response.ok || data.type !== 'success') {
      logger.error('MSG91 Send OTP failed', {
        httpStatus: response.status,
        type: data.type,
        message: data.message,
        body: errorBody.slice(0, 500),
      });
      throw new Error(
        `MSG91 Send OTP error ${response.status}: ${(data.message ?? errorBody).slice(0, 500)}`,
      );
    }

    logger.info('MSG91 Send OTP accepted', { requestId: data.request_id, mobile });
    return { id: data.request_id, loggedOnly: false };
  }
}

let adapter: SmsOtpAdapter | null = null;

export function getSmsOtpAdapter(): SmsOtpAdapter {
  if (!adapter) {
    if (config.MSG91_AUTH_KEY && config.MSG91_TEMPLATE_ID) {
      adapter = new Msg91SmsOtpAdapter(config.MSG91_AUTH_KEY, config.MSG91_TEMPLATE_ID, config.MSG91_SENDER_ID);
      logger.info('📱 SMS OTP adapter: MSG91');
    } else {
      adapter = new LogOnlySmsOtpAdapter();
      logger.info('📱 SMS OTP adapter: log-only (auth key or template not set)');
    }
  }
  return adapter;
}

/** True once a real auth key + an approved template are configured — drives whether the
 * onboarding modal shows mobile verification as a mandatory gate at all (ships disabled
 * without this, per G13's plan: a real code must actually be deliverable before it's
 * mandatory, never a dummy/always-passes state). */
export function isSmsOtpActive(): boolean {
  return Boolean(config.MSG91_AUTH_KEY && config.MSG91_TEMPLATE_ID);
}

/** True once the auth key exists, regardless of template — narrower than isSmsOtpActive().
 * Gates the send/verify *routes themselves*, so the log-only flow is actually exercisable
 * (verification criterion #1) before a DLT template is approved, without exposing mobile
 * verification as a mandatory onboarding gate to real users, which stays behind isSmsOtpActive(). */
export function isMobileVerificationRouteAvailable(): boolean {
  return Boolean(config.MSG91_AUTH_KEY);
}

/** Test hook: reset the memoized adapter (e.g. after changing env). */
export function resetSmsOtpAdapter(): void {
  adapter = null;
}
