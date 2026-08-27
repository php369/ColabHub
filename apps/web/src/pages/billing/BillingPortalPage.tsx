import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Loader2, Pencil,
  AlertTriangle, ArrowLeft, ChevronUp, ChevronDown, XCircle,
} from 'lucide-react';
import { BillingDetailsEditModal } from '@/components/billing/BillingDetailsEditModal';
import { apiClient } from '@/utils/api';
import { useApiQuery, useApiMutation } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { Wordmark } from '@/components/common/Wordmark';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPlanSeatLabel, PRICING_TIERS, STANDARD_SEAT_CAP } from '@/utils/pricing';
import {
  PaymentMethodLogo,
  paymentMethodSubtitle,
  paymentMethodTitle,
  hasPaymentMethodSnapshot,
  type PaymentMethodSnapshot,
} from '@/components/billing/CardNetworkLogo';
import { HostedBillingLegalNav } from '@/components/billing/HostedBillingLegalNav';
import { razorpayCheckoutMethodOptions, razorpayPrefill, razorpaySubscriptionUpdateOptions } from '@/utils/razorpayCheckout';
import { formatAddressLines } from '@/utils/addressFormat';
import { FUNNEL_RAZORPAY_THEME_HEX, funnelBillingCtaClass } from '@/utils/funnelTheme';

/**
 * M3.1 — the billing portal. Standalone page, no AppLayout/Sidebar. Sibling of
 * InstituteOnboardingCheckout.tsx: cream/white split, 35/65, right pane scrolls
 * on desktop. Layout follows a hosted-billing pattern (section labels + whitespace,
 * no card chrome): current subscription, payment method, read-only billing info
 * with an edit modal, invoice history.
 *
 * Razorpay's model is one mandate per subscription, replaced in place via
 * Checkout.js `subscription_card_change` — never a second card alongside.
 */

interface BillingAddress {
  line1: string;
  line2?: string;
  city: string;
  district?: string;
  state: string;
  pin: string;
  country?: string;
}

interface CardOnFile extends PaymentMethodSnapshot {}

interface BillingStatus {
  plan?: 'standard' | 'institution';
  requestedTier?: 'standard' | 'institution';
  seatLimit?: number;
  expectedStudentCount?: { min: number; max: number };
  accessState?: string;
  billingStatus?: string;
  nextBillingDate?: string;
  gracePeriodEndsAt?: string;
  razorpaySubscriptionId?: string;
  paymentMethodStatus?: string;
  billToUniversity?: boolean;
  legalName?: string;
  gstin?: string;
  billingAddress?: BillingAddress;
  payerAddress?: BillingAddress;
  cancelAtCycleEnd?: boolean;
  cardOnFile?: CardOnFile;
  razorpayKeyId?: string;
  dataRetentionEndsAt?: string;
  dataPurgedAt?: string;
  canExport?: boolean;
  canResume?: boolean;
  canKeepSubscription?: boolean;
  continuationPending?: boolean;
  continuationAuthorized?: boolean;
  billingDeskOpen?: boolean;
  canRequestResume?: boolean;
  canRequestExport?: boolean;
  resumeRequestedAt?: string;
  exportRequestedAt?: string;
  billingDeskEndsAt?: string;
  exportGrantExpiresAt?: string;
  recurringCycleAmounts?: { subtotal: number; discountAmount?: number; cgst: number; sgst: number; igst: number; total: number };
  appliedPromoCode?: string;
  promoEndsAfterPaidCount?: number;
  pointOfContact?: { name?: string; email?: string; phone?: string };
  expectedFacultyCount?: { min: number; max: number };
  adminSetPrice?: number;
  planChange?: PlanChangeSummary;
}

interface PlanChangeSummary {
  direction: 'upgrade' | 'downgrade';
  targetPlan: 'standard' | 'institution';
  effectiveMode: 'immediate' | 'cycle-end';
  targetPricePaise?: number;
  targetSeatLimit?: number;
  requestedAt?: string;
  approvedAt?: string;
  authorizedAt?: string;
  awaitingPrice: boolean;
  awaitingAuthorization: boolean;
}

interface InvoiceRow {
  _id: string;
  timestamp: string;
  total: number;
  status: string;
  ourInvoiceNumber?: string;
}

interface CheckoutResult {
  razorpaySubscriptionId: string;
  razorpayKeyId?: string;
  cycleOneAmountPaise: number;
  cycleTwoAmountPaise?: number;
  continuation?: boolean;
}

const RAZORPAY_LOGO_URL = `${window.location.origin}/branding/ColabHub-Mark.png`;

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatAddress(addr?: BillingAddress): string[] {
  if (!addr?.line1) return ['—'];
  return formatAddressLines(addr);
}

function invoiceStatusLabel(status: string): string {
  const key = (status ?? '').toLowerCase();
  if (key === 'success' || key === 'paid') return 'Paid';
  if (key === 'pending') return 'Pending';
  if (key === 'failed') return 'Failed';
  if (key === 'refunded') return 'Refunded';
  return status || '—';
}

