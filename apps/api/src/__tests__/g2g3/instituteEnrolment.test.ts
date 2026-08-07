/**
 * G2/G3 route-level coverage (docs/plan/GENERALIZATION_PLAN.md):
 *  - G3's 3rd verification criterion — "a crafted API call with a malformed
 *    ID is rejected server-side" — needs a real HTTP round trip through
 *    PATCH /users/me, not just Mongoose .validate() on a bare model instance
 *    (that only proves the schema-level validator, not routes/users.ts's own
 *    explicit check, which is what actually covers findByIdAndUpdate).
 *  - G2's approve flow needs to run through the real route handler so a
 *    regression in field order (SystemConfig created before vs after the
 *    status flip) or a wrong source object (BOOTSTRAP_DEFAULTS vs the
 *    institute's own submitted values) shows up here, not just in a
 *    hand-written script that re-implements the handler's logic.
 * Uses its own throwaway Institute (not the shared TEST_INSTITUTE_ID seeded
 * in globalSetup.ts) since other test files run against that same document
 * concurrently — mutating its studentIdFormat here would be cross-file state
 * leakage.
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

process.env.RESEND_API_KEY = '';

describe('G2/G3 — institute enrolment + ID format validation (route-level)', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('G3 — PATCH /users/me rejects a malformed studentId server-side', () => {
    let instituteId: mongoose.Types.ObjectId;
    let domain: string;

    beforeEach(async () => {
      domain = `g3-test-${Date.now()}.example`;
      const institute = await Institute.create({
        name: 'G3 Test Institute', status: 'active',
        emailDomains: [domain],
        timezone: 'Asia/Kolkata',
        studentIdFormat: { mask: 'TU######', pattern: '^TU\\d{6}$', example: 'TU123456' },
      });
      instituteId = institute._id;
      // The email validator (User.ts) resolves allowedEmailDomains via
      // SystemConfig, not Institute.emailDomains directly — needs its own doc.
      await SystemConfig.create({ instituteId, instituteName: institute.name, allowedEmailDomains: [domain] });
      invalidateInstituteCache();
      invalidateSystemConfigCache(instituteId);
    });

    afterEach(async () => {
      await SystemConfig.deleteOne({ instituteId });
      await Institute.deleteOne({ _id: instituteId });
      invalidateInstituteCache();
      invalidateSystemConfigCache(instituteId);
    });

    async function studentToken(): Promise<string> {
      const user = await User.create({
        name: 'G3 Test Student', email: `g3-student-${Date.now()}@${domain}`,
        googleId: `g-g3-${Date.now()}`, role: 'student', instituteId,
      });
      return generateAccessToken({ userId: user._id.toString(), email: user.email, name: user.name, role: 'student' as any });
    }

    it('rejects a studentId that does not match the institute format', async () => {
      const token = await studentToken();
      const res = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ studentId: 'WRONGFORMAT123' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_STUDENT_ID_FORMAT');
    });

    it('accepts a studentId matching the institute format', async () => {
      const token = await studentToken();
      const res = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ studentId: 'TU123456' });

      expect(res.status).toBe(200);
      expect(res.body.data.user.studentId).toBe('TU123456');
    });
  });

  describe('G2 — POST /institutes/admin/:id/approve', () => {
    afterEach(async () => {
      await SystemConfig.deleteMany({ instituteName: /^G2 Test/ });
      await Institute.deleteMany({ name: /^G2 Test/ });
      invalidateInstituteCache();
    });

    async function adminToken(): Promise<string> {
      // srmap.edu.in matches the globally-seeded TEST_INSTITUTE_ID's
      // allowedEmailDomains — the User email validator runs regardless of
      // role, and admin has no instituteId to resolve its own config from.
      const admin = await User.create({
        name: 'G2 Test Admin', email: `g2-admin-${Date.now()}@srmap.edu.in`,
        googleId: `g-g2-admin-${Date.now()}`, role: 'admin',
      });
      return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
    }

    it('activates a received institute and provisions SystemConfig from its own submitted values', async () => {
      const token = await adminToken();
      const institute = await Institute.create({
        name: 'G2 Test University', shortName: 'G2TU', status: 'pending',
        emailDomains: [`g2-test-${Date.now()}.example`],
        timezone: 'Asia/Kolkata',
        pointOfContact: { name: 'POC', email: 'poc@g2-test.example' },
        studentIdFormat: { mask: 'G2#####', pattern: '^G2\\d{5}$', example: 'G212345' },
        submittedAt: new Date(),
      });

      const res = await request(app)
        .post(`/api/v1/institutes/admin/${institute._id}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.institute.status).toBe('active');

      const config = await SystemConfig.findOne({ instituteId: institute._id }).lean();
      expect(config).not.toBeNull();
      expect(config!.instituteName).toBe('G2 Test University');
      expect(config!.instituteName).not.toBe('SRM University-AP');
      expect(config!.allowedEmailDomains).toEqual(institute.emailDomains);

      invalidateSystemConfigCache(institute._id);
    });

    it('refuses to approve an institute that has not submitted yet', async () => {
      const token = await adminToken();
      const institute = await Institute.create({
        name: 'G2 Test Unsubmitted', status: 'pending',
      });

      const res = await request(app)
        .post(`/api/v1/institutes/admin/${institute._id}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('NOT_YET_SUBMITTED');
    });
  });

  describe('DELETE /institutes/admin/:id — revoke an unused enrollment link', () => {
    afterEach(async () => {
      await Institute.deleteMany({ name: /^Delete Test/ });
      invalidateInstituteCache();
    });

    async function adminToken(): Promise<string> {
      const admin = await User.create({
        name: 'Delete Test Admin', email: `delete-admin-${Date.now()}@srmap.edu.in`,
        googleId: `g-delete-admin-${Date.now()}`, role: 'admin',
      });
      return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
    }

    it('deletes a pending, never-submitted institute', async () => {
      const token = await adminToken();
      const institute = await Institute.create({
        name: 'Delete Test Unsubmitted', status: 'pending', enrollmentToken: `del-${Date.now()}`,
      });

      const res = await request(app)
        .delete(`/api/v1/institutes/admin/${institute._id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(await Institute.findById(institute._id)).toBeNull();
    });

    it('refuses to delete an institute that has already been submitted', async () => {
      const token = await adminToken();
      const institute = await Institute.create({
        name: 'Delete Test Submitted', status: 'pending', submittedAt: new Date(),
        emailDomains: [`delete-test-${Date.now()}.example`],
      });

      const res = await request(app)
        .delete(`/api/v1/institutes/admin/${institute._id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('NOT_DELETABLE');
      expect(await Institute.findById(institute._id)).not.toBeNull();
    });

    it('refuses to delete an approved institute', async () => {
      const token = await adminToken();
      const institute = await Institute.create({
        name: 'Delete Test Approved', status: 'active',
        emailDomains: [`delete-test-active-${Date.now()}.example`],
      });

      const res = await request(app)
        .delete(`/api/v1/institutes/admin/${institute._id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('NOT_DELETABLE');
    });
  });
});
