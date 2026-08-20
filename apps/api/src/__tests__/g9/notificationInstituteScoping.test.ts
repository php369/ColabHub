/**
 * G9 route/service-level coverage (docs/plan/GENERALIZATION_PLAN.md):
 *  - Two institutes can have different channel matrices for the same
 *    template key without collision (the plan's exact verification
 *    criterion) — proved through the real admin routes, not a direct model
 *    write.
 *  - sendNotification() resolves the *recipient's* institute matrix, not
 *    whichever institute happens to be sole/first — a student at institute B
 *    is unaffected by institute A admin's edits, and vice versa.
 *  - purgeExpiredNotifications() applies each institute's own retention
 *    window only to that institute's own users' notifications.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { SystemConfig } from '../../models/SystemConfig';
import { Notification } from '../../models/Notification';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { sendNotification } from '../../services/notifications/notificationService';
import { purgeExpiredNotifications } from '../../services/notifications/retentionService';

process.env.RESEND_API_KEY = '';

describe('G9 — Notification Rules institute scoping', () => {
  const app = createApp();
  let instituteA: mongoose.Types.ObjectId;
  let instituteB: mongoose.Types.ObjectId;
  let domainA: string;
  let domainB: string;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    domainA = `g9a-${Date.now()}.example`;
    domainB = `g9b-${Date.now()}.example`;
    const [a, b] = await Institute.create([
      { name: 'G9 Test University A', status: 'active', emailDomains: [domainA], timezone: 'Asia/Kolkata' },
      { name: 'G9 Test University B', status: 'active', emailDomains: [domainB], timezone: 'Asia/Kolkata' },
    ]);
    instituteA = a._id;
    instituteB = b._id;
    await SystemConfig.create({ instituteId: instituteA, instituteName: a.name, allowedEmailDomains: [domainA] });
    await SystemConfig.create({ instituteId: instituteB, instituteName: b.name, allowedEmailDomains: [domainB] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await SystemConfig.deleteMany({ instituteId: { $in: [instituteA, instituteB] } });
    await Notification.deleteMany({});
    await Institute.deleteMany({ _id: { $in: [instituteA, instituteB] } });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);
  });

  async function adminToken(): Promise<string> {
    const admin = await User.create({
      name: 'G9 Test Admin', email: `g9-admin-${Date.now()}@srmap.edu.in`,
      googleId: `g-g9-admin-${Date.now()}`, role: 'admin',
    });
    return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  }

  async function makeStudent(instituteId: mongoose.Types.ObjectId, domain: string): Promise<any> {
    return User.create({
      name: 'G9 Test Student', email: `g9-student-${Date.now()}-${Math.random().toString(36).slice(2)}@${domain}`,
      googleId: `g-g9-student-${Date.now()}-${Math.random()}`, role: 'student', instituteId,
    });
  }

  it('lets two institutes set different channel matrices for the same template key without collision', async () => {
    const token = await adminToken();

    const resA = await request(app)
      .put(`/api/v1/admin/notification-channels?instituteId=${instituteA}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ channels: { 'system.test': { inApp: true, email: false } } });
    const resB = await request(app)
      .put(`/api/v1/admin/notification-channels?instituteId=${instituteB}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ channels: { 'system.test': { inApp: false, email: true } } });

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    const getA = await request(app)
      .get(`/api/v1/admin/notification-channels?instituteId=${instituteA}`)
      .set('Authorization', `Bearer ${token}`);
    const getB = await request(app)
      .get(`/api/v1/admin/notification-channels?instituteId=${instituteB}`)
      .set('Authorization', `Bearer ${token}`);

    // channelPolicy.ts's lockInApp/lockEmail flags ride along on every entry (false here —
    // 'system.test' isn't in any forced set) so the frontend can render "locked" chips; the
    // institute-isolation behavior under test is the inApp/email values themselves.
    expect(getA.body.data.channels['system.test']).toEqual({ inApp: true, email: false, lockInApp: false, lockEmail: false });
    expect(getB.body.data.channels['system.test']).toEqual({ inApp: false, email: true, lockInApp: false, lockEmail: false });
  });

  it('sendNotification() resolves the recipient\'s own institute matrix', async () => {
    await SystemConfig.updateOne(
      { instituteId: instituteA },
      { $set: { notificationChannels: [{ templateKey: 'system.test', inApp: true, email: false }] } }
    );
    await SystemConfig.updateOne(
      { instituteId: instituteB },
      { $set: { notificationChannels: [{ templateKey: 'system.test', inApp: false, email: true }] } }
    );
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);

    const studentA = await makeStudent(instituteA, domainA);
    const studentB = await makeStudent(instituteB, domainB);

    const resultA = await sendNotification({ userId: studentA._id, templateKey: 'system.test', data: {} });
    const resultB = await sendNotification({ userId: studentB._id, templateKey: 'system.test', data: {} });

    expect(resultA.notifications.map((n) => n.channel)).toEqual(['in-app']);
    expect(resultB.notifications.map((n) => n.channel)).toEqual(['email']);
  });

  it('purgeExpiredNotifications() applies each institute\'s own retention window to only its own users', async () => {
    await SystemConfig.updateOne(
      { instituteId: instituteA },
      { $set: { notificationRetention: { readDays: 1, allDays: 2 } } }
    );
    await SystemConfig.updateOne(
      { instituteId: instituteB },
      { $set: { notificationRetention: { readDays: 365, allDays: 730 } } }
    );
    invalidateSystemConfigCache(instituteA);
    invalidateSystemConfigCache(instituteB);

    const studentA = await makeStudent(instituteA, domainA);
    const studentB = await makeStudent(instituteB, domainB);
    const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);

    // Mongoose's timestamps plugin re-stamps createdAt on every updateOne()
    // that goes through it, so backdating has to bypass Mongoose (same
    // workaround p8/notificationOps.test.ts uses for the same reason).
    const notifA = await Notification.create({
      userId: studentA._id, channel: 'in-app', templateKey: 'system.test',
      subject: 's', body: 'b', status: 'sent', sentAt: oldDate,
    });
    await Notification.collection.updateOne({ _id: notifA._id }, { $set: { createdAt: oldDate } });

    const notifB = await Notification.create({
      userId: studentB._id, channel: 'in-app', templateKey: 'system.test',
      subject: 's', body: 'b', status: 'sent', sentAt: oldDate,
    });
    await Notification.collection.updateOne({ _id: notifB._id }, { $set: { createdAt: oldDate } });

    await purgeExpiredNotifications();

    expect(await Notification.findById(notifA._id)).toBeNull();
    expect(await Notification.findById(notifB._id)).not.toBeNull();
  });
});
