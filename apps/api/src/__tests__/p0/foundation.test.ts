/**
 * Phase 0 foundation tests: SystemConfig-driven email rules, audit helper,
 * payload guard, and the notification skeleton (log-only mode).
 */
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { AuditLog } from '../../models/AuditLog';
import { Notification } from '../../models/Notification';
import { User } from '../../models/User';
import {
  isEmailAllowed,
  getEffectiveSystemConfig,
  invalidateSystemConfigCache,
} from '../../services/systemConfigService';
import { audit } from '../../services/auditService';
import { payloadGuard } from '../../middleware/payloadGuard';
import { sendNotification } from '../../services/notifications/notificationService';
import { renderTemplate, escapeHtml } from '../../services/notifications/templates';

describe('P0 foundation', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      SystemConfig.deleteMany({}),
      AuditLog.deleteMany({}),
      Notification.deleteMany({}),
      User.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
  });

  describe('systemConfigService', () => {
    it('falls back to bootstrap defaults when no config exists', async () => {
      const config = await getEffectiveSystemConfig();
      expect(config.persisted).toBe(false);
      expect(config.allowedEmailDomains).toContain('srmap.edu.in');
    });

    it('allows domain emails and allowlisted emails, rejects others (D2)', async () => {
      await SystemConfig.create({
        instituteId: process.env.TEST_INSTITUTE_ID,
        instituteName: 'Test University',
        allowedEmailDomains: ['srmap.edu.in'],
        allowlistEmails: ['patelpoojan308@gmail.com'],
      });
      invalidateSystemConfigCache();

      expect(await isEmailAllowed('someone@srmap.edu.in')).toBe(true);
      expect(await isEmailAllowed('PATELPOOJAN308@GMAIL.COM')).toBe(true);
      expect(await isEmailAllowed('intruder@gmail.com')).toBe(false);
      expect(await isEmailAllowed('someone@other.edu')).toBe(false);
    });

    it('drives the User email validator', async () => {
      await SystemConfig.create({
        instituteId: process.env.TEST_INSTITUTE_ID,
        instituteName: 'Test University',
        allowedEmailDomains: ['srmap.edu.in'],
        allowlistEmails: ['patelpoojan308@gmail.com'],
      });
      invalidateSystemConfigCache();

      const allowlisted = new User({
        googleId: 'g-1',
        email: 'patelpoojan308@gmail.com',
        role: 'admin',
      });
      await expect(allowlisted.save()).resolves.toBeDefined();

      const outsider = new User({
        googleId: 'g-2',
        email: 'intruder@gmail.com',
        role: 'admin',
      });
      await expect(outsider.save()).rejects.toThrow(/Email domain is not allowed/);
    });
  });

  describe('audit()', () => {
    it('writes an audit document with actor and diff', async () => {
      await audit({
        actor: { userId: new mongoose.Types.ObjectId(), email: 'admin@srmap.edu.in', role: 'admin' },
        action: 'system-config.update',
        entity: 'SystemConfig',
        entityId: 'abc123',
        before: { instituteName: 'Old' },
        after: { instituteName: 'New' },
      });

      const doc = await AuditLog.findOne({ action: 'system-config.update' });
      expect(doc).not.toBeNull();
      expect(doc!.actor.kind).toBe('user');
      expect(doc!.actor.email).toBe('admin@srmap.edu.in');
      expect((doc!.before as any).instituteName).toBe('Old');
      expect((doc!.after as any).instituteName).toBe('New');
    });

    it('records system actions and never throws', async () => {
      await expect(audit({
        actor: null,
        action: 'seed.run',
        entity: 'Database',
        after: { seeded: true },
      })).resolves.toBeUndefined();

      const doc = await AuditLog.findOne({ action: 'seed.run' });
      expect(doc!.actor.kind).toBe('system');
    });
  });

  describe('payloadGuard', () => {
    const buildApp = () => {
      const app = express();
      app.use(express.json({ limit: '1mb' }));
      app.use(payloadGuard());
      app.post('/echo', (req, res) => res.json({ ok: true, keys: Object.keys(req.body) }));
      return app;
    };

    it('lets normal payloads through', async () => {
      const res = await request(buildApp())
        .post('/echo')
        .send({ description: 'a'.repeat(500), nested: { note: 'fine' } });
      expect(res.status).toBe(200);
    });

    it('rejects oversized string fields with a clear 400', async () => {
      const res = await request(buildApp())
        .post('/echo')
        .send({ description: 'a'.repeat(30_000) });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('PAYLOAD_FIELD_TOO_LARGE');
      expect(res.body.error.details.field).toBe('description');
    });

    it('rejects oversized nested fields with the full path', async () => {
      const res = await request(buildApp())
        .post('/echo')
        .send({ outer: { list: ['ok', 'b'.repeat(25_000)] } });
      expect(res.status).toBe(400);
      expect(res.body.error.details.field).toBe('outer.list[1]');
    });
  });

  describe('notification skeleton', () => {
    it('creates in-app + logged email notifications in log-only mode', async () => {
      const user = await User.create({
        googleId: 'g-notify',
        email: 'student@srmap.edu.in',
        role: 'student',
        instituteId: process.env.TEST_INSTITUTE_ID,
      });

      const result = await sendNotification({
        userId: user._id,
        templateKey: 'system.test',
        data: { marker: 'p0-check' },
      });

      expect(result.errors).toHaveLength(0);
      const inApp = await Notification.findOne({ channel: 'in-app' });
      expect(inApp!.status).toBe('sent');
      expect(inApp!.body).toContain('p0-check');
      // channelPolicy.ts: an unlisted template key (system.test is a diagnostic-only key with
      // no real call site) defaults to in-app only — Resend is costly, so nothing not explicitly
      // forced/opted into email gets one, matching the lockout-export "Resend-thrifty" redesign.
      // Log-only-adapter coverage for a real email-eligible key lives in
      // institutes/pocEmailOtp.test.ts (onboarding.email-otp, EMAIL_ONLY-forced).
      const email = await Notification.findOne({ channel: 'email' });
      expect(email).toBeNull();
    });

    it('fails soft on unknown template keys', async () => {
      const result = await sendNotification({
        email: 'x@srmap.edu.in',
        templateKey: 'does.not.exist',
      });
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.notifications).toHaveLength(0);
    });

    it('escapes user input in templates', () => {
      const rendered = renderTemplate('generic', {
        subject: 'Hi',
        message: '<script>alert(1)</script>',
      });
      expect(rendered.html).not.toContain('<script>');
      expect(escapeHtml('<b>&"\'')).toBe('&lt;b&gt;&amp;&quot;&#39;');
    });
  });
});
