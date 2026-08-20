import { config } from '../../config/environment';
import { logger } from '../../utils/logger';

/**
 * Email adapter interface (D17). All email leaves the system through an
 * EmailAdapter — never ad-hoc SMTP/HTTP calls in feature code.
 * Resend-backed when RESEND_API_KEY is configured, log-only otherwise.
 */

export interface OutboundEmail {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailSendResult {
  /** Provider message id when actually sent */
  id?: string;
  /** true when the adapter only logged the email (no credentials) */
  loggedOnly: boolean;
}

export interface EmailAdapter {
  readonly mode: 'resend' | 'log-only';
  send(email: OutboundEmail): Promise<EmailSendResult>;
}

class LogOnlyEmailAdapter implements EmailAdapter {
  readonly mode = 'log-only' as const;

  async send(email: OutboundEmail): Promise<EmailSendResult> {
    logger.info(`📧 [log-only email] to=${email.to} subject="${email.subject}"`);
    // info, not debug — production's LOG_LEVEL defaults to 'info' (utils/logger.ts), which
    // silently drops debug output. This mode's entire purpose is standing in for a real send
    // when no credentials are configured, mirroring smsOtpAdapter.ts's log-only path (which
    // already logs its OTP code at info) — a body logged nowhere anyone can read it defeats
    // that purpose, as happened here: an admin testing email OTP against production with no
    // RESEND_API_KEY set had no way to retrieve the code at all.
    // M8: body (OTP codes, the billing resume link, ...) only logs outside production — Render
    // has RESEND_API_KEY configured, so this path shouldn't fire in production traffic at all;
    // if it ever does (the key got unset), production logs are not a secrets-safe surface, so
    // this fails toward "no code visible, go fix the config" rather than leaking the secret.
    if (config.NODE_ENV !== 'production') {
      logger.info(`📧 [log-only email body] ${email.text ?? email.html}`);
    }
    return { loggedOnly: true };
  }
}

class ResendEmailAdapter implements EmailAdapter {
  readonly mode = 'resend' as const;

  constructor(private readonly apiKey: string, private readonly from: string) {}

  async send(email: OutboundEmail): Promise<EmailSendResult> {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        ...(email.text ? { text: email.text } : {}),
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Resend API error ${response.status}: ${body.slice(0, 500)}`);
    }

    const data = await response.json() as { id?: string };
    return { id: data.id, loggedOnly: false };
  }
}

let adapter: EmailAdapter | null = null;

export function getEmailAdapter(): EmailAdapter {
  if (!adapter) {
    if (config.RESEND_API_KEY) {
      adapter = new ResendEmailAdapter(config.RESEND_API_KEY, config.EMAIL_FROM);
      logger.info('📧 Email adapter: Resend');
    } else {
      adapter = new LogOnlyEmailAdapter();
      logger.info('📧 Email adapter: log-only (RESEND_API_KEY not set)');
    }
  }
  return adapter;
}

/** Test hook: reset the memoized adapter (e.g. after changing env). */
export function resetEmailAdapter(): void {
  adapter = null;
}
