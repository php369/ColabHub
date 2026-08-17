import { config } from '../config/environment';
import { logger } from '../utils/logger';

/**
 * SMS OTP adapter (GD2, G13 — replaced WhatsApp/Meta Cloud API with MSG91).
 * MSG91-backed when MSG91_AUTH_KEY + MSG91_TEMPLATE_ID are both configured,
 * log-only otherwise — same "log-only when absent" pattern as
 * emailAdapter.ts/RESEND_API_KEY. The template id specifically (not just the
 * auth key) gates real sends: India's DLT regime requires a pre-approved
 * template for transactional SMS, so a template-less send would only ever
 * fail — log-only is the honest state until DLT approval lands.
 *
 * Uses MSG91's Flow (templated SMS) API, not its purpose-built OTP API — the
 * OTP API tracks pending-OTP state server-side and can reject a second send
 * to the same number while one is still valid, which would break this app's
 * own "resend replaces" semantics (MobileOtpVerification's upsert). The Flow
 * API is a pure transport: we generate/hash/verify the code ourselves
 * (mobileOtpService.ts / institutePocOtpService.ts) and only ask MSG91 to
 * deliver it as a template variable.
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
    logger.info(`📱 [log-only SMS OTP] to=${to} code=${code}`);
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

    // Key must match the MSG91 Flow variable name (##OTP## in the dashboard → "OTP" here).
    const recipient: Record<string, string> = { mobiles: mobile, OTP: code };
    const body: Record<string, unknown> = {
      template_id: this.templateId,
      recipients: [recipient],
    };
    if (this.senderId) body.sender = this.senderId;

    const response = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: {
        authkey: this.authKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(`MSG91 Flow API error ${response.status}: ${errorBody.slice(0, 500)}`);
    }

    const data = await response.json() as { type?: string; message?: string; request_id?: string };
    if (data.type !== 'success') {
      throw new Error(`MSG91 Flow API error: ${(data.message ?? JSON.stringify(data)).slice(0, 500)}`);
    }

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
