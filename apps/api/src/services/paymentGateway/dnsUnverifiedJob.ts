import { Institute, IInstitute } from '../../models/Institute';
import { getRazorpayGateway } from './razorpayGateway';
import { resolveFirstPaidCycleEndsAt } from './billingLifecycle';
import { isDnsVerificationComplete, invalidateInstituteCache } from '../instituteService';
import { sendNotification } from '../notifications/notificationService';
import { audit } from '../auditService';
import { logger } from '../../utils/logger';

/** Schedule cycle-end cancel ~48h before the next charge so a late DNS verify still has time. */
const DNS_UNVERIFIED_CANCEL_HORIZON_MS = 48 * 60 * 60 * 1000;

/**
 * Paid first cycle, DNS never completed: keep the paid cycle (non-refundable) but do not
 * renew. Cancels at cycle end so Razorpay does not take a second charge.
 */
export async function scheduleCancelAtCycleEnd(
  institute: IInstitute,
  reason: 'dns-unverified' | 'payment-method-removed',
): Promise<boolean> {
  if (institute.cancelAtCycleEnd) return false;
  if (!institute.razorpaySubscriptionId) return false;

  try {
    await getRazorpayGateway().cancelSubscription(institute.razorpaySubscriptionId, true);
  } catch (cycleEndError) {
    try {
      await getRazorpayGateway().cancelSubscription(institute.razorpaySubscriptionId, false);
    } catch (error) {
      logger.error('Failed to schedule cycle-end cancellation', {
        instituteId: String(institute._id),
        subscriptionId: institute.razorpaySubscriptionId,
        reason,
        error: error instanceof Error ? error.message : String(error),
        cycleEndError: cycleEndError instanceof Error ? cycleEndError.message : String(cycleEndError),
      });
      return false;
    }
  }

  institute.cancelAtCycleEnd = true;
  institute.cancelReason = reason;
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'billing.cancel-scheduled',
    entity: 'Institute',
    entityId: institute._id,
    after: { reason, subscriptionId: institute.razorpaySubscriptionId, nextBillingDate: institute.nextBillingDate },
  });

  if (institute.pointOfContact?.email) {
    const cycleEnd = await resolveFirstPaidCycleEndsAt(institute);
    const templateKey = reason === 'dns-unverified'
      ? 'billing.dns-unverified-ending'
      : 'billing.payment-method-removed';
    await sendNotification({
      email: institute.pointOfContact.email,
      templateKey,
      data: { endDate: (cycleEnd ?? institute.nextBillingDate)?.toISOString() ?? '' },
      channels: ['in-app', 'email'],
    });
  }

  return true;
}

export async function runUnverifiedDnsSubscriptionExpiry(): Promise<{ scheduled: number }> {
  const horizon = new Date(Date.now() + DNS_UNVERIFIED_CANCEL_HORIZON_MS);
  const candidates = await Institute.find({
    accessState: 'frozen-pending-dns',
    billingStatus: 'active',
    requireDnsVerification: true,
    razorpaySubscriptionId: { $exists: true, $nin: [null, ''] },
    cancelAtCycleEnd: { $ne: true },
  });

  let scheduled = 0;
  for (const institute of candidates) {
    if (isDnsVerificationComplete(institute)) continue;
    const cycleEnd = await resolveFirstPaidCycleEndsAt(institute);
    if (!cycleEnd || cycleEnd.getTime() > horizon.getTime()) continue;
    if (await scheduleCancelAtCycleEnd(institute, 'dns-unverified')) scheduled++;
  }
  return { scheduled };
}
