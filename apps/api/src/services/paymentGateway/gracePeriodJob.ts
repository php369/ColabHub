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

/**
 * Write half of cycle-end cancel: Razorpay may have already ended the mandate (e-mandate
 * authenticated subs cannot cancel_at_cycle_end). Access stays until `nextBillingDate`; this
 * job persists `cancelled` and sends the withdrawn-access email when that date passes.
 * `getEffectiveAccessState` already locks out on read without this write.
 */
export async function runScheduledCancelExpiry(): Promise<{ ended: number }> {
  const now = new Date();
  const candidates = await Institute.find({
    cancelAtCycleEnd: true,
    accessState: { $nin: ['cancelled'] },
    nextBillingDate: { $exists: true, $lte: now },
  });

  let ended = 0;
  for (const institute of candidates) {
    institute.billingStatus = 'cancelled';
    institute.accessState = 'cancelled';
    await institute.save();
    ended++;

    await audit({
      action: 'billing.subscription-cancelled',
      entity: 'Institute',
      entityId: institute._id,
      after: { scheduledExpiry: true, nextBillingDate: institute.nextBillingDate, reason: institute.cancelReason },
    });

    if (institute.pointOfContact?.email) {
      const endedTemplate =
        institute.cancelReason === 'dns-unverified' ? 'billing.access-revoked-dns'
        : institute.cancelReason === 'payment-method-removed' ? 'billing.access-revoked-payment-method'
        : 'billing.subscription-cancelled';
      await sendNotification({
        email: institute.pointOfContact.email,
        templateKey: endedTemplate,
        data: {
          instituteName: institute.name,
          pocName: institute.pointOfContact.name ?? '',
        },
        channels: ['email'],
      });
    }
  }

  if (ended > 0) invalidateInstituteCache();
  return { ended };
}
