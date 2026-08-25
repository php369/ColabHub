import { Institute } from '../models/Institute';
import { PaymentRecord } from '../models/PaymentRecord';
import { User } from '../models/User';

/**
 * Platform-wide overview for the global admin home — money, growth, and which
 * institutes need attention. Cross-institute by definition; never scoped.
 */

/** accessStates that mean somebody has to do something about this institute. */
const ATTENTION_STATES = ['overdue', 'suspended-non-payment', 'frozen-pending-dns'] as const;

const ATTENTION_LABEL: Record<string, string> = {
  overdue: 'Payment overdue',
  'suspended-non-payment': 'Suspended — unpaid',
  'frozen-pending-dns': 'Awaiting DNS setup',
};

export interface PlatformOverview {
  revenue: {
    /** Integer paise, like every money field in PaymentRecord. */
    thisMonth: number;
    lastMonth: number;
  };
  institutes: {
    active: number;
    /** Became active within the last 30 days. */
    newThisMonth: number;
  };
  activeUsers: {
    /** Signed in within the last 7 / 30 days. */
    weekly: number;
    monthly: number;
  };
  needsAttention: Array<{
    instituteId: string;
    name: string;
    accessState: string;
    label: string;
  }>;
  /** Institutes still working through sign-up, by stage. */
  onboardingFunnel: Array<{ stage: string; label: string; count: number }>;
}

export async function getPlatformOverview(): Promise<PlatformOverview> {
  const now = new Date();
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const sumPaid = async (from: Date, to: Date) => {
    const [row] = await PaymentRecord.aggregate([
      { $match: { status: 'success', createdAt: { $gte: from, $lt: to } } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]);
    return row?.total ?? 0;
  };

  const [
    revenueThisMonth,
    revenueLastMonth,
    activeInstitutes,
    newInstitutes,
    weeklyActive,
    monthlyActive,
    attentionDocs,
    pendingDocs,
  ] = await Promise.all([
    sumPaid(startOfThisMonth, now),
    sumPaid(startOfLastMonth, startOfThisMonth),
    Institute.countDocuments({ status: 'active' }),
    Institute.countDocuments({ status: 'active', approvedAt: { $gte: thirtyDaysAgo } }),
    // lastSeen is refreshed on authenticated requests (activityTracker), so
    // this is genuine activity rather than just logins.
    User.countDocuments({ lastSeen: { $gte: sevenDaysAgo } }),
    User.countDocuments({ lastSeen: { $gte: thirtyDaysAgo } }),
    Institute.find({ accessState: { $in: ATTENTION_STATES } }).select('name accessState'),
    Institute.find({ status: 'pending' }).select('name submittedAt'),
  ]);

  const needsAttention = attentionDocs.map(i => ({
    instituteId: String(i._id),
    name: i.name,
    accessState: i.accessState ?? '',
    label: ATTENTION_LABEL[i.accessState ?? ''] ?? 'Needs attention',
  }));

  // Sign-up stages, in the order an institute moves through them.
  const invited = pendingDocs.filter(i => !(i as any).submittedAt).length;
  const submitted = pendingDocs.filter(i => (i as any).submittedAt).length;
  const awaitingDns = attentionDocs.filter(i => i.accessState === 'frozen-pending-dns').length;

  const onboardingFunnel = [
    { stage: 'invited', label: 'Link sent', count: invited },
    { stage: 'submitted', label: 'Form submitted', count: submitted },
    { stage: 'dns', label: 'Awaiting DNS', count: awaitingDns },
    { stage: 'active', label: 'Live', count: activeInstitutes },
  ];

  return {
    revenue: { thisMonth: revenueThisMonth, lastMonth: revenueLastMonth },
    institutes: { active: activeInstitutes, newThisMonth: newInstitutes },
    activeUsers: { weekly: weeklyActive, monthly: monthlyActive },
    needsAttention,
    onboardingFunnel,
  };
}
