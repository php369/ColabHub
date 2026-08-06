import mongoose from 'mongoose';
import { User } from '../models/User';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { ensureEnrollment } from './enrollmentService';
import { isEmailAllowed } from './systemConfigService';
import { resolveInstituteByEmail } from './instituteService';
import { logger } from '../utils/logger';

/**
 * Eligibility upload (P1 rework, D2/D11):
 *  - 'student' rows map users → (term, track) Enrollments. Roles no longer encode
 *    project types; a student is a student, their track membership is an Enrollment.
 *  - 'faculty' rows provision faculty users.
 *  - 'view-only' rows provision the deans/HODs read-only role (D11).
 * Email domain rules come from SystemConfig — nothing institution-specific here.
 */

export type EligibilityCategory = 'student' | 'faculty' | 'view-only';

interface UploadResult {
  success: number;
  failed: number;
  enrolled?: number;
  errors: string[];
}

async function upsertUser(
  email: string,
  role: 'student' | 'faculty' | 'view-only',
  instituteId: mongoose.Types.ObjectId | string
): Promise<{ user: any; created: boolean }> {
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    // Never demote admins via a bulk upload
    if (existingUser.role !== 'admin' && existingUser.role !== role) {
      existingUser.role = role;
      await existingUser.save();
      logger.info(`Updated user ${email} to role ${role}`);
    }
    if (!existingUser.instituteId) {
      existingUser.instituteId = new mongoose.Types.ObjectId(instituteId);
      await existingUser.save();
    }
    return { user: existingUser, created: false };
  }

  const user = await User.create({
    googleId: `pending-${email}`, // replaced on first Google login
    email,
    role,
    instituteId,
  });
  logger.info(`Created new user ${email} with role ${role}`);
  return { user, created: true };
}

/**
 * Upload student emails for a specific (term, track): each row becomes an
 * active Enrollment. Re-uploads are idempotent.
 */
export async function uploadStudentEligibility(
  emails: string[],
  termId: string,
  trackId: string,
  adminId: string
): Promise<UploadResult> {
  const result: UploadResult = { success: 0, failed: 0, enrolled: 0, errors: [] };

  const term = await Term.findById(termId);
  if (!term) throw new Error('Term not found');
  if (term.status === 'archived') throw new Error('Cannot enroll students into an archived term');

  const track = await TermTrack.findById(trackId);
  if (!track || track.termId.toString() !== termId) {
    throw new Error('Track not found in this term');
  }
  if (track.status === 'archived') throw new Error('Cannot enroll students into an archived track');

  for (const email of emails) {
    try {
      const trimmedEmail = email.trim().toLowerCase();

      if (!(await isEmailAllowed(trimmedEmail, term.instituteId))) {
        result.failed++;
        result.errors.push(`Email domain not allowed: ${email}`);
        continue;
      }

      const { user } = await upsertUser(trimmedEmail, 'student', term.instituteId);
      const { created } = await ensureEnrollment(user._id, term._id, track._id);
      if (created) result.enrolled!++;

      result.success++;
    } catch (error: any) {
      result.failed++;
      result.errors.push(`Failed to process ${email}: ${error.message}`);
      logger.error(`Failed to process email ${email}:`, error);
    }
  }

  logger.info(`Student eligibility upload by admin ${adminId}: ${result.success} success, ${result.enrolled} new enrollments, ${result.failed} failed`);
  return result;
}

/**
 * Upload faculty emails.
 */
export async function uploadFacultyEmails(
  emails: string[],
  adminId: string
): Promise<UploadResult> {
  const result: UploadResult = { success: 0, failed: 0, errors: [] };

  for (const email of emails) {
    try {
      const trimmedEmail = email.trim().toLowerCase();

      const institute = await resolveInstituteByEmail(trimmedEmail);
      if (!institute || !(await isEmailAllowed(trimmedEmail, institute._id))) {
        result.failed++;
        result.errors.push(`Email domain not allowed: ${email}`);
        continue;
      }

      await upsertUser(trimmedEmail, 'faculty', institute._id);
      result.success++;
    } catch (error: any) {
      result.failed++;
      result.errors.push(`Failed to process ${email}: ${error.message}`);
      logger.error(`Failed to process email ${email}:`, error);
    }
  }

  logger.info(`Faculty upload completed by admin ${adminId}: ${result.success} success, ${result.failed} failed`);
  return result;
}

/**
 * Upload view-only emails (deans/HODs — institute-wide read-only, D11).
 */
export async function uploadViewOnlyEmails(
  emails: string[],
  adminId: string
): Promise<UploadResult> {
  const result: UploadResult = { success: 0, failed: 0, errors: [] };

  for (const email of emails) {
    try {
      const trimmedEmail = email.trim().toLowerCase();

      const institute = await resolveInstituteByEmail(trimmedEmail);
      if (!institute || !(await isEmailAllowed(trimmedEmail, institute._id))) {
        result.failed++;
        result.errors.push(`Email domain not allowed: ${email}`);
        continue;
      }

      await upsertUser(trimmedEmail, 'view-only', institute._id);
      result.success++;
    } catch (error: any) {
      result.failed++;
      result.errors.push(`Failed to process ${email}: ${error.message}`);
      logger.error(`Failed to process email ${email}:`, error);
    }
  }

  logger.info(`View-only upload completed by admin ${adminId}: ${result.success} success, ${result.failed} failed`);
  return result;
}

/**
 * Parse CSV content and extract emails
 */
export function parseEmailCSV(csvContent: string): string[] {
  const lines = csvContent.trim().split('\n');
  const emails: string[] = [];

  // Skip header row if it exists
  const startIndex = lines[0].toLowerCase().includes('email') ? 1 : 0;

  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Extract email (first column or the whole line if no commas)
    const email = line.split(',')[0].trim();
    if (email && email.includes('@')) {
      emails.push(email);
    }
  }

  return emails;
}
