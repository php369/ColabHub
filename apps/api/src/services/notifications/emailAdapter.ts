import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { config } from '../../config/environment';
import { logger } from '../../utils/logger';
import { PlatformEmailConfig } from '../../models/PlatformEmailConfig';

/**
 * Email adapter interface (D17). All email leaves the system through an
 * EmailAdapter — never ad-hoc SMTP/HTTP calls in feature code.
 * Amazon SES-backed by default (migrated off Resend for cost — see
 * getEmailAdapter()'s comment below), Resend-backed as a manual fallback,
 * log-only when neither is configured.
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
  readonly mode: 'ses' | 'resend' | 'log-only';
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

class SesEmailAdapter implements EmailAdapter {
  readonly mode = 'ses' as const;
  private readonly client: SESv2Client;

  constructor(region: string, accessKeyId: string, secretAccessKey: string, private readonly from: string) {
    this.client = new SESv2Client({ region, credentials: { accessKeyId, secretAccessKey } });
  }

  async send(email: OutboundEmail): Promise<EmailSendResult> {
    const command = new SendEmailCommand({
      FromEmailAddress: this.from,
      Destination: { ToAddresses: [email.to] },
      Content: {
        Simple: {
          Subject: { Data: email.subject, Charset: 'UTF-8' },
          Body: {
            Html: { Data: email.html, Charset: 'UTF-8' },
            ...(email.text ? { Text: { Data: email.text, Charset: 'UTF-8' } } : {}),
          },
        },
      },
    });

    // SESv2Client throws on any non-2xx (auth failure, unverified "From",
    // throttling, ...) — nothing else to translate here, notificationService.ts's
    // try/catch already turns any thrown error into a 'failed' Notification row.
    const response = await this.client.send(command);
    return { id: response.MessageId, loggedOnly: false };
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

/** Admin-set runtime override (PlatformEmailConfig), or null if none / on any lookup failure.
 * Deliberately not cached: a singleton 1-field doc read costs far less than the SES/Resend HTTP
 * call that immediately follows it, and caching here would mean the admin's toggle doesn't
 * actually take effect for up to the cache TTL on every server instance except the one that
 * served the PUT — silently wrong on any multi-instance deploy. Fails OPEN to "no override" on
 * any read error — a Mongo hiccup here must fall through to the env-var/auto-detect logic below,
 * never block email sending outright. */
async function getProviderOverride(): Promise<'ses' | 'resend' | null> {
  try {
    const doc = await PlatformEmailConfig.findById('singleton').lean();
    return doc?.provider ?? null;
  } catch (error) {
    logger.error('📧 Failed to read PlatformEmailConfig override — proceeding as if unset:', error);
    return null;
  }
}

export function isSesConfigured(): boolean {
  return Boolean(config.AWS_SES_REGION && config.AWS_SES_ACCESS_KEY_ID && config.AWS_SES_SECRET_ACCESS_KEY);
}

export function isResendConfigured(): boolean {
  return Boolean(config.RESEND_API_KEY);
}

/**
 * Provider resolution (D17, post-Resend-migration). Deliberately NOT an
 * automatic runtime fallback (e.g. "try SES, catch, retry on Resend") —
 * that can't distinguish a transient SES blip from a permanent
 * misconfiguration (bad IAM key, wrong region, suspended account), and
 * silently succeeding on Resend in the latter case would mask the failure
 * indefinitely while quietly burning through Resend's free tier, defeating
 * the whole point of the cost migration. Instead, in precedence order:
 *  1. PlatformEmailConfig (DB, admin-set via PUT /admin/email-provider) — the
 *     fast switch a global admin flips from the UI, no redeploy/restart, so
 *     no brief service blip during a peak-traffic window. This is the
 *     intended everyday mechanism for "flip to Resend during an SES issue."
 *  2. EMAIL_PROVIDER env var — a deploy-time default, and the one that still
 *     works if the database itself is ever unreachable (the DB lookup above
 *     fails open to "no override" precisely so this tier still applies).
 *  3. Auto-detect: SES if its credentials are present (the intended steady
 *     state), else Resend if its key is present, else log-only.
 * Every path logs the resolved provider (never silent) — see also
 * GET /admin/email-volume and GET /admin/email-provider, which surface the
 * live provider + failure count so a flipped-and-forgotten override doesn't
 * go unnoticed.
 */
export async function getEmailAdapter(): Promise<EmailAdapter> {
  const override = await getProviderOverride();
  return resolveAdapter(override);
}

function resolveAdapter(override: 'ses' | 'resend' | null): EmailAdapter {
  const sesConfigured = isSesConfigured();
  const resendConfigured = isResendConfigured();
  const requested = override ?? config.EMAIL_PROVIDER;
  const source = override ? 'admin override (PlatformEmailConfig)' : 'EMAIL_PROVIDER env var';

  if (requested === 'resend') {
    if (!resendConfigured) {
      logger.error(`📧 ${source} requests Resend but RESEND_API_KEY is not set — falling back to log-only`);
      return new LogOnlyEmailAdapter();
    }
    logger.warn(`📧 Email adapter: Resend (${source} — SES is the default; clear this once resolved)`);
    return new ResendEmailAdapter(config.RESEND_API_KEY!, config.EMAIL_FROM);
  }

  if (requested === 'ses') {
    if (!sesConfigured) {
      logger.error(`📧 ${source} requests SES but AWS_SES_REGION/AWS_SES_ACCESS_KEY_ID/AWS_SES_SECRET_ACCESS_KEY are not fully set — falling back to log-only`);
      return new LogOnlyEmailAdapter();
    }
    logger.info(`📧 Email adapter: Amazon SES (${source})`);
    return new SesEmailAdapter(config.AWS_SES_REGION!, config.AWS_SES_ACCESS_KEY_ID!, config.AWS_SES_SECRET_ACCESS_KEY!, config.EMAIL_FROM);
  }

  // No override, no explicit EMAIL_PROVIDER — auto-detect, preferring SES.
  if (sesConfigured) {
    logger.info('📧 Email adapter: Amazon SES (default)');
    return new SesEmailAdapter(config.AWS_SES_REGION!, config.AWS_SES_ACCESS_KEY_ID!, config.AWS_SES_SECRET_ACCESS_KEY!, config.EMAIL_FROM);
  }
  if (resendConfigured) {
    logger.warn('📧 Email adapter: Resend (AWS SES not configured — unexpected outside a Resend-only rollback)');
    return new ResendEmailAdapter(config.RESEND_API_KEY!, config.EMAIL_FROM);
  }
  logger.info('📧 Email adapter: log-only (no SES or Resend credentials configured)');
  return new LogOnlyEmailAdapter();
}