function invoiceStatusPill(status: string) {
  const label = invoiceStatusLabel(status);
  const styles: Record<string, string> = {
    Paid: 'bg-emerald-50 text-emerald-800',
    Pending: 'bg-amber-50 text-amber-800',
    Failed: 'bg-[#BE4D3A]/10 text-[#BE4D3A]',
    Refunded: 'bg-[#F3EDE2] text-[#7A736A]',
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${styles[label] ?? 'bg-[#F3EDE2] text-[#7A736A]'}`}>
      {label}
    </span>
  );
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if ((window as any).Razorpay) return resolve(true);
    const existing = document.querySelector('script[data-razorpay-checkout]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const sectionLabel = 'text-[11px] font-medium uppercase tracking-[0.16em] text-[#A8A094]';
const footerLink = 'underline-offset-2 hover:underline hover:text-[#7A736A]';

export function BillingPortalPage() {
  const navigate = useNavigate();
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [billingModalOpen, setBillingModalOpen] = useState(false);

  const statusQuery = useApiQuery<BillingStatus>(
    queryKeys.billing.status(),
    () => apiClient.get('/billing/status'),
    { staleTime: staleTimes.standard }
  );
  const invoicesQuery = useApiQuery<InvoiceRow[]>(
    queryKeys.billing.invoices(),
    () => apiClient.get('/billing/invoices'),
    { staleTime: staleTimes.standard }
  );

  useEffect(() => {
    void loadRazorpayCheckoutScript();
  }, []);

  const handleReturn = useCallback(() => {
    navigate('/dashboard');
  }, [navigate]);

  const [settingUp, setSettingUp] = useState(false);
  const [requesting, setRequesting] = useState<'resume' | 'export' | null>(null);
  const handleSetUpPayment = useCallback(async () => {
    setSettingUp(true);
    try {
      const res = await apiClient.post<CheckoutResult>('/billing/checkout', {}, undefined, 0);
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Checkout could not be created.');
      if (!res.data.razorpayKeyId || !res.data.razorpaySubscriptionId) {
        throw new Error('Payment could not be started — missing checkout details. Try again in a moment.');
      }
      const ready = await loadRazorpayCheckoutScript();
      if (!ready || !(window as any).Razorpay) throw new Error('Could not load the payment element — check your connection and try again.');
      const poc = statusQuery.data?.pointOfContact;
      const method = razorpayCheckoutMethodOptions();
      const prefill = razorpayPrefill({ name: poc?.name, email: poc?.email, phone: poc?.phone });
      const rzp = new (window as any).Razorpay({
        key: res.data.razorpayKeyId,
        subscription_id: res.data.razorpaySubscriptionId,
        name: 'ColabHub',
        description: res.data.continuation
          ? 'Authorize Autopay for the next cycle — you will not be charged the plan amount today'
          : 'Subscription setup',
        image: RAZORPAY_LOGO_URL,
        theme: { color: FUNNEL_RAZORPAY_THEME_HEX },
        ...(prefill ? { prefill } : {}),
        ...(method ? { method } : {}),
        handler: () => {
          toast.success(res.data.continuation
            ? 'Payment method saved. The next plan charge is at the end of this cycle.'
            : 'Payment received — confirming with your bank now.');
          void statusQuery.refetch();
        },
      });
      rzp.open();
    } catch (e: any) {
      toast.error(e.message ?? 'Something went wrong starting checkout.');
    } finally {
      setSettingUp(false);
    }
  }, [statusQuery]);

  const handleRequest = useCallback(async (kind: 'resume' | 'export') => {
    setRequesting(kind);
    try {
      const res = await apiClient.post(`/billing/request-${kind}`, {});
      if (!res.success) throw new Error(res.error?.message ?? 'Request could not be sent.');
      toast.success(kind === 'resume'
        ? 'Restore requested. ColabHub will email a payment link if approved.'
        : 'Export requested. ColabHub will grant access if approved.');
      void statusQuery.refetch();
    } catch (e: any) {
      toast.error(e.message ?? 'Could not send that request.');
    } finally {
      setRequesting(null);
    }
  }, [statusQuery]);

  const [changingCard, setChangingCard] = useState(false);
  const handleChangeCard = useCallback(async () => {
    const status = statusQuery.data;
    if (!status?.razorpaySubscriptionId) {
      toast.error('There is no subscription to update.');
      return;
    }
    if (!status.razorpayKeyId) {
      toast.error('Payment method updates are unavailable in this environment.');
      return;
    }
    setChangingCard(true);
    const ready = await loadRazorpayCheckoutScript();
    if (!ready || !(window as any).Razorpay) {
      toast.error('Could not load the payment element — check your connection and try again.');
      setChangingCard(false);
      return;
    }
    const poc = status.pointOfContact;
    const { method, subscriptionCardChange } = razorpaySubscriptionUpdateOptions(status.cardOnFile);
    const prefill = razorpayPrefill({ name: poc?.name, email: poc?.email, phone: poc?.phone });
    const rzp = new (window as any).Razorpay({
      key: status.razorpayKeyId,
      subscription_id: status.razorpaySubscriptionId,
      ...(subscriptionCardChange ? { subscription_card_change: true } : {}),
      name: 'ColabHub',
      description: subscriptionCardChange ? 'Update payment method' : 'Update payment method — card or net banking',
      image: RAZORPAY_LOGO_URL,
      theme: { color: FUNNEL_RAZORPAY_THEME_HEX },
      ...(prefill ? { prefill } : {}),
      method,
      handler: () => {
        setChangingCard(false);
        toast.success('Payment method updated — this takes effect from your next billing cycle.');
      },
      modal: { ondismiss: () => setChangingCard(false) },
    });
    rzp.on('payment.failed', () => {
      setChangingCard(false);
      toast.error('Update did not complete. You can try again.');
    });
    rzp.open();
  }, [statusQuery.data]);

  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const cancelMutation = useApiMutation<{ cancelAtCycleEnd: boolean; immediate?: boolean; effectiveAt?: string }, void>(
    () => apiClient.post('/billing/cancel', {}),
    { invalidates: [queryKeys.billing.status()] }
  );
  const handleConfirmCancel = async () => {
    try {
      const result = await cancelMutation.mutateAsync();
      if (result?.immediate) {
        toast.success('Subscription cancelled.');
      } else {
        toast.success('Cancellation scheduled — you keep full access through the end of your current billing cycle.');
      }
      setConfirmingCancel(false);
    } catch {
      // useApiMutation's own onError already toasts the specific server message.
    }
  };

  const saveDetailsMutation = useApiMutation<unknown, Record<string, unknown>>(
    (body) => apiClient.patch('/billing/details', body),
    { invalidates: [queryKeys.billing.status()] }
  );

  const handleSaveDetails = async (payload: Record<string, unknown>) => {
    try {
      await saveDetailsMutation.mutateAsync(payload);
      toast.success('Billing details saved.');
      setBillingModalOpen(false);
    } catch {
      // toasted by useApiMutation already
    }
  };

  const status = statusQuery.data;
  const invoices = invoicesQuery.data ?? [];
  const planId = status?.plan ?? status?.requestedTier;
  const tierName = PRICING_TIERS.find((t) => t.id === planId)?.name ?? planId ?? 'No plan';
  const planLabel = planId ? `ColabHub ${tierName}` : 'ColabHub';
  const seatLabel = formatPlanSeatLabel({
    plan: planId,
    seatLimit: status?.seatLimit,
    expectedStudentCount: status?.expectedStudentCount,
  });
  const honorPeriod = !!status?.cancelAtCycleEnd && status?.accessState !== 'cancelled' && status?.accessState !== 'suspended-non-payment';
  const hasSubscription = !!status?.razorpaySubscriptionId || honorPeriod || !!status?.canKeepSubscription || !!status?.continuationAuthorized;
  const isCancelling = honorPeriod && !status?.continuationAuthorized;
  const isCancelled = status?.accessState === 'cancelled';
  const isLocked = status?.accessState === 'suspended-non-payment' || isCancelled;
  const canKeep = !!status?.canKeepSubscription;
  const deskOpen = !!status?.billingDeskOpen;
  const amounts = status?.recurringCycleAmounts;
  const unlimitedPromo = !!status?.appliedPromoCode && status?.promoEndsAfterPaidCount == null;
  const chargedTotal = unlimitedPromo ? 0 : (amounts?.total ?? 0);
  const addressee = status?.billToUniversity ? status.billingAddress : status?.payerAddress;
  const displayName = status?.pointOfContact?.name?.trim()
    || (status?.billToUniversity ? status.legalName : undefined)
    || '—';

  return (
    <div className="flex min-h-screen flex-col bg-[#f7efe3] lg:h-dvh lg:flex-row lg:overflow-hidden">
      <div className="flex shrink-0 flex-col px-6 py-10 sm:px-10 lg:h-full lg:w-[35%] lg:overflow-hidden lg:px-14 lg:py-14">
        <Wordmark />

        <div className="mt-10 max-w-sm lg:mt-0 lg:flex lg:flex-1 lg:flex-col lg:justify-center">
          <h1 className="font-heading text-[1.85rem] font-bold leading-[1.15] tracking-tight text-[#2E2A26] sm:text-[2.15rem] lg:text-[2.35rem]">
            ColabHub Billing — your plan, invoices, and payments in one place.
          </h1>
          {statusQuery.data?.accessState !== 'cancelled'
            && statusQuery.data?.accessState !== 'suspended-non-payment' && (
            <button
              type="button"
              onClick={handleReturn}
              className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B5449] underline-offset-2 hover:text-[#2E2A26] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to dashboard
            </button>
          )}
        </div>

        <nav
          aria-label="Billing legal"
          className="mt-10 flex max-w-sm flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#A8A094] lg:mt-auto"
        >
          <HostedBillingLegalNav className="flex flex-wrap items-center gap-x-2 gap-y-1" linkClassName={footerLink} />
        </nav>
      </div>

      <div
        data-lenis-prevent
        className="relative z-10 min-h-0 flex-1 bg-white px-6 py-10 shadow-[0_-8px_24px_-12px_rgba(46,42,38,0.06)] sm:px-10 lg:h-full lg:overflow-y-auto lg:px-16 lg:py-14 lg:shadow-[-12px_0_28px_-16px_rgba(46,42,38,0.08)]"
      >
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="mx-auto w-full max-w-[720px] pb-8"
        >
          {statusQuery.isLoading ? (
            <div className="space-y-8" aria-hidden>
              <Skeleton className="h-4 w-40 bg-[#F3EDE2]/80" />
              <Skeleton className="h-10 w-56 bg-[#F3EDE2]/70" />
              <Skeleton className="h-24 w-full bg-[#F3EDE2]/50" />
              <Skeleton className="h-16 w-full bg-[#F3EDE2]/40" />
            </div>
          ) : statusQuery.isError || !status ? (
            <div className="flex items-start gap-2.5 text-sm text-[#BE4D3A]">
              <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>Couldn&apos;t load your billing details. Refresh the page to try again.</span>
            </div>
          ) : (
            <>
              {isCancelling && (
                <div className="mb-8 flex items-start gap-2.5 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>
                    {status.continuationPending
                      ? <>Authorize Autopay to continue. Until you finish, access still ends on {formatDate(status.nextBillingDate)}.</>
                      : <>Your subscription is set to end on {formatDate(status.nextBillingDate)}. You keep full access until then. Add a payment method now to continue the next cycle — you will not be charged the plan amount today.</>}
                  </span>
                </div>
              )}
              {isCancelled && (
                <div className="mb-8 flex items-start gap-2.5 text-sm text-[#5B5449]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>
                    {status.dataPurgedAt
                      ? 'Your subscription has ended and academic data was removed after the one-month retention window. Invoices stay on file. A new enrollment would start fresh.'
                      : `Your subscription has ended and portal access is locked.${status.dataRetentionEndsAt ? ` We keep academic data until ${formatDate(status.dataRetentionEndsAt)}.` : ' We keep academic data for one month.'} Restore and export are available only if ColabHub approves a request.`}
                  </span>
                </div>
              )}
              {status.accessState === 'overdue' && (
                <div className="mb-8 flex items-start gap-2.5 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>
                    A payment is overdue{status.gracePeriodEndsAt ? ` — access continues through ${formatDate(status.gracePeriodEndsAt)}` : ''}.
                    Update your payment method below if the charge failed.
                    After grace, access is locked. We then keep academic data for one month.
                  </span>
                </div>
              )}
              {status.accessState === 'suspended-non-payment' && (
                <div className="mb-8 flex items-start gap-2.5 text-sm text-[#BE4D3A]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>
                    Access is locked after a failed payment.
                    {status.dataRetentionEndsAt
                      ? ` We keep academic data until ${formatDate(status.dataRetentionEndsAt)}.`
                      : ' We keep academic data for one month.'}
                    {' '}Restore and export are available only if ColabHub approves a request.
                  </span>
                </div>
              )}
              {isLocked && deskOpen && (
                <div className="mb-8 flex flex-wrap gap-2">
                  {status.canRequestResume ? (
                    <button
                      type="button"
                      onClick={() => void handleRequest('resume')}
                      disabled={requesting !== null}
                      className={funnelBillingCtaClass}
                    >
                      {requesting === 'resume' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Request restore
                    </button>
                  ) : status.resumeRequestedAt ? (
                    <p className="text-sm text-[#7A736A]">Restore requested {formatDate(status.resumeRequestedAt)}. Waiting for ColabHub.</p>
                  ) : null}
                  {status.canRequestExport ? (
                    <button
                      type="button"
                      onClick={() => void handleRequest('export')}
                      disabled={requesting !== null}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#D9D2C6] bg-white px-4 text-sm font-medium text-[#2E2A26] transition-colors hover:bg-[#FAF7F2] disabled:opacity-60"
                    >
                      {requesting === 'export' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Request export
                    </button>
                  ) : status.exportRequestedAt ? (
                    <p className="text-sm text-[#7A736A]">Export requested {formatDate(status.exportRequestedAt)}. Waiting for ColabHub.</p>
                  ) : null}
                </div>
              )}
              {isLocked && !deskOpen && !status.dataPurgedAt && (
                <p className="mb-8 text-sm text-[#7A736A]">
                  The seven-day request window has closed. ColabHub can still restore or grant an export until academic data is removed
                  {status.dataRetentionEndsAt ? ` on ${formatDate(status.dataRetentionEndsAt)}` : ''}.
                </p>
              )}

              <section>
                <div className="flex items-start justify-between gap-4">
                  <h2 className={sectionLabel}>Current subscription</h2>
                  {hasSubscription && !isCancelling && !isLocked && (
                    confirmingCancel ? null : (
                      <button
                        type="button"
                        onClick={() => setConfirmingCancel(true)}
                        className="shrink-0 rounded-md border border-[#D9D2C6] bg-white px-3 py-1.5 text-[13px] font-medium text-[#2E2A26] transition-colors hover:bg-[#FAF7F2]"
                      >
                        Cancel subscription
                      </button>
                    )
                  )}
                </div>

                {hasSubscription ? (
                  <>
                    <p className="mt-5 text-[15px] font-semibold text-[#2E2A26]">{planLabel}</p>
                    {amounts ? (
                      <p className="mt-1 font-heading text-[1.85rem] font-bold leading-tight tracking-tight text-[#2E2A26]">
                        {formatPaise(chargedTotal)}{' '}
                        <span className="text-[1.05rem] font-semibold">every month</span>
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-[#7A736A]">Recurring amount will appear after the next invoice.</p>
                    )}
                    <p className="mt-2 text-sm text-[#7A736A]">{seatLabel}</p>
                    {isCancelling ? (
                      <p className="mt-1.5 text-sm text-[#7A736A]">
                        Access continues through {formatDate(status.nextBillingDate)}.
                      </p>
                    ) : status.nextBillingDate ? (
                      <p className="mt-1.5 text-sm text-[#7A736A]">
                        Your next billing date is {formatDate(status.nextBillingDate)}.
                      </p>
                    ) : null}
                    {amounts && !isCancelling && (
                      <p className="mt-0.5 text-sm text-[#7A736A]">
                        Your next estimated payment will be {formatPaise(chargedTotal)}.
                      </p>
                    )}

                    {amounts && (
                      <button
                        type="button"
                        onClick={() => setDetailsOpen((v) => !v)}
                        className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-[#5B5449] underline-offset-2 hover:underline"
                      >
                        {detailsOpen ? 'Hide details' : 'Show details'}
                        {detailsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    )}

                    <AnimatePresence initial={false}>
                      {detailsOpen && amounts && (
                        <motion.div
                          key="subscription-details"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="mt-3 space-y-2 rounded-lg bg-[#F4F1EC] px-4 py-3.5 text-[13px]">
                            <div className="flex justify-between gap-4">
                              <span className="text-[#7A736A]">Subtotal</span>
                              <span className="tabular-nums font-medium text-[#2E2A26]">{formatPaise(amounts.subtotal)}</span>
                            </div>
                            {(amounts.discountAmount ?? 0) > 0 || unlimitedPromo ? (
                              <div className="flex justify-between gap-4">
                                <span className="text-[#7A736A]">
                                  Promotion{status.appliedPromoCode ? ` (${status.appliedPromoCode})` : ''}
                                </span>
                                <span className="tabular-nums font-medium text-emerald-700">
                                  −{formatPaise(unlimitedPromo ? amounts.subtotal : (amounts.discountAmount ?? 0))}
                                </span>
                              </div>
                            ) : null}
                            <div className="flex justify-between gap-4">
                              <span className="text-[#7A736A]">GST (18%)</span>
                              <span className="tabular-nums font-medium text-[#2E2A26]">
                                {formatPaise(unlimitedPromo ? 0 : amounts.cgst + amounts.sgst + amounts.igst)}
                              </span>
                            </div>
                            <div className="mt-2 flex justify-between gap-4 border-t border-[#E4DDD2] pt-3 font-semibold text-[#2E2A26]">
                              <span>Total</span>
                              <span className="tabular-nums">{formatPaise(chargedTotal)}</span>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {isCancelling && canKeep && !confirmingCancel && (
                      <div className="mt-5">
                        <button
                          type="button"
                          onClick={() => void handleSetUpPayment()}
                          disabled={settingUp}
                          className={`${funnelBillingCtaClass} px-5`}
                        >
                          {settingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Keep subscription'}
                        </button>
                        <p className="mt-2 text-[13px] text-[#7A736A]">
                          Add a payment method now. You will not be charged the plan amount today — the next charge is on {formatDate(status.nextBillingDate)}.
                          Your bank may still take a small mandate authentication (₹0 or ₹1). That is not a month of ColabHub.
                        </p>
                      </div>
                    )}

                    {confirmingCancel && (
                      <div className="mt-5">
                        <p className="text-sm text-[#2E2A26]">
                          Cancel your subscription? You&apos;ll keep full access through {formatDate(status.nextBillingDate)}, then it ends.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={handleConfirmCancel}
                            disabled={cancelMutation.isPending}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#BE4D3A] px-3 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#A5402F] disabled:opacity-60"
                          >
                            {cancelMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Yes, cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmingCancel(false)}
                            className="rounded-md border border-[#D9D2C6] px-3 py-1.5 text-[13px] font-medium text-[#5B5449] transition-colors hover:bg-[#FAF7F2]"
                          >
                            Keep subscription
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <p className="mt-5 text-[15px] font-semibold text-[#2E2A26]">{planLabel}</p>
                    <p className="mt-1 text-sm text-[#7A736A]">{seatLabel}</p>
                    <p className="mt-2 text-sm text-[#7A736A]">
                      {status.dataPurgedAt
                        ? 'No active subscription. Academic data for this institute was removed after the one-month window.'
                        : isLocked
                          ? 'No active subscription. Restore is only available through an approved ColabHub payment link.'
                          : 'No active subscription — set up payment to activate this plan.'}
                    </p>
                    {!isLocked && (
                    <button
                      type="button"
                      onClick={() => void handleSetUpPayment()}
                      disabled={settingUp}
                      className={`mt-5 ${funnelBillingCtaClass} px-5`}
                    >
                      {settingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Set up payment'}
                    </button>
                    )}
                  </>
                )}
              </section>

              <PlanChangeSection status={status} onChanged={() => void statusQuery.refetch()} />

              {hasSubscription && (
                <section className="mt-14">
                  <h2 className={sectionLabel}>Payment method</h2>
                  <div className="mt-5 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <PaymentMethodLogo payment={hasPaymentMethodSnapshot(status.cardOnFile) ? status.cardOnFile : undefined} />
                      {hasPaymentMethodSnapshot(status.cardOnFile) ? (
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#2E2A26]">
                            {paymentMethodTitle(status.cardOnFile)}
                          </p>
                          {paymentMethodSubtitle(status.cardOnFile) ? (
                            <p className="text-[13px] text-[#7A736A]">{paymentMethodSubtitle(status.cardOnFile)}</p>
                          ) : null}
                        </div>
                      ) : (
                        <div>
                          <p className="text-sm font-medium text-[#2E2A26]">Payment method on file</p>
                          <p className="text-[13px] text-[#7A736A]">
                            {status.paymentMethodStatus === 'failed'
                              ? 'The last charge failed — update your payment method to retry.'
                              : 'Details appear after the mandate is confirmed.'}
                          </p>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleChangeCard()}
                      disabled={changingCard || isLocked}
                      className="rounded p-1.5 text-[#A8A094] transition-colors hover:text-[#2E2A26] disabled:opacity-50"
                      aria-label="Update payment method"
                      title="Update payment method — card or net banking"
                    >
                      {changingCard ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pencil className="h-4 w-4" />}
                    </button>
                  </div>
                </section>
              )}

              <section className="mt-14">
                <h2 className={sectionLabel}>Billing information</h2>
                <dl className="mt-5 space-y-3 text-sm">
                  <InfoRow label="Name" value={displayName} />
                  <InfoRow label="Billed to" value={status.billToUniversity ? 'University' : 'Individual'} />
                  {status.billToUniversity && status.legalName && (
                    <InfoRow label="Legal name" value={status.legalName} />
                  )}
                  {status.billToUniversity && status.gstin && (
                    <InfoRow label="GSTIN" value={status.gstin} />
                  )}
                  <div className="flex items-baseline justify-between gap-6">
                    <dt className="shrink-0 text-[#7A736A]">Address</dt>
                    <dd className="text-right text-[#2E2A26]">
                      {formatAddress(addressee).map((line, i) => <div key={i}>{line}</div>)}
                    </dd>
                  </div>
                </dl>
                {!isLocked && (
                  <button
                    type="button"
                    onClick={() => setBillingModalOpen(true)}
                    className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B5449] underline-offset-2 hover:text-[#2E2A26] hover:underline"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Update information
                  </button>
                )}
              </section>

              <BillingDetailsEditModal
                open={billingModalOpen}
                onOpenChange={setBillingModalOpen}
                snapshot={{
                  billToUniversity: status.billToUniversity,
                  legalName: status.legalName,
                  gstin: status.gstin,
                  billingAddress: status.billingAddress,
                  payerAddress: status.payerAddress,
                }}
                onSave={handleSaveDetails}
                isSaving={saveDetailsMutation.isPending}
              />

              <section className="mt-14">
                <h2 className={sectionLabel}>Invoice history</h2>
                {invoicesQuery.isLoading ? (
                  <div className="mt-5 space-y-3" aria-hidden>
                    <Skeleton className="h-5 w-full bg-[#F3EDE2]/60" />
                    <Skeleton className="h-5 w-full bg-[#F3EDE2]/40" />
                  </div>
                ) : invoicesQuery.isError ? (
                  <p className="mt-5 text-sm text-[#BE4D3A]">Couldn&apos;t load invoices. Refresh to try again.</p>
                ) : invoices.length === 0 ? (
                  <p className="mt-5 text-sm text-[#7A736A]">No invoices yet.</p>
                ) : (
                  <div
                    className={`mt-5${invoices.length > 10 ? ' max-h-[31rem] overflow-y-auto overscroll-y-contain' : ''}`}
                  >
                    <table className="w-full table-fixed text-sm">
                      <colgroup>
                        <col className="w-[22%]" />
                        <col className="w-[18%]" />
                        <col className="w-[16%]" />
                        <col className="w-[26%]" />
                        <col className="w-[18%]" />
                      </colgroup>
                      <thead>
                        <tr className="sticky top-0 z-[1] bg-white text-left text-[11px] font-medium uppercase tracking-[0.12em] text-[#A8A094]">
                          <th className="pb-2 pr-5 font-medium">Date</th>
                          <th className="pb-2 pr-5 font-medium">Amount</th>
                          <th className="pb-2 pr-5 font-medium">Status</th>
                          <th className="pb-2 pr-5 font-medium">Description</th>
                          <th className="pb-2 font-medium">Invoice</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoices.map((inv) => (
                          <tr key={inv._id} className="border-t border-[#F0EBE3]">
                            <td className="py-3.5 pr-5 whitespace-nowrap text-[#2E2A26]">{formatDate(inv.timestamp)}</td>
                            <td className="py-3.5 pr-5 whitespace-nowrap tabular-nums text-[#2E2A26]">{formatPaise(inv.total)}</td>
                            <td className="py-3.5 pr-5">{invoiceStatusPill(inv.status)}</td>
                            <td className="py-3.5 pr-5 text-[#5B5449]">{planLabel}</td>
                            <td className="py-3.5">
                              {inv.status === 'success' && inv.ourInvoiceNumber ? (
                                <Link
                                  to={`/billing/invoice/${encodeURIComponent(inv.ourInvoiceNumber)}`}
                                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#5B5449] underline-offset-2 hover:text-[#2E2A26] hover:underline"
                                >
                                  Open
                                </Link>
                              ) : (
                                <span className="text-[#A8A094]">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-6">
      <dt className="shrink-0 text-[#7A736A]">{label}</dt>
      <dd className="text-right text-[#2E2A26]">{value}</dd>
    </div>
  );
}

const pcInput = 'w-full rounded-md border border-[#D9D2C6] bg-white px-3 py-2 text-sm text-[#2E2A26] outline-none focus:border-[#A8A094]';

/**
 * MD17–MD20: the Billing "Plan" section. Upgrade (Standard → Institution) is a request → ColabHub
 * prices it → the admin authorizes the new mandate (immediate switch by default). Downgrade
 * (Institution → Standard) schedules for cycle end and is seat-gated. Both are undoable while pending.
 */
function PlanChangeSection({ status, onChanged }: { status: BillingStatus; onChanged: () => void }) {
  const pc = status.planChange;
  const plan = status.plan;
  const isActive = status.accessState === 'active' || status.accessState === 'overdue';
  const eligible = isActive && !!status.razorpaySubscriptionId && !status.cancelAtCycleEnd
    && !status.continuationPending && (plan === 'standard' || plan === 'institution');

  const [mode, setMode] = useState<'idle' | 'upgrade' | 'downgrade'>('idle');
  const [busy, setBusy] = useState<null | 'request' | 'authorize' | 'cancel'>(null);
  const [form, setForm] = useState({
    sMin: String(status.expectedStudentCount?.min ?? ''),
    sMax: String(status.expectedStudentCount?.max ?? ''),
    fMin: String(status.expectedFacultyCount?.min ?? ''),
    fMax: String(status.expectedFacultyCount?.max ?? ''),
    seats: '',
    note: '',
  });

  if (!pc && !eligible) return null;

  const submitUpgrade = async () => {
    const sMin = Number(form.sMin), sMax = Number(form.sMax), fMin = Number(form.fMin), fMax = Number(form.fMax), seats = Number(form.seats);
    if (![sMin, sMax, fMin, fMax, seats].every((n) => Number.isFinite(n) && n >= 0)) {
      toast.error('Enter valid numbers for the expected ranges and seat count.');
      return;
    }
    setBusy('request');
    try {
      const res = await apiClient.post('/billing/plan-change', {
        targetPlan: 'institution',
        expectedStudentCount: { min: sMin, max: sMax },
        expectedFacultyCount: { min: fMin, max: fMax },
        seatLimit: seats,
        note: form.note.trim() || undefined,
      });
      if (!res.success) throw new Error(res.error?.message ?? 'Could not submit the upgrade request.');
      toast.success('Upgrade requested — ColabHub will send you a price to authorize.');
      setMode('idle');
      onChanged();
    } catch (e: any) {
      toast.error(e.message ?? 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const submitDowngrade = async () => {
    setBusy('request');
    try {
      const res = await apiClient.post('/billing/plan-change', { targetPlan: 'standard' });
      if (!res.success) throw new Error(res.error?.message ?? 'Could not schedule the downgrade.');
      toast.success('Downgrade scheduled for the end of your current cycle. Authorize the new (lower) mandate to confirm it.');
      setMode('idle');
      onChanged();
    } catch (e: any) {
      toast.error(e.message ?? 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const authorize = async () => {
    setBusy('authorize');
    try {
      const res = await apiClient.post<{ razorpaySubscriptionId: string; razorpayKeyId?: string; cycleOneAmountPaise: number; immediate: boolean }>(
        '/billing/plan-change/checkout', {}, undefined, 0,
      );
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Could not start authorization.');
      if (!res.data.razorpayKeyId || !res.data.razorpaySubscriptionId) {
        throw new Error('Authorization is unavailable in this environment.');
      }
      const ready = await loadRazorpayCheckoutScript();
      if (!ready || !(window as any).Razorpay) throw new Error('Could not load the payment element — check your connection and try again.');
      const poc = status.pointOfContact;
      const method = razorpayCheckoutMethodOptions();
      const prefill = razorpayPrefill({ name: poc?.name, email: poc?.email, phone: poc?.phone });
      const rzp = new (window as any).Razorpay({
        key: res.data.razorpayKeyId,
        subscription_id: res.data.razorpaySubscriptionId,
        name: 'ColabHub',
        description: res.data.immediate ? 'Institution upgrade — first cycle' : 'Authorize your new plan mandate',
        image: RAZORPAY_LOGO_URL,
        theme: { color: FUNNEL_RAZORPAY_THEME_HEX },
        ...(prefill ? { prefill } : {}),
        ...(method ? { method } : {}),
        handler: () => {
          toast.success(res.data.immediate
            ? 'Payment received — switching your plan now.'
            : 'Mandate authorized. Your plan changes at the end of this cycle.');
          setTimeout(onChanged, 1200);
        },
        modal: { ondismiss: () => setBusy(null) },
      });
      rzp.open();
    } catch (e: any) {
      toast.error(e.message ?? 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    setBusy('cancel');
    try {
      const res = await apiClient.post<{ tooLate?: boolean }>('/billing/plan-change/cancel', {});
      if (!res.success) throw new Error(res.error?.message ?? 'Could not cancel the plan change.');
      toast.success(res.data?.tooLate
        ? 'Too late to undo cleanly — your current subscription is ending at cycle end. Use "Keep subscription" to continue it.'
        : 'Plan change cancelled. Nothing else changes.');
      onChanged();
    } catch (e: any) {
      toast.error(e.message ?? 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const currentLabel = plan === 'institution' ? 'ColabHub Institution' : 'ColabHub Standard';

  return (
    <section className="mt-14">
      <h2 className={sectionLabel}>Plan</h2>

      {pc ? (
        <div className="mt-5 space-y-3">
          {pc.direction === 'upgrade' && pc.awaitingPrice && (
            <p className="text-sm text-[#5B5449]">
              <span className="font-medium text-[#2E2A26]">Institution upgrade requested.</span>{' '}
              ColabHub is preparing your price — you&apos;ll get an email to authorize the new payment mandate.
            </p>
          )}
          {pc.direction === 'upgrade' && !pc.awaitingPrice && !pc.authorizedAt && (
            <p className="text-sm text-[#5B5449]">
              <span className="font-medium text-[#2E2A26]">Institution upgrade priced at {formatPaise(pc.targetPricePaise ?? 0)}/month.</span>{' '}
              {pc.effectiveMode === 'immediate'
                ? 'Authorize the new mandate to switch now — the rest of your current Standard cycle is not credited.'
                : `Authorize the new mandate; the switch happens at your next renewal (${formatDate(status.nextBillingDate)}).`}
            </p>
          )}
          {pc.direction === 'downgrade' && (
            <p className="text-sm text-[#5B5449]">
              <span className="font-medium text-[#2E2A26]">Downgrade to Standard scheduled for {formatDate(status.nextBillingDate)}.</span>{' '}
              {pc.authorizedAt ? 'The new mandate is authorized.' : 'Authorize the new (lower) mandate to confirm it — no charge today.'}
            </p>
          )}
          {pc.authorizedAt && (
            <p className="text-[13px] text-[#7A736A]">Authorized — nothing more to do. The change applies automatically.</p>
          )}

          <div className="flex flex-wrap gap-2">
            {((pc.direction === 'upgrade' && !pc.awaitingPrice && !pc.authorizedAt)
              || (pc.direction === 'downgrade' && !pc.authorizedAt)) && (
              <button type="button" onClick={() => void authorize()} disabled={busy !== null} className={funnelBillingCtaClass}>
                {busy === 'authorize' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Authorize new mandate'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void cancel()}
              disabled={busy !== null}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#D9D2C6] bg-white px-4 text-sm font-medium text-[#2E2A26] transition-colors hover:bg-[#FAF7F2] disabled:opacity-60"
            >
              {busy === 'cancel' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Cancel this change'}
            </button>
          </div>
        </div>
      ) : mode === 'idle' ? (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#5B5449]">You&apos;re on <span className="font-medium text-[#2E2A26]">{currentLabel}</span>.</p>
          <button
            type="button"
            onClick={() => setMode(plan === 'standard' ? 'upgrade' : 'downgrade')}
            className="rounded-md border border-[#D9D2C6] bg-white px-3 py-1.5 text-[13px] font-medium text-[#2E2A26] transition-colors hover:bg-[#FAF7F2]"
          >
            {plan === 'standard' ? 'Upgrade to Institution' : 'Downgrade to Standard'}
          </button>
        </div>
      ) : mode === 'downgrade' ? (
        <div className="mt-5 space-y-3">
          <p className="text-sm text-[#5B5449]">
            Downgrading takes effect at the end of your current cycle ({formatDate(status.nextBillingDate)}). You keep
            Institution features until then. It&apos;s blocked if this institute has more than {STANDARD_SEAT_CAP.toLocaleString('en-IN')} active users.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void submitDowngrade()} disabled={busy !== null} className={funnelBillingCtaClass}>
              {busy === 'request' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Schedule downgrade'}
            </button>
            <button type="button" onClick={() => setMode('idle')} disabled={busy !== null}
              className="rounded-md border border-[#D9D2C6] px-3 py-1.5 text-[13px] font-medium text-[#5B5449] transition-colors hover:bg-[#FAF7F2]">
              Keep Institution
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          <p className="text-sm text-[#5B5449]">
            Institution pricing is set per institute. Tell us your expected size — ColabHub will send a price to authorize.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-[13px] text-[#5B5449]">Students (min)
              <input inputMode="numeric" className={pcInput} value={form.sMin} onChange={(e) => setForm({ ...form, sMin: e.target.value })} />
            </label>
            <label className="text-[13px] text-[#5B5449]">Students (max)
              <input inputMode="numeric" className={pcInput} value={form.sMax} onChange={(e) => setForm({ ...form, sMax: e.target.value })} />
            </label>
            <label className="text-[13px] text-[#5B5449]">Faculty (min)
              <input inputMode="numeric" className={pcInput} value={form.fMin} onChange={(e) => setForm({ ...form, fMin: e.target.value })} />
            </label>
            <label className="text-[13px] text-[#5B5449]">Faculty (max)
              <input inputMode="numeric" className={pcInput} value={form.fMax} onChange={(e) => setForm({ ...form, fMax: e.target.value })} />
            </label>
          </div>
          <label className="block text-[13px] text-[#5B5449]">Total seats needed (more than {STANDARD_SEAT_CAP.toLocaleString('en-IN')})
            <input inputMode="numeric" className={pcInput} value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} />
          </label>
          <label className="block text-[13px] text-[#5B5449]">Anything else? (optional)
            <textarea rows={2} className={pcInput} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={2000} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void submitUpgrade()} disabled={busy !== null} className={funnelBillingCtaClass}>
              {busy === 'request' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Request upgrade'}
            </button>
            <button type="button" onClick={() => setMode('idle')} disabled={busy !== null}
              className="rounded-md border border-[#D9D2C6] px-3 py-1.5 text-[13px] font-medium text-[#5B5449] transition-colors hover:bg-[#FAF7F2]">
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
