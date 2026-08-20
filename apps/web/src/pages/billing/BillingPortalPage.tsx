import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Loader2, Pencil, Building2, User as UserIcon,
  AlertTriangle, ArrowLeft, ChevronUp, ChevronDown, XCircle,
} from 'lucide-react';
import { apiClient } from '@/utils/api';
import { useApiQuery, useApiMutation } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { Wordmark } from '@/components/common/Wordmark';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPlanSeatLabel, PRICING_TIERS } from '@/utils/pricing';
import {
  PaymentMethodLogo,
  paymentMethodSubtitle,
  paymentMethodTitle,
  hasPaymentMethodSnapshot,
  type PaymentMethodSnapshot,
} from '@/components/billing/CardNetworkLogo';
import { HostedBillingLegalNav } from '@/components/billing/HostedBillingLegalNav';
import { razorpayCheckoutMethodOptions, razorpayPrefill, razorpaySubscriptionUpdateOptions } from '@/utils/razorpayCheckout';

/**
 * M3.1 — the billing portal. Standalone page, no AppLayout/Sidebar. Sibling of
 * InstituteOnboardingCheckout.tsx: cream/white split, 35/65, right pane scrolls
 * on desktop. Layout follows a hosted-billing pattern (section labels + whitespace,
 * no card chrome): current subscription, payment method, read-only billing info
 * with a pencil-to-edit collapse, invoice history.
 *
 * Razorpay's model is one mandate per subscription, replaced in place via
 * Checkout.js `subscription_card_change` — never a second card alongside.
 */

