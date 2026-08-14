/**
 * M4 — Billing route gating under Institute.accessState (docs/plan/MONETIZATION_PLAN.md).
 * Verifies MD2's explicit requirement: an institute-admin retains billing-page access even under
 * a full `suspended-non-payment` lockout, while every other route stays blocked — the exemption
 * middleware/auth.ts adds, keyed off `req.originalUrl` (not `req.path`, which auditSafetyNet.ts's
 * own comment documents as unreliable across nested routers).
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { SystemConfig } from '../../models/SystemConfig';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';

describe('M4 — billing route gating', () => {
  const app = createApp();
  let instituteId: mongoose.Types.ObjectId;
  let adminToken: string;
  const domain = () => `m4-gating-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    const testDomain = domain();
    const institute = await Institute.create({
      name: 'M4 Gating Test University', status: 'active', emailDomains: [testDomain], timezone: 'Asia/Kolkata',
      accessState: 'suspended-non-payment',
    });
    instituteId = institute._id;
    await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [testDomain] });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());

    const admin = await User.create({
      name: 'M4 Institute Admin', email: `m4-inst-admin-${Date.now()}@${testDomain}`,
      googleId: `g-m4-inst-admin-${Date.now()}`, role: 'institute-admin', instituteId,
    });
    adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'institute-admin' as any });
  });

  afterEach(async () => {
    await User.deleteMany({ instituteId });
    await SystemConfig.deleteMany({ instituteId });
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
    invalidateSystemConfigCache(instituteId.toString());
  });

  it('lets a suspended institute-admin reach GET /billing/status', async () => {
    const res = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  it('lets a suspended institute-admin reach GET /billing/invoices', async () => {
    const res = await request(app).get('/api/v1/billing/invoices').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  it('still blocks a suspended institute-admin from an unrelated route', async () => {
    const res = await request(app).get('/api/v1/terms').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
    expect(res.body?.error?.code).toBe('INSTITUTE_SUSPENDED_NON_PAYMENT');
  });

  it('still blocks a frozen-pending-dns institute-admin from the billing routes (only suspended-non-payment is exempted)', async () => {
    await Institute.updateOne({ _id: instituteId }, { accessState: 'frozen-pending-dns' });
    invalidateInstituteCache();
    const res = await request(app).get('/api/v1/billing/status').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
    expect(res.body?.error?.code).toBe('INSTITUTE_FROZEN_PENDING_DNS');
  });
});
