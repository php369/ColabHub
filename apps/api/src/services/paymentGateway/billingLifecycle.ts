import crypto from 'crypto';
import mongoose from 'mongoose';
import { Institute, IInstitute } from '../../models/Institute';
import { User } from '../../models/User';
import { Term } from '../../models/Term';
import { TermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Project } from '../../models/Project';
import { Group } from '../../models/Group';
import { Application } from '../../models/Application';
import { Window } from '../../models/Window';
import { Assessment } from '../../models/Assessment';
import { StudentEvaluation } from '../../models/StudentEvaluation';
import { Submission } from '../../models/Submission';
import { GroupSubmission } from '../../models/GroupSubmission';
import { MeetingLog } from '../../models/MeetingLog';
import { MeetingRequest } from '../../models/MeetingRequest';
import { JoinRequest } from '../../models/JoinRequest';
import { GroupSizeExtensionRequest } from '../../models/GroupSizeExtensionRequest';
import { CarryForwardRequest } from '../../models/CarryForwardRequest';
import { RescheduleRequest } from '../../models/RescheduleRequest';
import { Panel } from '../../models/Panel';
import { PanelAssignment } from '../../models/PanelAssignment';
import { ExternalMark } from '../../models/ExternalMark';
import { Feedback } from '../../models/Feedback';
import { SystemConfig } from '../../models/SystemConfig';
import { Notification } from '../../models/Notification';
import { GoogleCalendarToken } from '../../models/GoogleCalendarToken';
import { PaymentRecord } from '../../models/PaymentRecord';
import { getEffectiveAccessState, invalidateInstituteCache, isDnsVerificationComplete } from '../instituteService';
import { invalidateSystemConfigCache } from '../systemConfigService';
import { audit } from '../auditService';
import { logger } from '../../utils/logger';

/** MD4: full access continues for 2 days after a failed charge. */
export const GRACE_PERIOD_MS = 2 * 24 * 60 * 60 * 1000;
/** After lockout, academic data is retained for 1 month. Then we purge. */
export const DATA_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** Institute-admin may use billing (request resume/export) for 7 days after lockout. */
export const BILLING_DESK_MS = 7 * 24 * 60 * 60 * 1000;
export const RESUME_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** Global-admin export grant on the Control Panel Exports page. */
export const EXPORT_GRANT_MS = 48 * 60 * 60 * 1000;
/** Razorpay start_at vs old cycle end can lag by a few hours — stay active through that hole. */
export const CONTINUATION_SKEW_MS = 6 * 60 * 60 * 1000;
const CONTINUATION_START_FLOOR_SECONDS = 5 * 60;
/** MD4: rolling monthly cycle — must stay aligned with checkoutService BILLING_PERIOD_SECONDS. */
export const BILLING_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
/** Slack when deciding whether nextBillingDate is a real cycle end vs a deferred Razorpay charge_at. */
const REASONABLE_CYCLE_SLACK_MS = 15 * 24 * 60 * 60 * 1000;

/**
 * MD3/DNS: end of the first paid billing cycle (~1 month from first capture).
 * Razorpay `charge_at` can be pushed years out (100% recurring promo holds) — that is not
 * the DNS verification window; this helper derives the institute-facing deadline instead.
 */
export async function resolveFirstPaidCycleEndsAt(
  institute: Pick<IInstitute, '_id' | 'nextBillingDate'>,
): Promise<Date | undefined> {
  const firstPayment = await PaymentRecord.findOne(
    { instituteId: institute._id, status: 'success' },
    { timestamp: 1 },
    { sort: { timestamp: 1 } },
  ).lean();

  const fromFirstPayment = firstPayment?.timestamp
    ? new Date(firstPayment.timestamp.getTime() + BILLING_PERIOD_MS)
    : undefined;

  const nextBilling = institute.nextBillingDate;
  if (fromFirstPayment) {
    if (nextBilling && nextBilling.getTime() <= fromFirstPayment.getTime() + REASONABLE_CYCLE_SLACK_MS) {
      return nextBilling;
    }
    return fromFirstPayment;
  }

  if (nextBilling && nextBilling.getTime() - Date.now() <= BILLING_PERIOD_MS + REASONABLE_CYCLE_SLACK_MS) {
    return nextBilling;
  }

  return undefined;
}

export function beginAccessLockout(institute: IInstitute): void {
  const now = new Date();
  if (!institute.accessSuspendedAt) institute.accessSuspendedAt = now;
  if (!institute.dataRetentionEndsAt) {
    institute.dataRetentionEndsAt = new Date(now.getTime() + DATA_RETENTION_MS);
  }
  if (!institute.billingDeskEndsAt) {
    institute.billingDeskEndsAt = new Date(now.getTime() + BILLING_DESK_MS);
  }
  // An abandoned "Keep subscription" attempt (checkout created, Autopay never authorized) must
  // not linger past lockout — isContinuationPendingAuth already refuses it once locked, this
  // just stops the dead id/date sitting on the record. The Razorpay object itself (still
  // 'created'/unauthenticated) is harmless left uncancelled; no user id is on file to notify.
  institute.continuationSubscriptionId = undefined;
  institute.continuationStartsAt = undefined;
}

