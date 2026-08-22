import crypto from 'crypto';
import { logger } from '../../utils/logger';

/**
 * Verifies the authenticity of an inbound Amazon SNS HTTP(S) notification —
 * used by routes/sesEvents.ts to confirm a bounce/complaint POST actually
 * came from AWS SNS, not from anyone who discovers the (necessarily public,
 * unauthenticated — SNS sends no bearer token) webhook URL. Implements
 * AWS's documented message-signing scheme directly (RSA over a canonical
 * newline-joined string of the message's own fields) rather than pulling in
 * a third-party validator package, since this is the one thing on this
 * endpoint that must not be wrong.
 *
 * Two things matter as much as the RSA check itself:
 *  - The signing certificate is fetched from a URL the MESSAGE supplies
 *    (SigningCertURL) — if that host weren't restricted to AWS's own SNS
 *    cert domain, a forged message could point it at an attacker-controlled
 *    "certificate" that trivially validates its own signature. isTrustedCertUrl
 *    below is therefore not a formality; it's the actual trust anchor.
 *  - Cache the fetched cert (AWS reuses a small, stable set) rather than
 *    fetching per request — this endpoint has no auth, so a flood of POSTs
 *    (even signature-invalid ones would each try to fetch first) shouldn't
 *    also turn into a flood of outbound requests.
 */

export interface SnsMessage {
  Type: string;
  MessageId: string;
  TopicArn: string;
  Subject?: string;
  Message: string;
  Timestamp: string;
  SignatureVersion: string;
  Signature: string;
  SigningCertURL: string;
  SubscribeURL?: string;
  Token?: string;
}

const certCache = new Map<string, string>();
// AWS's own SNS cert domain — https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message.html.
// Matches both the standard partition and the China partition's amazonaws.com.cn.
const TRUSTED_CERT_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/i;

function isTrustedCertUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && TRUSTED_CERT_HOST.test(parsed.hostname);
  } catch {
    return false;
  }
}

async function getSigningCert(url: string): Promise<string> {
  const cached = certCache.get(url);
  if (cached) return cached;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch SNS signing certificate (${response.status})`);
  }
  const pem = await response.text();
  certCache.set(url, pem);
  return pem;
}

/** Field order and inclusion rules are fixed by AWS's spec — do not reorder or "clean up". */
function buildStringToSign(message: SnsMessage): string {
  const lines: string[] = [];
  const field = (key: string, value: string | undefined) => {
    if (value === undefined) return;
    lines.push(key, value);
  };

  if (message.Type === 'SubscriptionConfirmation' || message.Type === 'UnsubscribeConfirmation') {
    field('Message', message.Message);
    field('MessageId', message.MessageId);
    field('SubscribeURL', message.SubscribeURL);
    field('Timestamp', message.Timestamp);
    field('Token', message.Token);
    field('TopicArn', message.TopicArn);
    field('Type', message.Type);
  } else {
    // 'Notification' — Subject is included only when the message actually has one.
    field('Message', message.Message);
    field('MessageId', message.MessageId);
    field('Subject', message.Subject);
    field('Timestamp', message.Timestamp);
    field('TopicArn', message.TopicArn);
    field('Type', message.Type);
  }

  return lines.map((v) => `${v}\n`).join('');
}

export async function verifySnsMessage(message: SnsMessage): Promise<boolean> {
  const required: Array<keyof SnsMessage> = ['Type', 'MessageId', 'TopicArn', 'Message', 'Timestamp', 'SignatureVersion', 'Signature', 'SigningCertURL'];
  for (const key of required) {
    if (!message[key]) {
      logger.warn(`SNS message verification failed: missing required field "${key}"`);
      return false;
    }
  }

  if (!isTrustedCertUrl(message.SigningCertURL)) {
    logger.warn(`SNS message verification failed: untrusted SigningCertURL "${message.SigningCertURL}"`);
    return false;
  }

  if (message.SignatureVersion !== '1' && message.SignatureVersion !== '2') {
    logger.warn(`SNS message verification failed: unsupported SignatureVersion "${message.SignatureVersion}"`);
    return false;
  }

  try {
    const cert = await getSigningCert(message.SigningCertURL);
    const stringToSign = buildStringToSign(message);
    const algorithm = message.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1';
    return crypto.createVerify(algorithm).update(stringToSign, 'utf8').verify(cert, message.Signature, 'base64');
  } catch (error) {
    logger.error('SNS message verification failed:', error);
    return false;
  }
}

/** Test hook: clear the memoized signing-cert cache between runs. */
export function resetSnsCertCache(): void {
  certCache.clear();
}
