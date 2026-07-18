import mongoose from 'mongoose';
import { Enrollment, IEnrollment } from '../models/Enrollment';
import { Term } from '../models/Term';
import { logger } from '../utils/logger';

/**
 * Enrollment resolution (P1). A student's tracks, groups and projects resolve
 * per-term through Enrollment — never through their role or email pattern.
 */

/** All active enrollments for a user in active (non-archived) terms. */
export async function getActiveEnrollments(
  userId: string | mongoose.Types.ObjectId
): Promise<IEnrollment[]> {
  const activeTerms = await Term.find({ status: 'active' }).select('_id');
  if (activeTerms.length === 0) return [];
  return Enrollment.find({
    userId,
    termId: { $in: activeTerms.map(t => t._id) },
    status: 'active',
  })
    .populate({ path: 'trackId', populate: { path: 'projectTypeId' } })
    .populate('termId');
}

/** A user's enrollment for a specific track (any status). */
export async function getEnrollmentForTrack(
  userId: string | mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId
): Promise<IEnrollment | null> {
  return Enrollment.findOne({ userId, trackId });
}

/** True if the user holds an active enrollment on the given track. */
export async function isEnrolledInTrack(
  userId: string | mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId
): Promise<boolean> {
  const enrollment = await Enrollment.findOne({ userId, trackId, status: 'active' }).select('_id');
  return !!enrollment;
}

/**
 * Emails already actively enrolled in a track — lets the eligibility upload UI
 * flag re-uploads against the specific (term, track) chosen, instead of the
 * flat User.role (which no longer encodes track membership, D2).
 */
export async function getEnrolledEmailsForTrack(
  trackId: string | mongoose.Types.ObjectId
): Promise<string[]> {
  const enrollments = await Enrollment.find({ trackId, status: 'active' })
    .populate('userId', 'email')
    .select('userId');
  return enrollments
    .map((e: any) => e.userId?.email as string | undefined)
    .filter((email): email is string => !!email);
}

/**
 * Upsert an enrollment (idempotent: re-uploading an eligibility sheet must not
 * duplicate rows). Returns whether it was newly created.
 */
export async function ensureEnrollment(
  userId: string | mongoose.Types.ObjectId,
  termId: string | mongoose.Types.ObjectId,
  trackId: string | mongoose.Types.ObjectId
): Promise<{ enrollment: IEnrollment; created: boolean }> {
  const existing = await Enrollment.findOne({ userId, termId, trackId });
  if (existing) {
    if (existing.status !== 'active') {
      existing.status = 'active';
      await existing.save();
    }
    return { enrollment: existing, created: false };
  }
  const enrollment = await Enrollment.create({ userId, termId, trackId, status: 'active' });
  logger.info(`Enrollment created: user=${userId} term=${termId} track=${trackId}`);
  return { enrollment, created: true };
}
