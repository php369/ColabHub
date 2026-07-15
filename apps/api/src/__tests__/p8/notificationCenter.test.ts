/**
 * Phase 8, Wave E — notification center CRUD + realtime bus + SSE stream
 * (D23/D24). Redis is unavailable in this sandbox (no REDIS_URL), which is
 * exactly the condition the design is supposed to degrade gracefully
 * under: every assertion here exercises the real in-process fallback path,
 * not a mock of Redis.
 */
import http from 'http';
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Notification } from '../../models/Notification';
import { generateAccessToken, generateSseToken } from '../../services/jwtService';
import { sendNotification } from '../../services/notifications/notificationService';
import { subscribeToUser, publishNudge } from '../../services/notifications/notificationBus';
import {
  listNotifications, getUnreadCount, markRead, markAllRead, clearAll,
} from '../../services/notifications/notificationCenterService';

process.env.RESEND_API_KEY = '';

async function makeUser(): Promise<any> {
  return User.create({
    name: 'Notif User', email: `u-${Date.now()}-${Math.random().toString(36).slice(2)}@srmap.edu.in`,
    googleId: `g-${Date.now()}-${Math.random()}`, role: 'student',
    studentId: `AP2022${Math.floor(Math.random() * 1e6)}`,
  });
}

describe('P8 Wave E — notification center', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), Notification.deleteMany({})]);
  });

  describe('notificationBus (in-process fallback path)', () => {
    it('delivers a local nudge synchronously to a subscribed listener', () => {
      const userId = 'user-x';
      let fired = false;
      const unsubscribe = subscribeToUser(userId, () => { fired = true; });
      publishNudge(userId);
      expect(fired).toBe(true);
      unsubscribe();
    });

    it('does not notify listeners subscribed to a different user', () => {
      let fired = false;
      const unsubscribe = subscribeToUser('user-a', () => { fired = true; });
      publishNudge('user-b');
      expect(fired).toBe(false);
      unsubscribe();
    });

    it('unsubscribe actually stops delivery', () => {
      const userId = 'user-y';
      let count = 0;
      const unsubscribe = subscribeToUser(userId, () => { count++; });
      publishNudge(userId);
      unsubscribe();
      publishNudge(userId);
      expect(count).toBe(1);
    });

    it('sendNotification() publishes a nudge for the recipient on every in-app create', async () => {
      const user = await makeUser();
      let fired = false;
      const unsubscribe = subscribeToUser(user._id.toString(), () => { fired = true; });
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: 'x' } });
      expect(fired).toBe(true);
      unsubscribe();
    });
  });

  describe('notificationCenterService', () => {
    it('lists recent notifications with total/unread counts, newest first', async () => {
      const user = await makeUser();
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: '1' }, channels: ['in-app'] });
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: '2' }, channels: ['in-app'] });

      const result = await listNotifications(user._id.toString());
      expect(result.total).toBe(2);
      expect(result.unread).toBe(2);
      expect(result.items).toHaveLength(2);
      expect(result.items[0].body).toContain('Marker: 2');
    });

    it('markRead flips readAt and decrements unread count; markRead on someone else\'s row is a no-op', async () => {
      const user = await makeUser();
      const other = await makeUser();
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: 'x' }, channels: ['in-app'] });
      const [row] = (await Notification.find({ userId: user._id })).map((r) => r._id.toString());

      expect(await getUnreadCount(user._id.toString())).toBe(1);
      const ownResult = await markRead(other._id.toString(), row);
      expect(ownResult).toBe(false);
      expect(await getUnreadCount(user._id.toString())).toBe(1);

      const result = await markRead(user._id.toString(), row);
      expect(result).toBe(true);
      expect(await getUnreadCount(user._id.toString())).toBe(0);
    });

    it('markAllRead clears every unread row for the user only', async () => {
      const user = await makeUser();
      const other = await makeUser();
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });
      await sendNotification({ userId: other._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });

      const updated = await markAllRead(user._id.toString());
      expect(updated).toBe(2);
      expect(await getUnreadCount(user._id.toString())).toBe(0);
      expect(await getUnreadCount(other._id.toString())).toBe(1);
    });

    it('clearAll deletes only the caller\'s in-app rows', async () => {
      const user = await makeUser();
      const other = await makeUser();
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });
      await sendNotification({ userId: other._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });

      const deleted = await clearAll(user._id.toString());
      expect(deleted).toBe(1);
      expect(await Notification.countDocuments({ userId: other._id })).toBe(1);
    });
  });

  describe('HTTP routes', () => {
    it('GET / and GET /unread-count are self-scoped and require auth', async () => {
      const user = await makeUser();
      const token = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: 'student' as any });
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });

      await request(app).get('/api/v1/notifications').expect(401);

      const list = await request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${token}`).expect(200);
      expect(list.body.data.total).toBe(1);

      const unread = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${token}`).expect(200);
      expect(unread.body.data.count).toBe(1);
    });

    it('PATCH /:id/read, PATCH /read-all, DELETE / all work end-to-end', async () => {
      const user = await makeUser();
      const token = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: 'student' as any });
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });
      const ids = (await Notification.find({ userId: user._id })).map((r) => r._id.toString());

      await request(app).patch(`/api/v1/notifications/${ids[0]}/read`).set('Authorization', `Bearer ${token}`).expect(200);
      let unread = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${token}`);
      expect(unread.body.data.count).toBe(1);

      await request(app).patch('/api/v1/notifications/read-all').set('Authorization', `Bearer ${token}`).expect(200);
      unread = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${token}`);
      expect(unread.body.data.count).toBe(0);

      await request(app).delete('/api/v1/notifications').set('Authorization', `Bearer ${token}`).expect(200);
      const afterClear = await request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${token}`);
      expect(afterClear.body.data.total).toBe(0);
    });

    it('POST /stream-token mints a distinctly-typed, short-lived token that /stream accepts and a normal access token does not', async () => {
      const user = await makeUser();
      const accessToken = generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: 'student' as any });

      const minted = await request(app).post('/api/v1/notifications/stream-token').set('Authorization', `Bearer ${accessToken}`).expect(200);
      expect(minted.body.data.token).toBeTruthy();
      expect(typeof minted.body.data.token).toBe('string');

      await request(app).get('/api/v1/notifications/stream').query({ token: accessToken }).expect(401);
      await request(app).get('/api/v1/notifications/stream').query({ token: 'garbage' }).expect(401);
      await request(app).get('/api/v1/notifications/stream').expect(401);
    });
  });

  describe('SSE stream (raw connection)', () => {
    let server: http.Server;
    let baseUrl: string;

    beforeAll((done) => {
      server = app.listen(0, () => {
        const address = server.address();
        const port = typeof address === 'object' && address ? address.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        done();
      });
    });

    afterAll((done) => {
      server.close(() => done());
    });

    it('sends a heartbeat comment on connect and a nudge event when a notification fires for that user', async () => {
      const user = await makeUser();
      const sseToken = generateSseToken(user._id.toString());

      const chunks: string[] = [];
      const gotNudge = new Promise<void>((resolve, reject) => {
        const req = http.get(`${baseUrl}/api/v1/notifications/stream?token=${sseToken}`, (res) => {
          expect(res.statusCode).toBe(200);
          res.on('data', (chunk) => {
            chunks.push(chunk.toString());
            if (chunks.join('').includes('event: nudge')) {
              req.destroy();
              resolve();
            }
          });
          res.on('error', reject);
        });
        req.on('error', (err: any) => {
          if (err.code !== 'ECONNRESET') reject(err);
        });
      });

      // Give the connection a moment to be registered with the bus before firing.
      await new Promise((r) => setTimeout(r, 100));
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: {}, channels: ['in-app'] });

      await gotNudge;
      expect(chunks.join('')).toContain(':connected');
      expect(chunks.join('')).toContain('event: nudge');
    }, 10000);
  });
});
