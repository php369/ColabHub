import { Institute } from '../../models/Institute';
import { User } from '../../models/User';
import { invalidateInstituteCache } from '../instituteService';
import { sendNotification } from '../notifications/notificationService';
import { audit } from '../auditService';
import { config } from '../../config/environment';
import {
  beginAccessLockout,
  purgeInstituteAcademicData,
  DATA_RETENTION_MS,
} from './billingLifecycle';

async function notifyPoc(institute: { _id: unknown; pointOfContact?: { email?: string; name?: string } }, templateKey: string, data: Record<string, string | number>) {
  const email = institute.pointOfContact?.email;
  if (!email) return;
  const admin = await User.findOne({ instituteId: institute._id, role: 'institute-admin' }).select('_id');
  await sendNotification({
    email,
    userId: admin?._id,
    templateKey,
    data,
    channels: admin ? ['in-app', 'email'] : ['email'],
  });
}

/**
 * M4/MD4: the write half of the grace-expiry transition. `getEffectiveAccessState`
 * already re-derives `suspended-non-payment` lazily on every read.
 */
export async function runGracePeriodExpiryCheck(): Promise<{ suspended: number }> {
  const now = new Date();
  const candidates = await Institute.find({ accessState: 'overdue', gracePeriodEndsAt: { $lte: now } });

  let suspended = 0;
  for (const institute of candidates) {
    institute.accessState = 'suspended-non-payment';
    institute.billingStatus = 'suspended';
    beginAccessLockout(institute);
    await institute.save();
    suspended++;

    await audit({
      action: 'billing.grace-period-expired',
      entity: 'Institute',
      entityId: institute._id,
      after: { gracePeriodEndsAt: institute.gracePeriodEndsAt, dataRetentionEndsAt: institute.dataRetentionEndsAt },
    });

    await notifyPoc(institute, 'billing.suspended', {
      graceDays: 2,
      retentionEndsAt: institute.dataRetentionEndsAt?.toISOString() ?? '',
      billingUrl: `${config.FRONTEND_URL}/billing`,
    });
  }

  if (suspended > 0) invalidateInstituteCache();
  return { suspended };
}

export async function runScheduledCancelExpiry(): Promise<{ ended: number }> {
  const now = new Date();
  const candidates = await Institute.find({
    cancelAtCycleEnd: true,
    accessState: { $nin: ['cancelled'] },
    nextBillingDate: { $exists: true, $lte: now },
  });

  let ended = 0;
  for (const institute of candidates) {
    if (institute.continuationStartsAt && !institute.continuationSubscriptionId && institute.razorpaySubscriptionId) {
      continue;
    }
    institute.billingStatus = 'cancelled';
    institute.accessState = 'cancelled';
    beginAccessLockout(institute);
    await institute.save();
    ended++;

    await audit({
      action: 'billing.subscription-cancelled',
      entity: 'Institute',
      entityId: institute._id,
      after: { scheduledExpiry: true, nextBillingDate: institute.nextBillingDate, reason: institute.cancelReason },
    });

    const endedTemplate =
      institute.cancelReason === 'dns-unverified' ? 'billing.access-revoked-dns'
      : institute.cancelReason === 'payment-method-removed' ? 'billing.access-revoked-payment-method'
      : 'billing.subscription-cancelled';
    await notifyPoc(institute, endedTemplate, {
      instituteName: institute.name,
      pocName: institute.pointOfContact?.name ?? '',
      retentionEndsAt: institute.dataRetentionEndsAt?.toISOString() ?? '',
      billingUrl: `${config.FRONTEND_URL}/billing`,
    });
  }

  if (ended > 0) invalidateInstituteCache();
  return { ended };
}

/** Week-before reminder that the next auto-debit is coming. */
export async function runUpcomingRenewalReminders(): Promise<{ reminded: number }> {
  const now = Date.now();
  const windowStart = new Date(now + 6 * 24 * 60 * 60 * 1000);
  const windowEnd = new Date(now + 8 * 24 * 60 * 60 * 1000);
  const candidates = await Institute.find({
    billingStatus: 'active',
    cancelAtCycleEnd: { $ne: true },
    accessState: { $in: ['active', 'frozen-pending-dns'] },
    nextBillingDate: { $gte: windowStart, $lte: windowEnd },
    razorpaySubscriptionId: { $exists: true, $nin: [null, ''] },
  });

  let reminded = 0;
  for (const institute of candidates) {
    const due = institute.nextBillingDate!;
    if (institute.upcomingRenewalRemindedFor && Math.abs(institute.upcomingRenewalRemindedFor.getTime() - due.getTime()) < 60_000) {
      continue;
    }
    institute.upcomingRenewalRemindedFor = due;
    await institute.save();
    await notifyPoc(institute, 'billing.upcoming-renewal', {
      nextBillingDate: due.toISOString(),
      amount: institute.recurringCycleAmounts ? `Rs. ${(institute.recurringCycleAmounts.total / 100).toFixed(2)}` : 'your subscription amount',
      billingUrl: `${config.FRONTEND_URL}/billing`,
    });
    reminded++;
  }
  if (reminded > 0) invalidateInstituteCache();
  return { reminded };
}

/** Last 7 days of a scheduled cancel: banner + in-app for every user on the institute. */
export async function runCycleEndAccessWarnings(): Promise<{ warned: number }> {
  const now = Date.now();
  const horizon = new Date(now + 7 * 24 * 60 * 60 * 1000);
  const candidates = await Institute.find({
    cancelAtCycleEnd: true,
    accessState: { $in: ['active', 'overdue', 'frozen-pending-dns'] },
    nextBillingDate: { $exists: true, $gte: new Date(now), $lte: horizon },
  });

  let warned = 0;
  for (const institute of candidates) {
    if (institute.continuationStartsAt && !institute.continuationSubscriptionId && institute.razorpaySubscriptionId) {
      continue;
    }
    const due = institute.nextBillingDate!;
    if (institute.cycleEndWarnedFor && Math.abs(institute.cycleEndWarnedFor.getTime() - due.getTime()) < 60_000) {
      continue;
    }
    institute.cycleEndWarnedFor = due;
    await institute.save();
    const users = await User.find({ instituteId: institute._id }).select('_id email');
    for (const user of users) {
      await sendNotification({
        userId: user._id,
        email: user.email,
        templateKey: 'billing.access-ending-soon',
        data: {
          instituteName: institute.name,
          endDate: due.toISOString(),
        },
        channels: ['in-app'],
      });
    }
    warned++;
  }
  if (warned > 0) invalidateInstituteCache();
  return { warned };
}

export async function runBillingDataRetentionPurge(): Promise<{ purged: number }> {
  const now = new Date();
  const retentionAgo = new Date(now.getTime() - DATA_RETENTION_MS);
  const candidates = await Institute.find({
    dataPurgedAt: { $exists: false },
    $or: [
      { dataRetentionEndsAt: { $lte: now } },
      { accessState: 'suspended-non-payment', gracePeriodEndsAt: { $lte: retentionAgo } },
      { accessState: 'cancelled', accessSuspendedAt: { $lte: retentionAgo } },
    ],
  });

  let purged = 0;
  for (const institute of candidates) {
    const pocEmail = institute.pointOfContact?.email;
    const pocName = institute.pointOfContact?.name ?? '';
    const instituteName = institute.name;
    await purgeInstituteAcademicData(institute);
    purged++;
    if (pocEmail) {
      await sendNotification({
        email: pocEmail,
        templateKey: 'billing.data-purged',
        data: { instituteName, pocName },
        channels: ['email'],
      });
    }
  }
  return { purged };
}
