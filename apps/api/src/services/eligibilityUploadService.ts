import mongoose from 'mongoose';
import { User } from '../models/User';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { ensureEnrollment } from './enrollmentService';
import { isEmailAllowed } from './systemConfigService';
import { getSoleInstitute, assertSeatAvailable } from './instituteService';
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

  // M1/MD6: only a genuinely new document consumes a seat.
  await assertSeatAvailable(instituteId);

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
  adminId: string,
  instituteId?: string
): Promise<UploadResult> {
  const result: UploadResult = { success: 0, failed: 0, enrolled: 0, errors: [] };

  const term = await Term.findById(termId);
  if (!term) throw new Error('Term not found');
  if (term.status === 'archived') throw new Error('Cannot enroll students into an archived term');
  // G5: the term the wizard offers is already institute-scoped (via G4's
  // Term Plan picker + EligibilityUpload's own institute selector), but a
  // crafted request could still pair a mismatched termId/instituteId —
  // reject it rather than silently enrolling into the wrong institute's term.
  if (instituteId && term.instituteId.toString() !== instituteId) {
    throw new Error('Term does not belong to the selected institute');
  }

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
 * Upload faculty emails, scoped to an explicitly selected institute (G5) —
 * previously this resolved the institute per-row from the email's own
 * domain, which meant a row with the wrong domain silently landed under
 * *some other* institute instead of failing against the one the admin
 * picked. `isEmailAllowed` still enforces the domain check, just against a
 * fixed institute rather than "whichever institute this domain matches."
 *
 * `instituteId` is optional and falls back to `getSoleInstitute()` — same
 * idiom as `termPlanService.createTerm` — so a not-yet-redeployed frontend
 * bundle (posting `{csvData}` alone, pre-G5) keeps working unchanged while
 * exactly one institute is provisioned, instead of a hard 400 in the deploy
 * gap. Once a second institute exists, an explicit selection becomes required
 * in practice (the fallback returns null and every row fails per-email).
 */
export async function uploadFacultyEmails(
  emails: string[],
  adminId: string,
  instituteId?: mongoose.Types.ObjectId | string
): Promise<UploadResult> {
  const result: UploadResult = { success: 0, failed: 0, errors: [] };
  const resolvedInstituteId = instituteId ?? (await getSoleInstitute())?._id;

  for (const email of emails) {
    try {
      const trimmedEmail = email.trim().toLowerCase();

      if (!resolvedInstituteId || !(await isEmailAllowed(trimmedEmail, resolvedInstituteId))) {
        result.failed++;
        result.errors.push(`Email domain not allowed: ${email}`);
        continue;
      }

      await upsertUser(trimmedEmail, 'faculty', resolvedInstituteId);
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
 * Upload view-only emails (deans/HODs — institute-wide read-only, D11),
 * scoped to an explicitly selected institute (G5) — see uploadFacultyEmails
 * for the optional-instituteId/sole-institute-fallback reasoning.
 */
export async function uploadViewOnlyEmails(
  emails: string[],
  adminId: string,
  instituteId?: mongoose.Types.ObjectId | string
): Promise<UploadResult> {
  const result: UploadResult = { success: 0, failed: 0, errors: [] };
  const resolvedInstituteId = instituteId ?? (await getSoleInstitute())?._id;

  for (const email of emails) {
    try {
      const trimmedEmail = email.trim().toLowerCase();

      if (!resolvedInstituteId || !(await isEmailAllowed(trimmedEmail, resolvedInstituteId))) {
        result.failed++;
        result.errors.push(`Email domain not allowed: ${email}`);
        continue;
      }

      await upsertUser(trimmedEmail, 'view-only', resolvedInstituteId);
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