export function clearAccessLockout(institute: IInstitute): void {
  institute.accessSuspendedAt = undefined;
  institute.dataRetentionEndsAt = undefined;
  institute.billingDeskEndsAt = undefined;
  institute.cancelAtCycleEnd = undefined;
  institute.cancelReason = undefined;
  institute.resumeToken = undefined;
  institute.resumeTokenExpiresAt = undefined;
  institute.gracePeriodEndsAt = undefined;
  institute.resumeRequestedAt = undefined;
  institute.exportRequestedAt = undefined;
  institute.exportGrantExpiresAt = undefined;
  institute.continuationSubscriptionId = undefined;
  institute.continuationStartsAt = undefined;
  institute.cycleEndWarnedFor = undefined;
}

export function isDataPurged(institute: Pick<IInstitute, 'dataPurgedAt'> | null | undefined): boolean {
  return !!institute?.dataPurgedAt;
}

export function computedRetentionEndsAt(
  institute: Pick<IInstitute, 'dataRetentionEndsAt' | 'accessSuspendedAt' | 'gracePeriodEndsAt' | 'nextBillingDate' | 'accessState' | 'cancelAtCycleEnd'> | null | undefined,
): Date | undefined {
  if (!institute) return undefined;
  if (institute.dataRetentionEndsAt) return institute.dataRetentionEndsAt;
  const state = getEffectiveAccessState(institute);
  if (state === 'suspended-non-payment' && institute.gracePeriodEndsAt) {
    return new Date(institute.gracePeriodEndsAt.getTime() + DATA_RETENTION_MS);
  }
  if (state === 'cancelled') {
    const start = institute.accessSuspendedAt ?? institute.nextBillingDate;
    if (start) return new Date(start.getTime() + DATA_RETENTION_MS);
  }
  return undefined;
}

export function isRetentionOpen(institute: IInstitute | null | undefined): boolean {
  if (!institute || institute.dataPurgedAt) return false;
  const ends = computedRetentionEndsAt(institute);
  if (ends) return ends.getTime() > Date.now();
  const state = getEffectiveAccessState(institute);
  return state === 'overdue' || state === 'suspended-non-payment' || state === 'cancelled' || !!institute.cancelAtCycleEnd;
}

export function isLockedOut(
  institute: Pick<IInstitute, 'accessState' | 'gracePeriodEndsAt' | 'cancelAtCycleEnd' | 'nextBillingDate' | 'continuationSubscriptionId' | 'continuationStartsAt' | 'razorpaySubscriptionId'> | null | undefined,
): boolean {
  const state = getEffectiveAccessState(institute);
  return state === 'suspended-non-payment' || state === 'cancelled';
}

/**
 * Checkout created, Autopay not yet authorized — still a scheduled cancel.
 * Deliberately false once the institute is actually locked out: a `continuationSubscriptionId`
 * left over from an abandoned "Keep subscription" attempt (never authorized before the honor
 * period's wait cap expired) must not reopen checkout as a side door around the resume-token
 * gate — self-serve checkout after lockout is disallowed by design (MD2 amended).
 */
export function isContinuationPendingAuth(
  institute: Pick<IInstitute, 'continuationSubscriptionId' | 'accessState' | 'gracePeriodEndsAt' | 'cancelAtCycleEnd' | 'nextBillingDate' | 'continuationStartsAt' | 'razorpaySubscriptionId'> | null | undefined,
): boolean {
  if (!institute?.continuationSubscriptionId) return false;
  return !isLockedOut(institute);
}

/**
 * Autopay on the replacement sub is done. Keep access through Razorpay start_at lag
 * until the first plan charge (continuationStartsAt is cleared then).
 */
export function hasAuthorizedContinuation(
  institute: Pick<IInstitute, 'continuationSubscriptionId' | 'continuationStartsAt' | 'razorpaySubscriptionId' | 'cancelAtCycleEnd'> | null | undefined,
): boolean {
  if (!institute?.continuationStartsAt || institute.continuationSubscriptionId) return false;
  return !!institute.razorpaySubscriptionId && !institute.cancelAtCycleEnd;
}

export function isWithinContinuationSkew(
  institute: Pick<IInstitute, 'continuationStartsAt'> | null | undefined,
  now = Date.now(),
): boolean {
  const start = institute?.continuationStartsAt?.getTime();
  if (!start) return false;
  return now < start + CONTINUATION_SKEW_MS;
}

