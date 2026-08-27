/**
 * Phase 8 — D19 per-event-type notification channel matrix. Verifies the
 * advisor-reviewed design: the matrix is a *constraint* inside
 * sendNotification itself (not a wrapper a caller can bypass), it only ever
 * narrows a caller's requested channels (never widens), and a template key
 * absent from the matrix is unaffected.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { SystemConfig } from '../../models/SystemConfig';
import { Notification } from '../../models/Notification';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { sendNotification } from '../../services/notifications/notificationService';

process.env.RESEND_API_KEY = '';

async function makeUser(role: 'admin' | 'student' = 'student'): Promise<any> {
  return User.create({
    name: 'Test User', email: `u-${Date.now()}-${Math.random().toString(36).slice(2)}@srmap.edu.in`,
    googleId: `g-${Date.now()}-${Math.random()}`, role,
    ...(role === 'student' ? { studentId: `AP2022${Math.floor(Math.random() * 1e6)}` } : {}),
  });
}

describe('P8 — notification channel matrix (D19)', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), SystemConfig.deleteMany({}), Notification.deleteMany({})]);
    invalidateSystemConfigCache();
    await SystemConfig.create({ instituteId: process.env.TEST_INSTITUTE_ID, instituteName: 'Test University', allowedEmailDomains: ['srmap.edu.in'], allowlistEmails: [] });
    invalidateSystemConfigCache();
  });

  describe('sendNotification() channel resolution', () => {
    it('uses policy defaults when the template has no matrix entry (academic events are in-app only)', async () => {
      const user = await makeUser();
      const result = await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: 'x' } });
      expect(result.errors).toEqual([]);
      const channels = result.notifications.map((n) => n.channel).sort();
      expect(channels).toEqual(['in-app']);
    });

    it('narrows to only the matrix-allowed channels when a rule exists', async () => {
      const doc = await SystemConfig.findOne({ instituteId: process.env.TEST_INSTITUTE_ID });
      doc!.notificationChannels = [{ templateKey: 'system.test', inApp: true, email: false }];
      await doc!.save();
      invalidateSystemConfigCache();

      const user = await makeUser();
      const result = await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: 'x' } });
      expect(result.notifications.map((n) => n.channel)).toEqual(['in-app']);

      const rows = await Notification.find({ userId: user._id });
      expect(rows).toHaveLength(1);
      expect(rows[0].channel).toBe('in-app');
    });

    it('never widens: a caller requesting only in-app stays in-app even if the matrix allows email too', async () => {
      const doc = await SystemConfig.findOne({ instituteId: process.env.TEST_INSTITUTE_ID });
      doc!.notificationChannels = [{ templateKey: 'system.test', inApp: true, email: true }];
      await doc!.save();
      invalidateSystemConfigCache();

      const user = await makeUser();
      const result = await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: 'x' }, channels: ['in-app'] });
      expect(result.notifications.map((n) => n.channel)).toEqual(['in-app']);
    });

    it('can suppress a template entirely (both channels disabled)', async () => {
      const doc = await SystemConfig.findOne({ instituteId: process.env.TEST_INSTITUTE_ID });
      doc!.notificationChannels = [{ templateKey: 'system.test', inApp: false, email: false }];
      await doc!.save();
      invalidateSystemConfigCache();

      const user = await makeUser();
      const result = await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: 'x' } });
      expect(result.notifications).toEqual([]);
      expect(await Notification.countDocuments({ userId: user._id })).toBe(0);
    });
  });

  describe('admin routes', () => {
    it('GET lists every registered template key with policy defaults and lock flags', async () => {
      const admin = await makeUser('admin');
      const token = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });

      const res = await request(app).get('/api/v1/admin/notification-channels').set('Authorization', `Bearer ${token}`).expect(200);
      expect(res.body.data.channels['system.test']).toMatchObject({ inApp: true, email: false, lockInApp: false, lockEmail: false });
      expect(res.body.data.channels['application.accepted']).toMatchObject({ inApp: true, email: false });
      expect(res.body.data.channels['billing.payment-failed']).toMatchObject({ inApp: true, email: true, lockInApp: true, lockEmail: true });
      // BILLING_BOTH_DEFAULT: billing events email + in-app by default, but unlocked (admin can turn either off).
      expect(res.body.data.channels['billing.payment-succeeded']).toMatchObject({ inApp: true, email: true, lockInApp: false, lockEmail: false });
      // Platform-ops alerts to ColabHub's global admins — locked email + in-app, no per-institute toggle.
      expect(res.body.data.channels['billing.resume-requested']).toMatchObject({ inApp: true, email: true, lockInApp: true, lockEmail: true });
      expect(res.body.data.channels['billing.export-requested']).toMatchObject({ inApp: true, email: true, lockInApp: true, lockEmail: true });
      expect(res.body.data.channels['onboarding.email-otp']).toMatchObject({ inApp: false, email: true, lockInApp: true, lockEmail: true });
      expect(res.body.data.channels['digest.daily']).toBeUndefined();
    });

    it('PUT persists a partial matrix and rejects unknown template keys', async () => {
      const admin = await makeUser('admin');
      const token = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });

      const ok = await request(app).put('/api/v1/admin/notification-channels').set('Authorization', `Bearer ${token}`)
        .send({ channels: { 'system.test': { inApp: true, email: false } } }).expect(200);
      expect(ok.body.data.channels['system.test']).toEqual({ inApp: true, email: false });

      const bad = await request(app).put('/api/v1/admin/notification-channels').set('Authorization', `Bearer ${token}`)
        .send({ channels: { 'not-a-real-template': { inApp: true, email: true } } }).expect(400);
      expect(bad.body.error.code).toBe('UNKNOWN_TEMPLATE_KEY');
    });

    it('requires admin', async () => {
      const student = await makeUser('student');
      const token = generateAccessToken({ userId: student._id.toString(), email: student.email, name: student.name, role: 'student' as any });
      await request(app).get('/api/v1/admin/notification-channels').set('Authorization', `Bearer ${token}`).expect(403);
      await request(app).put('/api/v1/admin/notification-channels').set('Authorization', `Bearer ${token}`).send({ channels: {} }).expect(403);
    });
  });
});
