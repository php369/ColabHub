import { config } from '../config/environment';
import { logger } from '../utils/logger';

/**
 * WhatsApp OTP adapter (GD2, G13). Meta Cloud API-backed when
 * WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_OTP_TEMPLATE_NAME
 * are all configured, log-only otherwise — same "log-only when absent"
 * pattern as emailAdapter.ts/RESEND_API_KEY. The template name specifically
 * (not just credentials) gates real sends: Meta rejects business-initiated
 * messages without an approved template, so a template-less send would only
 * ever fail — log-only is the honest state until approval lands.
 */

export interface OtpSendResult {
  /** Provider message id when actually sent */
  id?: string;
  /** true when the adapter only logged the OTP (no credentials/template) */
  loggedOnly: boolean;
}

export interface WhatsAppOtpAdapter {
  readonly mode: 'meta' | 'log-only';
  /** `to` must already be full E.164 (e.g. +919876543210) — callers resolve the country code. */
  sendOtp(to: string, code: string): Promise<OtpSendResult>;
}

class LogOnlyWhatsAppOtpAdapter implements WhatsAppOtpAdapter {
  readonly mode = 'log-only' as const;

  async sendOtp(to: string, code: string): Promise<OtpSendResult> {
    logger.info(`📱 [log-only WhatsApp OTP] to=${to} code=${code}`);
    return { loggedOnly: true };
  }
}

class MetaWhatsAppOtpAdapter implements WhatsAppOtpAdapter {
  readonly mode = 'meta' as const;

  constructor(
    private readonly accessToken: string,
    private readonly phoneNumberId: string,
    private readonly apiVersion: string,
    private readonly templateName: string,
  ) {}

  async sendOtp(to: string, code: string): Promise<OtpSendResult> {
    const url = `https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: this.templateName,
          language: { code: 'en' },
          // Body-only parameter — matches a plain authentication-template body
          // ("Your code is {{1}}"). If the approved template also has a
          // copy-code button component, add a `{ type: 'button', sub_type:
          // 'copy_code', index: '0', parameters: [{ type: 'text', text: code }] }`
          // entry once the template's actual structure is known post-approval.
          components: [
            { type: 'body', parameters: [{ type: 'text', text: code }] },
          ],
        },
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`WhatsApp Cloud API error ${response.status}: ${body.slice(0, 500)}`);
    }

    const data = await response.json() as { messages?: Array<{ id?: string }> };
    return { id: data.messages?.[0]?.id, loggedOnly: false };
  }
}

let adapter: WhatsAppOtpAdapter | null = null;

export function getWhatsAppOtpAdapter(): WhatsAppOtpAdapter {
  if (!adapter) {
    if (config.WHATSAPP_ACCESS_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID && config.WHATSAPP_OTP_TEMPLATE_NAME) {
      adapter = new MetaWhatsAppOtpAdapter(
        config.WHATSAPP_ACCESS_TOKEN,
        config.WHATSAPP_PHONE_NUMBER_ID,
        config.WHATSAPP_API_VERSION,
        config.WHATSAPP_OTP_TEMPLATE_NAME,
      );
      logger.info('📱 WhatsApp OTP adapter: Meta Cloud API');
    } else {
      adapter = new LogOnlyWhatsAppOtpAdapter();
      logger.info('📱 WhatsApp OTP adapter: log-only (credentials or template not set)');
    }
  }
  return adapter;
}

/** True once real credentials + an approved template are configured — drives whether the
 * onboarding modal shows mobile verification as a mandatory gate at all (ships disabled
 * without this, per G13's plan: a real code must actually be deliverable before it's
 * mandatory, never a dummy/always-passes state). */
export function isWhatsAppOtpActive(): boolean {
  return Boolean(config.WHATSAPP_ACCESS_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID && config.WHATSAPP_OTP_TEMPLATE_NAME);
}

/** True once credentials exist, regardless of template — narrower than isWhatsAppOtpActive().
 * Gates the send/verify *routes themselves*: with a token+phone-number-id but no template yet,
 * the adapter still runs log-only (getWhatsAppOtpAdapter requires all three for a real send),
 * so this lets the log-only flow be exercised end-to-end (verification criterion #1) without
 * exposing it as a mandatory onboarding gate to real users, which stays behind isWhatsAppOtpActive(). */
export function isMobileVerificationRouteAvailable(): boolean {
  return Boolean(config.WHATSAPP_ACCESS_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID);
}

/** Test hook: reset the memoized adapter (e.g. after changing env). */
export function resetWhatsAppOtpAdapter(): void {
  adapter = null;
}