export function isHonorPeriod(
  institute: Pick<IInstitute, 'cancelAtCycleEnd' | 'accessState' | 'gracePeriodEndsAt' | 'nextBillingDate' | 'continuationSubscriptionId' | 'continuationStartsAt' | 'razorpaySubscriptionId'> | null | undefined,
): boolean {
  if (!institute?.cancelAtCycleEnd) return false;
  if (hasAuthorizedContinuation(institute)) return false;
  const state = getEffectiveAccessState(institute);
  return state === 'active' || state === 'overdue' || state === 'frozen-pending-dns';
}

export function isBillingDeskOpen(institute: IInstitute | null | undefined, now = Date.now()): boolean {
  if (!institute || institute.dataPurgedAt) return false;
  if (!isLockedOut(institute)) return false;
  if (institute.billingDeskEndsAt) return institute.billingDeskEndsAt.getTime() > now;
  if (institute.accessSuspendedAt) return institute.accessSuspendedAt.getTime() + BILLING_DESK_MS > now;
  return true;
}

export function isExportGrantActive(institute: IInstitute | null | undefined, now = Date.now()): boolean {
  if (!institute || institute.dataPurgedAt) return false;
  return !!institute.exportGrantExpiresAt && institute.exportGrantExpiresAt.getTime() > now;
}

/** Resume a live institute (same data) only while retention is open — used by the admin-issued token. */
export function canResumeSubscription(institute: IInstitute): boolean {
  if (isDataPurged(institute) || !isRetentionOpen(institute)) return false;
  return isLockedOut(institute);
}

export function canRequestResumeOrExport(institute: IInstitute): boolean {
  return isBillingDeskOpen(institute);
}

export function continuationStartUnix(honorUntil: Date, nowMs = Date.now()): number {
  const honorUnix = Math.floor(honorUntil.getTime() / 1000);
  const floor = Math.floor(nowMs / 1000) + CONTINUATION_START_FLOOR_SECONDS;
  return Math.max(honorUnix, floor);
}

/** After Autopay on the replacement sub: ColabHub follows the new id; old sub is history. */
export function applyAuthorizedContinuation(
  institute: IInstitute,
  newSubscriptionId: string,
  chargeAtUnix?: number | null,
): void {
  if (institute.razorpaySubscriptionId && institute.razorpaySubscriptionId !== newSubscriptionId) {
    const former = institute.formerRazorpaySubscriptionIds ?? [];
    if (!former.includes(institute.razorpaySubscriptionId)) {
      institute.formerRazorpaySubscriptionIds = [...former, institute.razorpaySubscriptionId];
    }
  }
  institute.razorpaySubscriptionId = newSubscriptionId;
  institute.continuationSubscriptionId = undefined;
  const start = chargeAtUnix
    ? new Date(chargeAtUnix * 1000)
    : institute.continuationStartsAt;
  if (start) {
    institute.continuationStartsAt = start;
    institute.nextBillingDate = start;
  }
  institute.cancelAtCycleEnd = undefined;
  institute.cancelReason = undefined;
  institute.cycleEndWarnedFor = undefined;
  if (institute.billingStatus === 'cancelled' || !institute.billingStatus) {
    institute.billingStatus = 'active';
  }
}

export function isFormerRazorpaySubscription(institute: IInstitute, subscriptionId: string): boolean {
  return (institute.formerRazorpaySubscriptionIds ?? []).includes(subscriptionId);
}

export function restoredAccessState(institute: IInstitute): 'active' | 'frozen-pending-dns' {
  return isDnsVerificationComplete(institute) ? 'active' : 'frozen-pending-dns';
}

export function newResumeToken(): { token: string; expiresAt: Date } {
  return {
    token: crypto.randomBytes(24).toString('base64url'),
    expiresAt: new Date(Date.now() + RESUME_TOKEN_TTL_MS),
  };
}

export async function loadInstituteByResumeToken(token: string): Promise<IInstitute | null> {
  if (!token?.trim()) return null;
  const institute = await Institute.findOne({ resumeToken: token.trim() });
  if (!institute) return null;
  if (!institute.resumeTokenExpiresAt || institute.resumeTokenExpiresAt.getTime() <= Date.now()) return null;
  if (!canResumeSubscription(institute)) return null;
  return institute;
}

