/**
 * Phase 8, Wave A — audit viewer backend + the unaudited-mutation safety net.
 *
 * Covers the phase's own criterion ("random mutating endpoints all produce
 * audit rows") two ways: (1) the GET /api/v1/audit read path against rows
 * written by the pre-existing audit() helper, filtered/paginated correctly,
 * admin-only; (2) the new auditSafetyNet middleware, tested in isolation
 * against a minimal app so the pass/skip logic (explicit audit() call,
 * exempt paths, error responses, GET requests) is unambiguous.
 */
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { AuditLog } from '../../models/AuditLog';
import { generateAccessToken } from '../../services/jwtService';
import { audit } from '../../services/auditService';
import { auditSafetyNet } from '../../middleware/auditSafetyNet';
import { markAudited } from '../../middleware/auditContext';

process.env.RESEND_API_KEY = '';

async function makeUser(role: 'admin' | 'faculty' | 'student'): Promise<any> {
  return User.create({
    name: `${role}-user`,
    email: `${role}-${Date.now()}-${Math.random().toString(36).slice(2)}@srmap.edu.in`,
    googleId: `g-${Date.now()}-${Math.random()}`,
    role,
    ...(role === 'faculty' ? { facultyId: `EMP${Math.floor(Math.random() * 1e5)}` } : {}),
    ...(role === 'student' ? { studentId: `AP2022${Math.floor(Math.random() * 1e6)}` } : {}),
  });
}

function tokenFor(user: any): string {
  return generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: user.role });
}

describe('P8 Wave A — audit viewer + safety net', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), AuditLog.deleteMany({})]);
  });

  describe('GET /api/v1/audit', () => {
    it('rejects unauthenticated and non-admin requests', async () => {
      const faculty = await makeUser('faculty');
      await request(app).get('/api/v1/audit').expect(401);
      await request(app).get('/api/v1/audit').set('Authorization', `Bearer ${tokenFor(faculty)}`).expect(403);
    });

    it('lists, filters by entity/action/date, and paginates admin-visible rows', async () => {
      const admin = await makeUser('admin');
      const other = await makeUser('faculty');

      await audit({ actor: { userId: other._id, email: other.email, role: 'faculty' }, action: 'project.create', entity: 'Project', entityId: 'p1' });
      await audit({ actor: { userId: other._id, email: other.email, role: 'faculty' }, action: 'project.update', entity: 'Project', entityId: 'p1', before: { title: 'A' }, after: { title: 'B' } });
      await audit({ actor: null, action: 'seed.run', entity: 'SystemConfig' });

      const all = await request(app).get('/api/v1/audit').set('Authorization', `Bearer ${tokenFor(admin)}`).expect(200);
      expect(all.body.data.total).toBe(3);
      expect(all.body.data.logs).toHaveLength(3);

      const byEntity = await request(app).get('/api/v1/audit').query({ entity: 'Project' }).set('Authorization', `Bearer ${tokenFor(admin)}`).expect(200);
      expect(byEntity.body.data.total).toBe(2);

      const byAction = await request(app).get('/api/v1/audit').query({ action: 'update' }).set('Authorization', `Bearer ${tokenFor(admin)}`).expect(200);
      expect(byAction.body.data.total).toBe(1);
      expect(byAction.body.data.logs[0].before).toEqual({ title: 'A' });
      expect(byAction.body.data.logs[0].after).toEqual({ title: 'B' });

      const paged = await request(app).get('/api/v1/audit').query({ limit: 1, skip: 1 }).set('Authorization', `Bearer ${tokenFor(admin)}`).expect(200);
      expect(paged.body.data.logs).toHaveLength(1);
      expect(paged.body.data.total).toBe(3);
    });

    it('serves distinct entity/action facets and a CSV export', async () => {
      const admin = await makeUser('admin');
      await audit({ actor: null, action: 'seed.run', entity: 'SystemConfig' });
      await audit({ actor: null, action: 'project.create', entity: 'Project' });

      const facets = await request(app).get('/api/v1/audit/facets').set('Authorization', `Bearer ${tokenFor(admin)}`).expect(200);
      expect(facets.body.data.entities.sort()).toEqual(['Project', 'SystemConfig']);
      expect(facets.body.data.actions).toContain('seed.run');

      const csv = await request(app).get('/api/v1/audit/export.csv').set('Authorization', `Bearer ${tokenFor(admin)}`).expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.text.split('\r\n')[0]).toBe('Timestamp,Actor Email,Actor Role,Action,Entity,Entity ID,Term ID,IP');
      expect(csv.text).toContain('seed.run');
    });
  });

  describe('auditSafetyNet middleware', () => {
    function buildTestApp() {
      const testApp = express();
      testApp.use(express.json());
      testApp.use(auditSafetyNet);

      testApp.post('/explicit', async (_req, res) => {
        await audit({ actor: null, action: 'explicit.create', entity: 'Test' });
        res.status(201).json({ ok: true });
      });

      testApp.post('/forgotten', async (_req, res) => {
        res.status(201).json({ ok: true });
      });

      testApp.post('/api/v1/notifications/1/read', async (_req, res) => {
        res.status(200).json({ ok: true });
      });

      testApp.post('/failed', async (_req, res) => {
        res.status(400).json({ ok: false });
      });

      testApp.get('/read-only', async (_req, res) => {
        res.status(200).json({ ok: true });
      });

      return testApp;
    }

    it('does not double-log when the handler already called audit()', async () => {
      const testApp = buildTestApp();
      await request(testApp).post('/explicit').expect(201);
      await new Promise((r) => setTimeout(r, 50)); // let the res 'finish' listener run
      const rows = await AuditLog.find({ entity: 'Test' });
      expect(rows).toHaveLength(1);
      expect(rows[0].action).toBe('explicit.create');
    });

    it('writes a fallback row for a mutation nobody audited', async () => {
      const testApp = buildTestApp();
      await request(testApp).post('/forgotten').expect(201);
      await new Promise((r) => setTimeout(r, 50));
      const rows = await AuditLog.find({ action: 'unaudited.post' });
      expect(rows.length).toBeGreaterThanOrEqual(1);
    });

    it('does not fire for exempt paths, GET requests, or failed mutations', async () => {
      const testApp = buildTestApp();
      const before = await AuditLog.countDocuments({});
      await request(testApp).post('/api/v1/notifications/1/read').expect(200);
      await request(testApp).get('/read-only').expect(200);
      await request(testApp).post('/failed').expect(400);
      await new Promise((r) => setTimeout(r, 50));
      const after = await AuditLog.countDocuments({});
      expect(after).toBe(before);
    });

    it('markAudited() is a safe no-op outside a request context', () => {
      expect(() => markAudited()).not.toThrow();
    });
  });
});
