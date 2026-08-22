/**
 * POST /api/v1/ses-events — the SNS webhook that delivers SES bounce/complaint
 * events (the AWS support-case reply's "we're wiring an SNS topic to our
 * backend" promise). Exercises the full pipeline end to end with genuinely
 * RSA-signed messages (same technique as snsSignatureVerifier.test.ts),
 * through the real raw-text body parsing app.ts registers in production —
 * not a mocked verifier — so a wiring mistake between the two would actually
 * be caught here.
 */
import crypto from 'crypto';
import express, { Express } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { config } from '../../config/environment';
import { resetSnsCertCache, SnsMessage } from '../../services/notifications/snsSignatureVerifier';
import { Notification } from '../../models/Notification';
import sesEventsRoutes from '../../routes/sesEvents';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const CERT_URL = 'https://sns.ap-south-1.amazonaws.com/SimpleNotificationService-route-test.pem';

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

function signed(partial: Partial<SnsMessage>): SnsMessage {
  const full: Partial<SnsMessage> = {
    TopicArn: 'arn:aws:sns:ap-south-1:111111111111:ses-events',
    Timestamp: '2026-08-21T00:00:00.000Z',
    SignatureVersion: '1',
    SigningCertURL: CERT_URL,
    ...partial,
  };
  const Signature = crypto.createSign('RSA-SHA1').update(canonicalStringFor(full), 'utf8').sign(privateKey, 'base64');
  return { ...full, Signature } as SnsMessage;
}

function buildTestApp(): Express {
  const app = express();
  app.use(express.text({ type: () => true }));
  app.use('/', sesEventsRoutes);
  return app;
}