interface BillingAddress {
  line1: string;
  line2?: string;
  city: string;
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

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const RAZORPAY_THEME_HEX = '#B85C38';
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

function emptyAddress(): BillingAddress {
  return { line1: '', line2: '', city: '', state: '', pin: '', country: 'India' };
}

function formatAddress(addr?: BillingAddress): string {
  if (!addr?.line1) return '—';
  const line = [addr.line1, addr.line2].filter(Boolean).join(', ');
  const cityLine = [addr.city, addr.state].filter(Boolean).join(', ');
  return [line, cityLine, [addr.pin, addr.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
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
  const [editingBilling, setEditingBilling] = useState(false);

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
        theme: { color: RAZORPAY_THEME_HEX },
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
      theme: { color: RAZORPAY_THEME_HEX },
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

  const [billToUniversity, setBillToUniversity] = useState(false);
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [billingAddress, setBillingAddress] = useState<BillingAddress>(emptyAddress());
  const [payerAddress, setPayerAddress] = useState<BillingAddress>(emptyAddress());
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const hydrateBillingForm = useCallback((s: BillingStatus) => {
    setBillToUniversity(!!s.billToUniversity);
    setLegalName(s.legalName ?? '');
    setGstin(s.gstin ?? '');
    setBillingAddress(s.billingAddress ?? emptyAddress());
    setPayerAddress(s.payerAddress ?? emptyAddress());
    setFormErrors({});
  }, []);

  useEffect(() => {
    const s = statusQuery.data;
    if (!s || editingBilling) return;
    hydrateBillingForm(s);
  }, [statusQuery.data, editingBilling, hydrateBillingForm]);

  const saveDetailsMutation = useApiMutation<unknown, Record<string, unknown>>(
    (body) => apiClient.patch('/billing/details', body),
    { invalidates: [queryKeys.billing.status()] }
  );

  const handleSaveDetails = async () => {
    const errors: Record<string, string> = {};
    if (billToUniversity) {
      if (!legalName.trim()) errors.legalName = 'Required';
      if (!GSTIN_REGEX.test(gstin.trim())) errors.gstin = 'Enter a valid 15-character GSTIN';
      if (!billingAddress.line1.trim()) errors.line1 = 'Required';
      if (!billingAddress.city.trim()) errors.city = 'Required';
      if (!billingAddress.state.trim()) errors.state = 'Required';
      if (!billingAddress.pin.trim()) errors.pin = 'Required';
      if (!billingAddress.country?.trim()) errors.country = 'Required';
    } else {
      if (!payerAddress.line1.trim()) errors.pLine1 = 'Required';
      if (!payerAddress.city.trim()) errors.pCity = 'Required';
      if (!payerAddress.state.trim()) errors.pState = 'Required';
      if (!payerAddress.pin.trim()) errors.pPin = 'Required';
      if (!payerAddress.country?.trim()) errors.pCountry = 'Required';
    }
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;
    try {
      await saveDetailsMutation.mutateAsync({
        billToUniversity,
        ...(billToUniversity
          ? { legalName: legalName.trim(), gstin: gstin.trim().toUpperCase(), billingAddress }
          : { payerAddress }),
      });
      toast.success('Billing details saved.');
      setEditingBilling(false);
    } catch {
      // toasted by useApiMutation already
    }
  };

  const handleCancelEdit = () => {
    if (statusQuery.data) hydrateBillingForm(statusQuery.data);
    setEditingBilling(false);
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
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#B85C38] px-4 text-sm font-semibold text-[#FFF8F2] transition-colors hover:bg-[#A04E2E] disabled:opacity-60"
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
                          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#B85C38] px-5 text-sm font-semibold text-[#FFF8F2] transition-colors hover:bg-[#A04E2E] disabled:opacity-60"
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
                      className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#B85C38] px-5 text-sm font-semibold text-[#FFF8F2] transition-colors hover:bg-[#A04E2E] disabled:opacity-60"
                    >
                      {settingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Set up payment'}
                    </button>
                    )}
                  </>
                )}
              </section>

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

                {!editingBilling ? (
                  <>
                    <dl className="mt-5 space-y-3 text-sm">
                      <InfoRow label="Name" value={displayName} />
                      <InfoRow label="Billed to" value={status.billToUniversity ? 'University' : 'Individual'} />
                      {status.billToUniversity && status.legalName && (
                        <InfoRow label="Legal name" value={status.legalName} />
                      )}
                      {status.billToUniversity && status.gstin && (
                        <InfoRow label="GSTIN" value={status.gstin} />
                      )}
                      <InfoRow label="Address" value={formatAddress(addressee)} />
                    </dl>
                    {!isLocked && (
                    <button
                      type="button"
                      onClick={() => setEditingBilling(true)}
                      className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B5449] underline-offset-2 hover:text-[#2E2A26] hover:underline"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Update information
                    </button>
                    )}
                  </>
                ) : (
                  <div className="mt-5">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setBillToUniversity(true)}
                        className={`flex flex-1 items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${billToUniversity ? 'border-[#B85C38] bg-[#B85C38]/5 text-[#B85C38]' : 'border-[#E7E0D4] text-[#5B5449] hover:bg-[#F3EDE2]'}`}
                      >
                        <Building2 className="h-4 w-4" /> Bill to university
                      </button>
                      <button
                        type="button"
                        onClick={() => setBillToUniversity(false)}
                        className={`flex flex-1 items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${!billToUniversity ? 'border-[#B85C38] bg-[#B85C38]/5 text-[#B85C38]' : 'border-[#E7E0D4] text-[#5B5449] hover:bg-[#F3EDE2]'}`}
                      >
                        <UserIcon className="h-4 w-4" /> Bill to me
                      </button>
                    </div>

                    {billToUniversity ? (
                      <div className="mt-4 space-y-3">
                        <Field label="University legal name" value={legalName} onChange={setLegalName} error={formErrors.legalName} />
                        <Field label="GSTIN" value={gstin} onChange={(v) => setGstin(v.toUpperCase())} error={formErrors.gstin} />
                        <AddressFields address={billingAddress} onChange={setBillingAddress} errors={formErrors} prefix="" />
                      </div>
                    ) : (
                      <div className="mt-4">
                        <AddressFields address={payerAddress} onChange={setPayerAddress} errors={formErrors} prefix="p" />
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveDetails()}
                        disabled={saveDetailsMutation.isPending}
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#2E2A26] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1E1B18] disabled:opacity-60"
                      >
                        {saveDetailsMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        disabled={saveDetailsMutation.isPending}
                        className="h-10 rounded-md px-4 text-sm font-medium text-[#5B5449] transition-colors hover:bg-[#F3EDE2] disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </section>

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

function Field({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <div>
      <label className="text-xs font-medium text-[#7A736A]">{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#2E2A26] focus:outline-none focus:ring-2 focus:ring-[#B85C38]/30 ${error ? 'border-[#BE4D3A]' : 'border-[#E7E0D4]'}`}
      />
      {error && <p className="mt-1 text-[11px] text-[#BE4D3A]">{error}</p>}
    </div>
  );
}

function AddressFields({
  address, onChange, errors, prefix,
}: {
  address: BillingAddress;
  onChange: (a: BillingAddress) => void;
  errors: Record<string, string>;
  prefix: string;
}) {
  return (
    <div className="space-y-3">
      <Field label="Address line 1" value={address.line1} onChange={(v) => onChange({ ...address, line1: v })} error={errors[`${prefix}Line1`] ?? errors.line1} />
      <Field label="Address line 2 (optional)" value={address.line2 ?? ''} onChange={(v) => onChange({ ...address, line2: v })} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="City" value={address.city} onChange={(v) => onChange({ ...address, city: v })} error={errors[`${prefix}City`] ?? errors.city} />
        <Field label="State" value={address.state} onChange={(v) => onChange({ ...address, state: v })} error={errors[`${prefix}State`] ?? errors.state} />
      </div>
      <div className="grid grid-cols-2 gap-3 max-w-[340px]">
        <Field label="PIN code" value={address.pin} onChange={(v) => onChange({ ...address, pin: v })} error={errors[`${prefix}Pin`] ?? errors.pin} />
        <Field label="Country" value={address.country ?? ''} onChange={(v) => onChange({ ...address, country: v })} error={errors[`${prefix}Country`] ?? errors.country} />
      </div>
    </div>
  );
}
