/**
 * SNS message-signature verification (SES migration) — this is the sole
 * authorization on routes/sesEvents.ts, a public unauthenticated webhook, so
 * it must reject anything that isn't a genuinely AWS-signed message. Builds
 * the canonical string-to-sign independently of snsSignatureVerifier.ts's
 * own implementation (not by importing/reusing it) so a bug in that function
 * would actually be caught here, not just mirrored.
 *
 * Uses a plain RSA keypair rather than a real X.509 certificate — Node's
 * crypto.verify() accepts a bare PEM public key exactly like it accepts a
 * cert's embedded key, so this exercises the same RSA-verify path without
 * needing a full certificate-generation toolchain in the test.
 */
import crypto from 'crypto';
import { verifySnsMessage, resetSnsCertCache, SnsMessage } from '../../services/notifications/snsSignatureVerifier';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const TRUSTED_CERT_URL = 'https://sns.ap-south-1.amazonaws.com/SimpleNotificationService-test.pem';

function canonicalStringFor(message: Partial<SnsMessage>): string {
  const lines: string[] = [];
  const push = (key: string, value: string | undefined) => {
    if (value === undefined) return;
    lines.push(`${key}\n${value}\n`);
  };

  if (message.Type === 'SubscriptionConfirmation' || message.Type === 'UnsubscribeConfirmation') {
    push('Message', message.Message);
    push('MessageId', message.MessageId);
    push('SubscribeURL', message.SubscribeURL);
    push('Timestamp', message.Timestamp);
    push('Token', message.Token);
    push('TopicArn', message.TopicArn);
    push('Type', message.Type);
  } else {
    push('Message', message.Message);
    push('MessageId', message.MessageId);
    push('Subject', message.Subject);
    push('Timestamp', message.Timestamp);
    push('TopicArn', message.TopicArn);
    push('Type', message.Type);
  }
  return lines.join('');
}

function sign(message: Partial<SnsMessage>, algorithm: 'RSA-SHA1' | 'RSA-SHA256' = 'RSA-SHA1'): string {
  return crypto.createSign(algorithm).update(canonicalStringFor(message), 'utf8').sign(privateKey, 'base64');
}

function baseNotification(overrides: Partial<SnsMessage> = {}): SnsMessage {
  const partial: Partial<SnsMessage> = {
    Type: 'Notification',
    MessageId: 'msg-1',
    TopicArn: 'arn:aws:sns:ap-south-1:111111111111:ses-events',
    Message: '{"eventType":"Bounce"}',
    Timestamp: '2026-08-21T00:00:00.000Z',
    SignatureVersion: '1',
    SigningCertURL: TRUSTED_CERT_URL,
    ...overrides,
  };
  return { ...partial, Signature: sign(partial) } as SnsMessage;
}

describe('snsSignatureVerifier', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    resetSnsCertCache();
    fetchSpy = jest.spyOn(global, 'fetch' as any).mockImplementation(async (url: any) => {
      if (String(url) === TRUSTED_CERT_URL) {
        return { ok: true, text: async () => publicKey } as any;
      }
      return { ok: false, status: 404 } as any;
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('accepts a genuinely signed Notification message (no Subject)', async () => {
    const message = baseNotification();
    await expect(verifySnsMessage(message)).resolves.toBe(true);
  });

  it('accepts a genuinely signed Notification message with a Subject', async () => {
    const message = baseNotification({ Subject: 'Amazon SES Email Event Notification' });
    await expect(verifySnsMessage(message)).resolves.toBe(true);
  });

  it('accepts a genuinely signed SubscriptionConfirmation message', async () => {
    const partial: Partial<SnsMessage> = {
      Type: 'SubscriptionConfirmation',
      MessageId: 'msg-2',
      TopicArn: 'arn:aws:sns:ap-south-1:111111111111:ses-events',
      Message: 'You have chosen to subscribe to the topic...',
      Timestamp: '2026-08-21T00:00:00.000Z',
      Token: 'token-abc',
      SubscribeURL: 'https://sns.ap-south-1.amazonaws.com/?Action=ConfirmSubscription&TopicArn=...&Token=token-abc',
      SignatureVersion: '1',
      SigningCertURL: TRUSTED_CERT_URL,
    };
    const message = { ...partial, Signature: sign(partial) } as SnsMessage;
    await expect(verifySnsMessage(message)).resolves.toBe(true);
  });

  it('accepts SignatureVersion 2 (SHA-256)', async () => {
    const partial: Partial<SnsMessage> = {
      Type: 'Notification',
      MessageId: 'msg-3',
      TopicArn: 'arn:aws:sns:ap-south-1:111111111111:ses-events',
      Message: '{"eventType":"Complaint"}',
      Timestamp: '2026-08-21T00:00:00.000Z',
      SignatureVersion: '2',
      SigningCertURL: TRUSTED_CERT_URL,
    };
    const message = { ...partial, Signature: sign(partial, 'RSA-SHA256') } as SnsMessage;
    await expect(verifySnsMessage(message)).resolves.toBe(true);
  });

  it('rejects a message whose body was tampered with after signing', async () => {
    const message = baseNotification();
    message.Message = '{"eventType":"Bounce","tampered":true}';
    await expect(verifySnsMessage(message)).resolves.toBe(false);
  });

  it('rejects an untrusted SigningCertURL without ever fetching it (SSRF guard)', async () => {
    const message = baseNotification({ SigningCertURL: 'https://evil.example.com/cert.pem' });
    await expect(verifySnsMessage(message)).resolves.toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects a non-https SigningCertURL', async () => {
    const message = baseNotification({ SigningCertURL: 'http://sns.ap-south-1.amazonaws.com/cert.pem' });
    await expect(verifySnsMessage(message)).resolves.toBe(false);
  });

  it('rejects an unsupported SignatureVersion', async () => {
    const message = baseNotification({ SignatureVersion: '3' });
    await expect(verifySnsMessage(message)).resolves.toBe(false);
  });

  it('rejects a message missing a required field', async () => {
    const message = baseNotification();
    delete (message as any).MessageId;
    await expect(verifySnsMessage(message)).resolves.toBe(false);
  });

  it('caches the fetched certificate across calls to the same URL', async () => {
    await verifySnsMessage(baseNotification({ MessageId: 'cache-1' }));
    await verifySnsMessage(baseNotification({ MessageId: 'cache-2' }));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