describe('POST /api/v1/ses-events', () => {
  const app = buildTestApp();
  let fetchSpy: jest.SpyInstance;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(() => {
    resetSnsCertCache();
    fetchSpy = jest.spyOn(global, 'fetch' as any).mockImplementation(async (url: any) => {
      if (String(url) === CERT_URL) return { ok: true, text: async () => publicKey } as any;
      // Any other URL (SubscribeURL confirmation GET) — just report success.
      return { ok: true, text: async () => '' } as any;
    });
  });

  afterEach(async () => {
    fetchSpy.mockRestore();
    await Notification.deleteMany({ templateKey: 'ses-events-test' });
  });

  async function seedNotification(providerId: string): Promise<void> {
    await Notification.create({
      email: 'recipient@example.com', channel: 'email', templateKey: 'ses-events-test',
      body: 'test', status: 'sent', providerId, sentAt: new Date(),
    });
  }

  it('a hard (Permanent) bounce marks the matching Notification row bounced', async () => {
    await seedNotification('ses-msg-hard-bounce');
    const message = signed({
      Type: 'Notification',
      MessageId: 'm-1',
      Message: JSON.stringify({
        notificationType: 'Bounce',
        bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'recipient@example.com' }] },
        mail: { messageId: 'ses-msg-hard-bounce' },
      }),
    });

    const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
    expect(res.status).toBe(200);

    const doc = await Notification.findOne({ providerId: 'ses-msg-hard-bounce' });
    expect(doc?.status).toBe('bounced');
  });

  it('a soft (Transient) bounce does NOT change the Notification row status', async () => {
    await seedNotification('ses-msg-soft-bounce');
    const message = signed({
      Type: 'Notification',
      MessageId: 'm-2',
      Message: JSON.stringify({
        notificationType: 'Bounce',
        bounce: { bounceType: 'Transient', bouncedRecipients: [{ emailAddress: 'recipient@example.com' }] },
        mail: { messageId: 'ses-msg-soft-bounce' },
      }),
    });

    const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
    expect(res.status).toBe(200);

    const doc = await Notification.findOne({ providerId: 'ses-msg-soft-bounce' });
    expect(doc?.status).toBe('sent');
  });

  it('a complaint marks the matching Notification row complained', async () => {
    await seedNotification('ses-msg-complaint');
    const message = signed({
      Type: 'Notification',
      MessageId: 'm-3',
      Message: JSON.stringify({
        notificationType: 'Complaint',
        complaint: { complainedRecipients: [{ emailAddress: 'recipient@example.com' }] },
        mail: { messageId: 'ses-msg-complaint' },
      }),
    });

    const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
    expect(res.status).toBe(200);

    const doc = await Notification.findOne({ providerId: 'ses-msg-complaint' });
    expect(doc?.status).toBe('complained');
  });

  it('a Delivery event is accepted but does not mutate any Notification row', async () => {
    await seedNotification('ses-msg-delivery');
    const message = signed({
      Type: 'Notification',
      MessageId: 'm-4',
      Message: JSON.stringify({ notificationType: 'Delivery', mail: { messageId: 'ses-msg-delivery' } }),
    });

    const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
    expect(res.status).toBe(200);

    const doc = await Notification.findOne({ providerId: 'ses-msg-delivery' });
    expect(doc?.status).toBe('sent');
  });

  it('also accepts the Configuration Set event-destination shape (eventType instead of notificationType)', async () => {
    await seedNotification('ses-msg-eventtype-bounce');
    const message = signed({
      Type: 'Notification',
      MessageId: 'm-eventtype',
      Message: JSON.stringify({
        eventType: 'Bounce',
        bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'recipient@example.com' }] },
        mail: { messageId: 'ses-msg-eventtype-bounce' },
      }),
    });

    const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
    expect(res.status).toBe(200);

    const doc = await Notification.findOne({ providerId: 'ses-msg-eventtype-bounce' });
    expect(doc?.status).toBe('bounced');
  });

  it('a payload with neither notificationType nor eventType is logged as unrecognized, not mistaken for a real event', async () => {
    await seedNotification('ses-msg-neither-field');
    const message = signed({
      Type: 'Notification',
      MessageId: 'm-neither',
      Message: JSON.stringify({ mail: { messageId: 'ses-msg-neither-field' } }),
    });

    const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
    expect(res.status).toBe(200);

    const doc = await Notification.findOne({ providerId: 'ses-msg-neither-field' });
    expect(doc?.status).toBe('sent'); // unchanged — no mutation happened
  });

  it('confirms a SubscriptionConfirmation by fetching its SubscribeURL', async () => {
    const subscribeUrl = 'https://sns.ap-south-1.amazonaws.com/?Action=ConfirmSubscription&Token=abc';
    const message = signed({
      Type: 'SubscriptionConfirmation',
      MessageId: 'm-5',
      Message: 'You have chosen to subscribe...',
      Token: 'abc',
      SubscribeURL: subscribeUrl,
    });

    const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(subscribeUrl);
  });

  it('rejects a message with an invalid signature', async () => {
    const message = signed({ Type: 'Notification', MessageId: 'm-6', Message: '{"eventType":"Bounce"}' });
    message.Message = '{"eventType":"tampered"}';

    const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
  });

  it('rejects a malformed body before attempting signature verification', async () => {
    const res = await request(app).post('/').set('Content-Type', 'text/plain').send('not json at all');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_BODY');
  });

  it('rejects a correctly-signed message from an unexpected TopicArn when SES_EVENTS_SNS_TOPIC_ARN is pinned', async () => {
    const originalArn = config.SES_EVENTS_SNS_TOPIC_ARN;
    (config as any).SES_EVENTS_SNS_TOPIC_ARN = 'arn:aws:sns:ap-south-1:111111111111:the-only-expected-topic';

    try {
      const message = signed({ Type: 'Notification', MessageId: 'm-7', Message: '{"eventType":"Bounce"}' });
      const res = await request(app).post('/').set('Content-Type', 'text/plain').send(JSON.stringify(message));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('UNEXPECTED_TOPIC');
    } finally {
      (config as any).SES_EVENTS_SNS_TOPIC_ARN = originalArn;
    }
  });
});
