/**
 * Global-admin master switch for the self-serve institute-onboarding funnel
 * (PlatformOnboardingConfig singleton + middleware/onboardingGate.ts).
 *
 * Covers: the admin GET/PUT toggle, the 403 `ONBOARDING_DISABLED` gate on the
 * funnel's start/OTP/submit/checkout routes, the deliberately-ungated routes
 * (`GET /onboarding/:token` still resolves, and reports `onboardingPaused`),
 * and the fail-open default (no config doc => funnel open).
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute } from '../../models/Institute';
import { PlatformOnboardingConfig } from '../../models/PlatformOnboardingConfig';
import { generateAccessToken } from '../../services/jwtService';

describe('M2 — onboarding master switch', () => {
  const app = createApp();
  let adminToken: string;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    const uid = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const admin = await User.create({
      name: 'Master Switch Admin',
      email: `ms-admin-${uid}@srmap.edu.in`,
      googleId: `g-ms-admin-${uid}`,
      role: 'admin',
    });
    adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
  });

  afterEach(async () => {
    await PlatformOnboardingConfig.deleteMany({});
    await User.deleteMany({ email: /^ms-admin-/ });
    await Institute.deleteMany({ name: /Master Switch/ });
  });

  it('defaults to enabled with no config doc — /start and /public/onboarding-status agree', async () => {
    const status = await request(app).get('/api/v1/public/onboarding-status');
    expect(status.status).toBe(200);
    expect(status.body.data.enabled).toBe(true);

    const start = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'standard' });
    expect(start.status).toBe(201);
    expect(start.body.data.token).toBeTruthy();
  });

  it('admin GET returns the enabled default before any write', async () => {
    const res = await request(app).get('/api/v1/admin/onboarding-enabled').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.enabled).toBe(true);
  });

  it('admin PUT { enabled: false } pauses the funnel; PUT { enabled: true } reopens it', async () => {
    const pause = await request(app)
      .put('/api/v1/admin/onboarding-enabled')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: false, note: 'scheduled maintenance' });
    expect(pause.status).toBe(200);
    expect(pause.body.data.enabled).toBe(false);
    expect(pause.body.data.note).toBe('scheduled maintenance');
    expect(pause.body.data.updatedByEmail).toContain('ms-admin-');

    // Public + admin reads both reflect the pause.
    const pubPaused = await request(app).get('/api/v1/public/onboarding-status');
    expect(pubPaused.body.data.enabled).toBe(false);

    // Gated route -> 403 ONBOARDING_DISABLED.
    const blockedStart = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'standard' });
    expect(blockedStart.status).toBe(403);
    expect(blockedStart.body.error.code).toBe('ONBOARDING_DISABLED');

    const resume = await request(app)
      .put('/api/v1/admin/onboarding-enabled')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: true });
    expect(resume.status).toBe(200);
    expect(resume.body.data.enabled).toBe(true);
    expect(resume.body.data.note).toBeUndefined(); // cleared on resume

    const okStart = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'standard' });
    expect(okStart.status).toBe(201);
  });

  it('while paused, GET /onboarding/:token still resolves and flags onboardingPaused; submit/checkout are gated', async () => {
    // Create an in-flight row while the funnel is open...
    const start = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'standard' });
    const token = start.body.data.token as string;

    // ...then pause.
    await request(app)
      .put('/api/v1/admin/onboarding-enabled')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: false });

    const view = await request(app).get(`/api/v1/institutes/onboarding/${token}`);
    expect(view.status).toBe(200);
    expect(view.body.data.onboardingPaused).toBe(true);

    const submit = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send({});
    expect(submit.status).toBe(403);
    expect(submit.body.error.code).toBe('ONBOARDING_DISABLED');

    const checkoutPreview = await request(app).post(`/api/v1/institutes/onboarding/${token}/checkout/preview`).send({});
    expect(checkoutPreview.status).toBe(403);
    expect(checkoutPreview.body.error.code).toBe('ONBOARDING_DISABLED');

    const emailOtp = await request(app).post(`/api/v1/institutes/onboarding/${token}/email/send`).send({ email: 'poc@example.com' });
    expect(emailOtp.status).toBe(403);
  });

  it('while paused, the payment-settling and DNS-unlock routes are NOT gated (they get past the switch to their own checks)', async () => {
    const start = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier: 'standard' });
    const token = start.body.data.token as string;

    await request(app)
      .put('/api/v1/admin/onboarding-enabled')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: false });

    // confirm has nothing to settle here — the point is it is NOT a 403 from the master switch.
    const confirm = await request(app).post(`/api/v1/institutes/onboarding/${token}/checkout/confirm`).send({});
    expect(confirm.status).not.toBe(403);

    const verifyDns = await request(app).post(`/api/v1/institutes/onboarding/${token}/verify-dns`).send({});
    expect(verifyDns.status).not.toBe(403);
  });

  it('admin PUT rejects a non-boolean enabled and an over-long note', async () => {
    const badBool = await request(app)
      .put('/api/v1/admin/onboarding-enabled')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: 'nope' });
    expect(badBool.status).toBe(400);
    expect(badBool.body.error.code).toBe('VALIDATION_ERROR');

    const badNote = await request(app)
      .put('/api/v1/admin/onboarding-enabled')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: false, note: 'x'.repeat(501) });
    expect(badNote.status).toBe(400);
  });

  it('the admin toggle requires an admin session', async () => {
    const noAuth = await request(app).put('/api/v1/admin/onboarding-enabled').send({ enabled: false });
    expect(noAuth.status).toBe(401);
  });
});