export async function buildInstituteExport(instituteId: mongoose.Types.ObjectId) {
  const institute = await Institute.findById(instituteId);
  if (!institute) throw new Error('INSTITUTE_NOT_FOUND');

  const [users, terms, projects, groups, invoices] = await Promise.all([
    User.find({ instituteId }).select('name email role department studentId facultyId createdAt').lean(),
    Term.find({ instituteId }).select('name academicYear status startDate endDate').lean(),
    Project.find({ instituteId }).select('projectId title brief department status facultyName createdAt').lean(),
    Group.find({ instituteId }).select('groupId groupName groupCode status createdAt').lean(),
    PaymentRecord.find({ instituteId }).select('ourInvoiceNumber timestamp total status billedTo').sort({ timestamp: -1 }).lean(),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    retentionEndsAt: institute.dataRetentionEndsAt?.toISOString() ?? null,
    institute: {
      name: institute.name,
      shortName: institute.shortName,
      emailDomains: institute.emailDomains,
      plan: institute.plan,
      accessState: getEffectiveAccessState(institute),
      pointOfContact: institute.pointOfContact,
    },
    users: users.map((u) => ({
      name: u.name,
      email: u.email,
      role: u.role,
      department: u.department,
      studentId: u.studentId,
      facultyId: u.facultyId,
      createdAt: u.createdAt,
    })),
    terms,
    projects,
    groups,
    invoices: invoices.map((inv) => ({
      invoiceNumber: inv.ourInvoiceNumber,
      date: inv.timestamp,
      totalPaise: inv.total,
      status: inv.status,
      billedTo: inv.billedTo,
    })),
  };
}

/**
 * After the 1-month legal hold: drop academic/operational data, keep invoices + audit,
 * release email domains so they can enroll again. Irreversible.
 */
export async function purgeInstituteAcademicData(institute: IInstitute): Promise<void> {
  if (institute.dataPurgedAt) return;
  const instituteId = institute._id;

  const users = await User.find({ instituteId }).select('_id').lean();
  const userIds = users.map((u) => u._id);
  const terms = await Term.find({ instituteId }).select('_id').lean();
  const termIds = terms.map((t) => t._id);

  const byInstitute = [
    Project.deleteMany({ instituteId }),
    Group.deleteMany({ instituteId }),
    Application.deleteMany({ instituteId }),
    MeetingLog.deleteMany({ instituteId }),
    Feedback.deleteMany({ instituteId }),
    SystemConfig.deleteMany({ instituteId }),
  ];
  const byTerm = termIds.length > 0
    ? [
        TermTrack.deleteMany({ termId: { $in: termIds } }),
        Enrollment.deleteMany({ termId: { $in: termIds } }),
        Window.deleteMany({ termId: { $in: termIds } }),
        Assessment.deleteMany({ termId: { $in: termIds } }),
        StudentEvaluation.deleteMany({ termId: { $in: termIds } }),
        Submission.deleteMany({ termId: { $in: termIds } }),
        GroupSubmission.deleteMany({ termId: { $in: termIds } }),
        JoinRequest.deleteMany({ termId: { $in: termIds } }),
        GroupSizeExtensionRequest.deleteMany({ termId: { $in: termIds } }),
        CarryForwardRequest.deleteMany({ termId: { $in: termIds } }),
        MeetingRequest.deleteMany({ termId: { $in: termIds } }),
        RescheduleRequest.deleteMany({ termId: { $in: termIds } }),
        Panel.deleteMany({ termId: { $in: termIds } }),
        PanelAssignment.deleteMany({ termId: { $in: termIds } }),
        ExternalMark.deleteMany({ termId: { $in: termIds } }),
        Term.deleteMany({ instituteId }),
      ]
    : [];
  const byUser = userIds.length > 0
    ? [
        Notification.deleteMany({ userId: { $in: userIds } }),
        GoogleCalendarToken.deleteMany({ userId: { $in: userIds } }),
        User.deleteMany({ instituteId }),
      ]
    : [];

  await Promise.all([...byInstitute, ...byTerm, ...byUser]);

  institute.emailDomains = [];
  institute.dataPurgedAt = new Date();
  institute.resumeToken = undefined;
  institute.resumeTokenExpiresAt = undefined;
  institute.razorpaySubscriptionId = undefined;
  institute.continuationSubscriptionId = undefined;
  institute.continuationStartsAt = undefined;
  institute.resumeRequestedAt = undefined;
  institute.exportRequestedAt = undefined;
  institute.exportGrantExpiresAt = undefined;
  institute.billingDeskEndsAt = undefined;
  institute.status = 'suspended';
  await institute.save();
  invalidateInstituteCache();
  invalidateSystemConfigCache(instituteId);

  await audit({
    action: 'billing.data-purged',
    entity: 'Institute',
    entityId: instituteId,
    after: { dataRetentionEndsAt: institute.dataRetentionEndsAt, purgedAt: institute.dataPurgedAt },
  });

  logger.info('Purged academic data after billing retention window', {
    instituteId: String(instituteId),
    users: userIds.length,
    terms: termIds.length,
  });
}
