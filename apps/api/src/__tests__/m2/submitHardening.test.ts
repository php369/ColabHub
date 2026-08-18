/**
 * M2 hardening: public/disposable email domains are rejected as an institution's own
 * `emailDomains` at submit time (not just displayed as an inline warning — the server is the
 * actual boundary), and a self-serve submission emails the point of contact a way back to their
 * own enrollment link.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { Institute } from '../../models/Institute';
import { Notification } from '../../models/Notification';
import { invalidateInstituteCache } from '../../services/instituteService';
import { verifyInstitutePocContactInTests } from '../helpers/pocOtpTestHelpers';

describe('M2 — submit hardening', () => {
  const app = createApp();
  const domain = (label: string) => `m2-submit-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;
  const cleanupIds: mongoose.Types.ObjectId[] = [];
  const cleanupEmails: string[] = [];

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  afterEach(async () => {
    if (cleanupIds.length) {
      await Institute.deleteMany({ _id: { $in: cleanupIds } });
      cleanupIds.length = 0;
    }
    if (cleanupEmails.length) {
      await Notification.deleteMany({ email: { $in: cleanupEmails } });
      cleanupEmails.length = 0;
    }
    invalidateInstituteCache();
  });

  function basePayload(overrides: Record<string, unknown>) {
    return {
      name: 'M2 Submit Hardening University',
      shortName: 'M2SH',
      website: 'https://example.edu',
      pointOfContact: { name: 'Test POC', email: 'poc@example.edu', phone: '9876500009' },
      studentIdFormat: { mask: 'STU###', example: 'STU123' },
      facultyIdFormat: { mask: 'FAC###', example: 'FAC123' },
      timezone: 'Asia/Kolkata',
      mobileCountryCode: '+91',
      billToUniversity: false,
      payerAddress: { line1: '1 Test Street', city: 'Amaravati', state: 'Andhra Pradesh', pin: '522001' },
      ...overrides,
    };
  }

  async function startSelfServe(tier: 'standard' | 'institution'): Promise<string> {
    const startRes = await request(app).post('/api/v1/institutes/onboarding/start').send({ tier });
    return startRes.body.data.token as string;
  }

  // These four cases all share a single `/onboarding/start` token: every one of them fails
  // domain validation before the route ever sets `submittedAt`, so the row never locks and can
  // be resubmitted against. Kept to one `/start` call (rather than four) to stay well under
  // enrollmentStartRateLimiter's 5-per-15min-per-IP ceiling shared by the whole test file.
  describe('domain rejection (shared token — none of these submits ever succeeds)', () => {
    let token: string;

    beforeAll(async () => {
      token = await startSelfServe('standard');
    });

    afterAll(async () => {
      const institute = await Institute.findOne({ enrollmentToken: token });
      if (institute) cleanupIds.push(institute._id);
    });

    it('rejects a public webmail domain (gmail.com) as the institution\'s own emailDomains', async () => {
      const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
        basePayload({ emailDomains: ['gmail.com'], pointOfContact: { name: 'Test POC', email: 'poc@gmail.com', phone: '9876500001' } })
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('PUBLIC_EMAIL_DOMAIN_NOT_ALLOWED');
      expect(res.body.error.publicDomains).toEqual(['gmail.com']);

      const institute = await Institute.findOne({ enrollmentToken: token });
      expect(institute!.submittedAt).toBeUndefined();
    });

    it('rejects a subdomain of a public provider (mail.yahoo.com)', async () => {
      const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
        basePayload({ emailDomains: ['mail.yahoo.com'], pointOfContact: { name: 'Test POC', email: 'poc@mail.yahoo.com', phone: '9876500002' } })
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('PUBLIC_EMAIL_DOMAIN_NOT_ALLOWED');
    });

    it('rejects a disposable/temp-mail domain (mailinator.com)', async () => {
      const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
        basePayload({ emailDomains: ['mailinator.com'], pointOfContact: { name: 'Test POC', email: 'poc@mailinator.com', phone: '9876500003' } })
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('PUBLIC_EMAIL_DOMAIN_NOT_ALLOWED');
    });

    it('accepts a real institutional domain and reports every blocked one when several are mixed', async () => {
      const realDomain = domain('real');
      const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
        basePayload({
          emailDomains: [realDomain, 'gmail.com', 'yahoo.com'],
          pointOfContact: { name: 'Test POC', email: `poc@${realDomain}`, phone: '9876500004' },
        })
      );
      expect(res.status).toBe(400);
      expect(res.body.error.publicDomains.sort()).toEqual(['gmail.com', 'yahoo.com']);
    });
  });

  it('succeeds with a genuine institutional domain', async () => {
    const realDomain = domain('genuine');
    const pocEmail = `poc@${realDomain}`;
    const token = await startSelfServe('standard');
    await verifyInstitutePocContactInTests(app, token, pocEmail, '9876500005');
    const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
      basePayload({ emailDomains: [realDomain], pointOfContact: { name: 'Test POC', email: pocEmail, phone: '9876500005' } })
    );
    expect(res.status).toBe(200);

    const institute = await Institute.findOne({ enrollmentToken: token });
    cleanupIds.push(institute!._id);
    expect(institute!.submittedAt).toBeDefined();
  });

  it('emails the point of contact a resume link after a self-serve submission succeeds', async () => {
    const realDomain = domain('resume');
    const pocEmail = `poc@${realDomain}`;
    cleanupEmails.push(pocEmail);
    const token = await startSelfServe('standard');

    await verifyInstitutePocContactInTests(app, token, pocEmail, '9876500006');
    const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
      basePayload({ emailDomains: [realDomain], pointOfContact: { name: 'Test POC', email: pocEmail, phone: '9876500006' } })
    );
    expect(res.status).toBe(200);

    const institute = await Institute.findOne({ enrollmentToken: token });
    cleanupIds.push(institute!._id);

    const notification = await Notification.findOne({ email: pocEmail, templateKey: 'enrollment.resume-link' });
    expect(notification).not.toBeNull();
  });

  it('does NOT email a resume link for a legacy admin-generated link (no requestedTier)', async () => {
    const realDomain = domain('legacy');
    const pocEmail = `poc@${realDomain}`;
    cleanupEmails.push(pocEmail);

    const institute = await Institute.create({
      name: 'Legacy Admin Link University',
      status: 'pending',
      timezone: 'Asia/Kolkata',
      requireDnsVerification: false,
      enrollmentToken: `legacy-resume-${Date.now()}`,
    });
    cleanupIds.push(institute._id);

    const res = await request(app).post(`/api/v1/institutes/onboarding/${institute.enrollmentToken}/submit`).send(
      basePayload({
        emailDomains: [realDomain],
        pointOfContact: { name: 'Test POC', email: pocEmail, phone: '9876500007' },
        // No requestedTier (older admin-generated row). Ranges are no longer collected.
      })
    );
    expect(res.status).toBe(200);

    const notification = await Notification.findOne({ email: pocEmail, templateKey: 'enrollment.resume-link' });
    expect(notification).toBeNull();
  });

  describe('Institution-tier seatLimit (shared token — failing submits never lock the row)', () => {
    let token: string;
    let pocEmail: string;
    let realDomain: string;

    beforeAll(async () => {
      realDomain = domain('seats');
      pocEmail = `poc@${realDomain}`;
      cleanupEmails.push(pocEmail);
      token = await startSelfServe('institution');
      await verifyInstitutePocContactInTests(app, token, pocEmail, '9876500008');
    });

    afterAll(async () => {
      const institute = await Institute.findOne({ enrollmentToken: token });
      if (institute) cleanupIds.push(institute._id);
    });

    it('rejects a missing seatLimit', async () => {
      const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
        basePayload({ emailDomains: [realDomain], pointOfContact: { name: 'Test POC', email: pocEmail, phone: '9876500008' } })
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('SEAT_LIMIT_REQUIRED');
    });

    it('rejects a seatLimit of 3000 (Standard\'s cap)', async () => {
      const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
        basePayload({
          emailDomains: [realDomain],
          pointOfContact: { name: 'Test POC', email: pocEmail, phone: '9876500008' },
          seatLimit: 3000,
        })
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('SEAT_LIMIT_TOO_LOW');
    });

    it('rejects a non-integer seatLimit', async () => {
      const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
        basePayload({
          emailDomains: [realDomain],
          pointOfContact: { name: 'Test POC', email: pocEmail, phone: '9876500008' },
          seatLimit: 4500.5,
        })
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('accepts a seatLimit above 3000 and persists it', async () => {
      const res = await request(app).post(`/api/v1/institutes/onboarding/${token}/submit`).send(
        basePayload({
          emailDomains: [realDomain],
          pointOfContact: { name: 'Test POC', email: pocEmail, phone: '9876500008' },
          seatLimit: 4500,
        })
      );
      expect(res.status).toBe(200);
      const institute = await Institute.findOne({ enrollmentToken: token });
      expect(institute!.seatLimit).toBe(4500);
    });
  });
});
