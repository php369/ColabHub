import { Institute } from '../../models/Institute';
import { invalidateInstituteCache } from '../instituteService';
import { sendNotification } from '../notifications/notificationService';
import { audit } from '../auditService';

/**
 * M4/MD4: the write half of the grace-expiry transition. `instituteService.getEffectiveAccessState`
 * already re-derives `suspended-non-payment` lazily on every read (correct even if this job never
 * runs) — this job's only job is sending the suspension notification/email at the moment of
 * expiry, since lazy derivation alone can't send an email. Registered in worker/jobs.ts alongside
 * the D23 retention job.
 */
export async function runGracePeriodExpiryCheck(): Promise<{ suspended: number }> {
  const now = new Date();
  const candidates = await Institute.find({ accessState: 'overdue', gracePeriodEndsAt: { $lte: now } });

  let suspended = 0;
  for (const institute of candidates) {
    institute.accessState = 'suspended-non-payment';
    institute.billingStatus = 'suspended';
    await institute.save();
    suspended++;

    await audit({
      action: 'billing.grace-period-expired',
      entity: 'Institute',
      entityId: institute._id,
      after: { gracePeriodEndsAt: institute.gracePeriodEndsAt },
    });

    if (institute.pointOfContact?.email) {
      await sendNotification({
        email: institute.pointOfContact.email,
        templateKey: 'billing.suspended',
        data: { graceDays: 2 },
        channels: ['in-app', 'email'],
      });
    }
  }

  if (suspended > 0) invalidateInstituteCache();
  return { suspended };
}
