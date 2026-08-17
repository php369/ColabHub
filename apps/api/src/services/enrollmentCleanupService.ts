import { Institute } from '../models/Institute';
import { InstitutePocOtpVerification } from '../models/InstitutePocOtpVerification';
import { InstitutePocEmailOtpVerification } from '../models/InstitutePocEmailOtpVerification';
import { invalidateInstituteCache } from './instituteService';
import { audit } from './auditService';
import { logger } from '../utils/logger';

/**
 * M2 database hygiene: /enroll is a public, unauthenticated entry point that creates a real
 * `Institute` row per visitor before they've filled in anything (the row has to exist first —
 * both OTP models are keyed by instituteId, and Razorpay needs it as the subscription anchor).
 * Every abandoned click therefore leaves a row behind, and bots/curious visitors would grow that
 * set without bound. This reclaims them.
 *
 * Deliberately narrow — it must never delete a real prospect or customer. A row is only
 * eligible when ALL of these hold:
 *   - `requestedTier` is set        → created by /onboarding/start (self-serve). An
 *                                     admin-generated link (/admin/generate-link) never carries
 *                                     one and is never touched, however old: the owner created
 *                                     it deliberately and may be waiting on the recipient.
 *   - `status === 'pending'`        → never approved/active/rejected.
 *   - `submittedAt` unset          → the visitor never completed the form. A submitted row is a
 *                                     real lead the owner must keep seeing (MONETIZATION_PLAN
 *                                     M2 explicitly wants abandoned-checkout rows visible under
 *                                     "Awaiting Payment", "which the owner should see, not
 *                                     lose") — so submitted-but-unpaid is NEVER purged here.
 *   - `accessState` unset          → payment never succeeded even once.
 *   - no `razorpaySubscriptionId`  → no payment attempt is anchored to it. Belt-and-braces
 *                                     against deleting a row a live Razorpay subscription (and
 *                                     therefore an inbound webhook) still refers to.
 *   - older than the retention window below.
 *
 * The two OTP collections clean themselves up via their own `expireAfterSeconds: 0` TTL indexes,
 * but a verification for a row being deleted right now may still be inside its TTL — removed
 * explicitly so nothing is left keyed to a nonexistent institute.
 */

/**
 * Long enough that someone who starts the form, gets interrupted, and returns to their emailed
 * link the next day still finds it working; short enough that abandoned clicks don't accumulate.
 */
export const ABANDONED_ENROLLMENT_RETENTION_DAYS = 7;

export interface EnrollmentCleanupResult {
  deleted: number;
}

export async function purgeAbandonedEnrollments(): Promise<EnrollmentCleanupResult> {
  const cutoff = new Date(Date.now() - ABANDONED_ENROLLMENT_RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const candidates = await Institute.find({
    requestedTier: { $exists: true },
    status: 'pending',
    submittedAt: { $exists: false },
    accessState: { $exists: false },
    razorpaySubscriptionId: { $exists: false },
    createdAt: { $lt: cutoff },
  }).select('_id name requestedTier createdAt');

  if (candidates.length === 0) return { deleted: 0 };

  const ids = candidates.map((c) => c._id);

  await Promise.all([
    InstitutePocOtpVerification.deleteMany({ instituteId: { $in: ids } }),
    InstitutePocEmailOtpVerification.deleteMany({ instituteId: { $in: ids } }),
  ]);

  const result = await Institute.deleteMany({ _id: { $in: ids } });
  invalidateInstituteCache();

  // One audit entry for the batch rather than per row — this is routine housekeeping, and a
  // per-row entry would bury genuine institute mutations in the audit log.
  await audit({
    action: 'institute.purge-abandoned-enrollments',
    entity: 'Institute',
    after: {
      deleted: result.deletedCount,
      retentionDays: ABANDONED_ENROLLMENT_RETENTION_DAYS,
      instituteIds: ids.map(String),
    },
  });

  logger.info(
    `Abandoned enrollment purge: removed ${result.deletedCount} never-submitted self-serve row(s) ` +
    `older than ${ABANDONED_ENROLLMENT_RETENTION_DAYS} day(s).`
  );

  return { deleted: result.deletedCount };
}
