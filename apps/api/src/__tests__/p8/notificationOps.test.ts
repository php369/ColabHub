/**
 * Phase 8, Wave F — TTL retention purge, daily digest batching, deadline
 * reminders (non-submitters only), and the sent-mail counter.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { generateAccessToken } from '../../services/jwtService';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { ProjectType } from '../../models/ProjectType';
import { Term } from '../../models/Term';
import { TermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Project } from '../../models/Project';
import { Window } from '../../models/Window';
import { Submission } from '../../models/Submission';
import { Notification } from '../../models/Notification';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack } from '../../services/termPlanService';
import { sendNotification } from '../../services/notifications/notificationService';
import { purgeExpiredNotifications } from '../../services/notifications/retentionService';
import { runDeadlineReminders } from '../../services/deadlineReminderService';
import { getMonthlyEmailVolume, getCurrentMonthEmailCount } from '../../services/notifications/emailVolumeService';
import { PlatformEmailConfig } from '../../models/PlatformEmailConfig';
import { AuditLog } from '../../models/AuditLog';
import { config } from '../../config/environment';

process.env.RESEND_API_KEY = '';

const DOM = {
  components: [
    { key: 'review-1', name: 'Review-1', kind: 'internal' as const, conductedMarks: 20, convertedWeight: 20, order: 1 },
  ],
  gradingMode: 'internal-only' as const,
  internalSplit: 100,
  externalSplit: 0,
};

let seq = 0;
const uniqueEmail = (prefix: string) => `${prefix}${Date.now()}${++seq}@srmap.edu.in`;

async function makeUser(role: 'student' | 'faculty' = 'student'): Promise<any> {
  return User.create({
    name: `${role}-${++seq}`, email: uniqueEmail(role), googleId: `g-${seq}`, role,
    ...(role === 'student' ? { studentId: `AP2022${seq}` } : { facultyId: `EMP${seq}`, department: 'CS' }),
  });
}

describe('P8 Wave F — notification ops', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      SystemConfig.deleteMany({}), User.deleteMany({}), ProjectType.deleteMany({}),
      Term.deleteMany({}), TermTrack.deleteMany({}), Enrollment.deleteMany({}),
      Project.deleteMany({}), Window.deleteMany({}), Submission.deleteMany({}),
      Notification.deleteMany({}), PlatformEmailConfig.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({ instituteId: process.env.TEST_INSTITUTE_ID, instituteName: 'Test University', allowedEmailDomains: ['srmap.edu.in'], allowlistEmails: [] });
    invalidateSystemConfigCache();
  });

  describe('retention purge', () => {
    it('purges read notifications older than readDays and any notification older than allDays', async () => {
      const doc = await SystemConfig.findOne({ instituteId: process.env.TEST_INSTITUTE_ID });
      doc!.notificationRetention = { readDays: 10, allDays: 30 };
      await doc!.save();
      invalidateSystemConfigCache();

      const user = await makeUser();
      const fresh = await Notification.create({ userId: user._id, channel: 'in-app', templateKey: 'system.test', body: 'fresh', status: 'sent' });
      const oldRead = await Notification.create({ userId: user._id, channel: 'in-app', templateKey: 'system.test', body: 'old-read', status: 'sent' });
      const veryOldUnread = await Notification.create({ userId: user._id, channel: 'in-app', templateKey: 'system.test', body: 'very-old', status: 'sent' });

      // Mongoose's timestamps plugin re-stamps createdAt/updatedAt on every
      // save()/updateOne() that goes through it, so backdating for a TTL
      // test has to bypass Mongoose via the raw driver collection.
      const now = Date.now();
      await Notification.collection.updateOne({ _id: oldRead._id }, { $set: { readAt: new Date(now - 20 * 86400000) } });
      await Notification.collection.updateOne({ _id: veryOldUnread._id }, { $set: { createdAt: new Date(now - 40 * 86400000) } });

      const result = await purgeExpiredNotifications();
      expect(result.readPurged).toBe(1);
      expect(result.agedPurged).toBe(1);

      const remaining = await Notification.find({}).select('_id');
      expect(remaining.map((r) => r._id.toString())).toEqual([fresh._id.toString()]);
    });
  });

  describe('digest removed', () => {
    it('ignores stored emailMode digest and sends email immediately', async () => {
      const doc = await SystemConfig.findOne({ instituteId: process.env.TEST_INSTITUTE_ID });
      doc!.notificationChannels = [{ templateKey: 'system.test', inApp: true, email: true, emailMode: 'digest' } as any];
      await doc!.save();
      invalidateSystemConfigCache();

      const user = await makeUser();
      await sendNotification({ userId: user._id, templateKey: 'system.test', data: { marker: '1' } });

      const pending = await Notification.countDocuments({ userId: user._id, channel: 'email', status: 'digest-pending' });
      expect(pending).toBe(0);
      const email = await Notification.findOne({ userId: user._id, channel: 'email' });
      expect(['logged', 'sent']).toContain(email!.status);
    });
  });

  describe('deadline reminders', () => {
    async function seedTrackWithWindow(endInHours: number) {
      const projectType = await ProjectType.create({ code: `T${Date.now()}${++seq}`.slice(0, 12), label: 'Test Type' });
      const term = await createTerm({ academicYear: '2026-27', name: `Term-${++seq}`, sequence: 1, startDate: new Date('2026-07-01'), endDate: new Date('2026-12-15') });
      const track = await addTrack(term._id.toString(), {
        projectTypeId: projectType._id.toString(), dom: DOM as any,
        groupRules: { allowSolo: true, minSize: 1, maxSize: 3, maxGroupsPerFaculty: 10, maxApplicationsPerStudent: 3 },
      });
      const faculty = await makeUser('faculty');
      const window = await Window.create({
        windowType: 'submission', termId: term._id, trackId: track._id, componentKey: 'review-1',
        startDate: new Date(Date.now() - 86400000), endDate: new Date(Date.now() + endInHours * 3600000),
        isActive: true, createdBy: faculty._id,
      });
      return { track, term, faculty, window };
    }

    it('reminds an enrolled student with no submission, and does not remind twice', async () => {
      const { track, term, faculty } = await seedTrackWithWindow(24);
      const student = await makeUser();
      const project = await Project.create({
        projectId: `PRJ-${++seq}`, title: 'P', brief: 'b', description: 'd', termId: term._id, trackId: track._id,
        projectTypeId: track.projectTypeId, department: 'CS', facultyId: faculty._id, facultyName: faculty.name, facultyIdNumber: faculty.facultyId, status: 'assigned',
      });
      await Enrollment.create({ userId: student._id, termId: term._id, trackId: track._id, status: 'active', applicationPath: 'solo', projectId: project._id, facultyId: faculty._id });

      const first = await runDeadlineReminders();
      expect(first.remindersSent).toBe(1);
      const rows = await Notification.find({ userId: student._id, templateKey: 'reminder.deadline' });
      expect(rows.length).toBeGreaterThanOrEqual(1); // in-app (+email if enabled)

      const second = await runDeadlineReminders();
      expect(second.remindersSent).toBe(0); // dedupe: already reminded for this window
    });

    it('does not remind a student who already submitted', async () => {
      const { track, term, faculty } = await seedTrackWithWindow(24);
      const student = await makeUser();
      const project = await Project.create({
        projectId: `PRJ-${++seq}`, title: 'P', brief: 'b', description: 'd', termId: term._id, trackId: track._id,
        projectTypeId: track.projectTypeId, department: 'CS', facultyId: faculty._id, facultyName: faculty.name, facultyIdNumber: faculty.facultyId, status: 'assigned',
      });
      await Enrollment.create({ userId: student._id, termId: term._id, trackId: track._id, status: 'active', applicationPath: 'solo', projectId: project._id, facultyId: faculty._id });
      await Submission.create({
        submissionId: `SUB-${++seq}`, studentId: student._id, projectId: project._id, termId: term._id, trackId: track._id,
        componentKey: 'review-1', componentKind: 'internal', githubLink: 'https://github.com/x/y', reportUrl: 'https://example.com/r.pdf',
        submittedBy: student._id, submittedAt: new Date(), isFrozen: false, facultyId: faculty._id,
      });

      const result = await runDeadlineReminders();
      expect(result.remindersSent).toBe(0);
    });

    it('does not remind when the window is not within the reminder horizon', async () => {
      const { track, term, faculty } = await seedTrackWithWindow(24 * 30); // closes in 30 days
      const student = await makeUser();
      const project = await Project.create({
        projectId: `PRJ-${++seq}`, title: 'P', brief: 'b', description: 'd', termId: term._id, trackId: track._id,
        projectTypeId: track.projectTypeId, department: 'CS', facultyId: faculty._id, facultyName: faculty.name, facultyIdNumber: faculty.facultyId, status: 'assigned',
      });
      await Enrollment.create({ userId: student._id, termId: term._id, trackId: track._id, status: 'active', applicationPath: 'solo', projectId: project._id, facultyId: faculty._id });

      const result = await runDeadlineReminders();
      expect(result.remindersSent).toBe(0);
    });
  });

  describe('email volume counter', () => {
    it('counts only sent/logged email rows in the current month', async () => {
      const user = await makeUser();
      await Notification.create({ userId: user._id, email: user.email, channel: 'email', templateKey: 'system.test', body: 'x', status: 'sent' });
      await Notification.create({ userId: user._id, email: user.email, channel: 'email', templateKey: 'system.test', body: 'x', status: 'logged' });
      await Notification.create({ userId: user._id, email: user.email, channel: 'email', templateKey: 'system.test', body: 'x', status: 'pending' });
      await Notification.create({ userId: user._id, email: user.email, channel: 'email', templateKey: 'system.test', body: 'x', status: 'failed' });
      await Notification.create({ userId: user._id, channel: 'in-app', templateKey: 'system.test', body: 'x', status: 'sent' });

      expect(await getCurrentMonthEmailCount()).toBe(2);
      const monthly = await getMonthlyEmailVolume();
      const thisMonth = monthly.find((m) => m.month === new Date().toISOString().slice(0, 7));
      expect(thisMonth?.count).toBe(2);
    });
  });

  describe('admin routes', () => {
    it('PUT /admin/system-config persists notificationRetention', async () => {
      const admin = await User.create({ name: 'Admin', email: uniqueEmail('admin'), googleId: `g-${++seq}`, role: 'admin' });
      const token = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });

      const res = await request(app).put('/api/v1/admin/system-config').set('Authorization', `Bearer ${token}`)
        .send({ notificationRetention: { readDays: 30, allDays: 90 } }).expect(200);
      expect(res.body.data.notificationRetention).toEqual({ readDays: 30, allDays: 90 });
    });

    it('GET /admin/email-volume requires admin and returns monthly + current-month counts', async () => {
      const admin = await User.create({ name: 'Admin', email: uniqueEmail('admin'), googleId: `g-${++seq}`, role: 'admin' });
      const student = await makeUser();
      const adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
      const studentToken = generateAccessToken({ userId: student._id.toString(), email: student.email, name: student.name, role: 'student' as any });

      await Notification.create({ userId: admin._id, email: admin.email, channel: 'email', templateKey: 'system.test', body: 'x', status: 'sent' });

      await request(app).get('/api/v1/admin/email-volume').set('Authorization', `Bearer ${studentToken}`).expect(403);
      const res = await request(app).get('/api/v1/admin/email-volume').set('Authorization', `Bearer ${adminToken}`).expect(200);
      expect(res.body.data.currentMonth).toBe(1);
      expect(Array.isArray(res.body.data.monthly)).toBe(true);
    });

    describe('email provider switch (no-redeploy admin control)', () => {
      async function adminAndStudentTokens() {
        const admin = await User.create({ name: 'Admin', email: uniqueEmail('admin'), googleId: `g-${++seq}`, role: 'admin' });
        const student = await makeUser();
        return {
          adminToken: generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any }),
          studentToken: generateAccessToken({ userId: student._id.toString(), email: student.email, name: student.name, role: 'student' as any }),
        };
      }

      it('GET requires admin and reports no override by default', async () => {
        const { adminToken, studentToken } = await adminAndStudentTokens();

        await request(app).get('/api/v1/admin/email-provider').set('Authorization', `Bearer ${studentToken}`).expect(403);
        const res = await request(app).get('/api/v1/admin/email-provider').set('Authorization', `Bearer ${adminToken}`).expect(200);
        expect(res.body.data.override).toBeNull();
        expect(res.body.data.live).toBe('log-only'); // no RESEND_API_KEY/AWS_SES_* set in this suite
      });

      it('PUT sets, GET reflects, and the change is audited (provider must actually be configured)', async () => {
        const { adminToken, studentToken } = await adminAndStudentTokens();

        await request(app).put('/api/v1/admin/email-provider').set('Authorization', `Bearer ${studentToken}`).send({ provider: 'resend' }).expect(403);

        const originalKey = config.RESEND_API_KEY;
        (config as any).RESEND_API_KEY = 're_test_key';
        try {
          const putRes = await request(app).put('/api/v1/admin/email-provider').set('Authorization', `Bearer ${adminToken}`).send({ provider: 'resend' }).expect(200);
          expect(putRes.body.data.override).toBe('resend');

          const getRes = await request(app).get('/api/v1/admin/email-provider').set('Authorization', `Bearer ${adminToken}`).expect(200);
          expect(getRes.body.data.override).toBe('resend');

          const stored = await PlatformEmailConfig.findById('singleton').lean();
          expect(stored?.provider).toBe('resend');

          const auditRow = await AuditLog.findOne({ action: 'platform.email-provider-override-update' }).sort({ createdAt: -1 });
          expect(auditRow).toBeTruthy();
          expect(auditRow?.after).toMatchObject({ provider: 'resend' });
        } finally {
          (config as any).RESEND_API_KEY = originalKey;
        }
      });

      it('rejects forcing a provider whose credentials are not configured on this deployment', async () => {
        const { adminToken } = await adminAndStudentTokens();

        const res = await request(app).put('/api/v1/admin/email-provider').set('Authorization', `Bearer ${adminToken}`).send({ provider: 'resend' });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('PROVIDER_NOT_CONFIGURED');

        // The rejected write must not have landed.
        const stored = await PlatformEmailConfig.findById('singleton').lean();
        expect(stored?.provider).toBeUndefined();
      });

      it('PUT with provider: null clears a previously-set override without needing any credentials configured', async () => {
        const { adminToken } = await adminAndStudentTokens();
        await PlatformEmailConfig.findOneAndUpdate({ _id: 'singleton' }, { $set: { provider: 'ses' } }, { upsert: true });

        const res = await request(app).put('/api/v1/admin/email-provider').set('Authorization', `Bearer ${adminToken}`).send({ provider: null }).expect(200);
        expect(res.body.data.override).toBeNull();

        const stored = await PlatformEmailConfig.findById('singleton').lean();
        expect(stored?.provider).toBeUndefined();
      });

      it('rejects an invalid provider value', async () => {
        const { adminToken } = await adminAndStudentTokens();
        const res = await request(app).put('/api/v1/admin/email-provider').set('Authorization', `Bearer ${adminToken}`).send({ provider: 'sendgrid' });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      });
    });

    describe('POST /admin/test-email', () => {
      it('requires admin, defaults "to" to the caller, and reports the live provider (log-only in this suite)', async () => {
        const admin = await User.create({ name: 'Admin', email: uniqueEmail('admin'), googleId: `g-${++seq}`, role: 'admin' });
        const student = await makeUser();
        const adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
        const studentToken = generateAccessToken({ userId: student._id.toString(), email: student.email, name: student.name, role: 'student' as any });

        await request(app).post('/api/v1/admin/test-email').set('Authorization', `Bearer ${studentToken}`).expect(403);

        const res = await request(app).post('/api/v1/admin/test-email').set('Authorization', `Bearer ${adminToken}`).send({}).expect(200);
        expect(res.body.data.to).toBe(admin.email);
        expect(res.body.data.provider).toBe('log-only');
        expect(['sent', 'logged']).toContain(res.body.data.status);
        expect(res.body.data.errors).toEqual([]);

        const row = await Notification.findOne({ email: admin.email, templateKey: 'admin.test-email' });
        expect(row).toBeTruthy();
        expect(row?.channel).toBe('email');
      });

      it('accepts an explicit "to" address and rejects a malformed one', async () => {
        const admin = await User.create({ name: 'Admin', email: uniqueEmail('admin'), googleId: `g-${++seq}`, role: 'admin' });
        const adminToken = generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });

        const ok = await request(app).post('/api/v1/admin/test-email').set('Authorization', `Bearer ${adminToken}`).send({ to: 'someone-else@example.com' }).expect(200);
        expect(ok.body.data.to).toBe('someone-else@example.com');

        const bad = await request(app).post('/api/v1/admin/test-email').set('Authorization', `Bearer ${adminToken}`).send({ to: 'not-an-email' });
        expect(bad.status).toBe(400);
        expect(bad.body.error.code).toBe('VALIDATION_ERROR');
      });
    });
  });
});
