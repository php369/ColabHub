import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Check, Loader2, ShieldCheck, XCircle, CreditCard, Pencil, Building2, User as UserIcon,
  AlertTriangle, Download, ArrowLeft,
} from 'lucide-react';
import { apiClient } from '@/utils/api';
import { useApiQuery, useApiMutation } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { Wordmark } from '@/components/common/Wordmark';
import { Skeleton } from '@/components/ui/skeleton';
import { PRICING_TIERS } from '@/utils/pricing';

/**
 * M3.1 — the billing portal (superseding M3's in-app InstituteBillingPage.tsx, which is deleted).
 * Standalone page, no AppLayout/Sidebar — opened in a new tab from the sidebar's profile popover
 * (Sidebar.tsx). Visually a direct sibling of InstituteOnboardingCheckout.tsx (M2): same cream/white
 * split, same palette, same Wordmark/footer — just 35/65 instead of 50/50, and no fixed-template
 * Razorpay modal driving the whole page (this one is mostly our own UI; Razorpay's modal is only
 * ever invoked for the two things it actually owns: minting a new subscription, and changing a card).
 *
 * Deliberately does NOT build a Stripe-style "payment methods list + add new" — verified against
 * Razorpay's actual model (see MONETIZATION_STATUS.md's M3.1 addendum): one subscription has
 * exactly one mandate, replaced in place via Checkout.js's `subscription_card_change`, never added
 * alongside a second one. That flow works on a healthy `active` subscription (not just a
 * failed/pending one) but issues no immediate charge there, so the freshly-changed card's own
 * digits aren't knowable until the *next* successful cycle charge re-snapshots
 * `institute.cardOnFile` (webhookService.ts) — the UI says so honestly instead of guessing.
 */

interface BillingAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pin: string;
}

interface CardOnFile {
  last4: string;
  network: string;
  type: string;
}

interface BillingStatus {
  plan?: 'standard' | 'institution';
  seatLimit?: number;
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
  recurringCycleAmounts?: { subtotal: number; cgst: number; sgst: number; igst: number; total: number };
}

interface InvoiceRow {
  _id: string;
  timestamp: string;
  total: number;
  status: string;
  ourInvoiceNumber?: string;
  ourInvoiceUrl?: string;
  razorpayInvoiceUrl?: string | null;
}

interface CheckoutResult {
  razorpaySubscriptionId: string;
  razorpayKeyId?: string;
  cycleOneAmountPaise: number;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const RAZORPAY_THEME_HEX = '#B85C38';
const RAZORPAY_LOGO_URL = `${window.location.origin}/branding/ColabHub-Mark.png`;

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function emptyAddress(): BillingAddress {
  return { line1: '', line2: '', city: '', state: '', pin: '' };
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

function statusPill(status: string) {
  const styles: Record<string, string> = {
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    failed: 'bg-[#BE4D3A]/5 text-[#BE4D3A] border-[#BE4D3A]/30',
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    refunded: 'bg-[#F3EDE2] text-[#7A736A] border-[#E7E0D4]',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${styles[status] ?? 'bg-[#F3EDE2] text-[#7A736A] border-[#E7E0D4]'}`}>
      {status}
    </span>
  );
}

export function BillingPortalPage() {
  const navigate = useNavigate();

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

  // Return button: this page is meant to be opened via window.open()/target=_blank from the
  // sidebar popover, in which case window.close() actually closes the tab — but a tab a browser
  // refused to let script close (e.g. the user navigated here directly, not via that link) just
  // silently no-ops, so fall back to an in-tab dashboard navigation rather than leaving the click
  // dead.
  const handleReturn = useCallback(() => {
    window.close();
    setTimeout(() => navigate('/dashboard'), 250);
  }, [navigate]);

  // ── Set up payment (only when no subscription exists yet — comped/waived Institution-tier,
  // or a Standard-tier checkout that was never completed) ───────────────────────────────────
  const [settingUp, setSettingUp] = useState(false);
  const handleSetUpPayment = useCallback(async () => {
    setSettingUp(true);
    try {
      const res = await apiClient.post<CheckoutResult>('/billing/checkout', {}, undefined, 0);
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Checkout could not be created.');
      const ready = await loadRazorpayCheckoutScript();
      if (!ready || !(window as any).Razorpay) throw new Error('Could not load the payment element — check your connection and try again.');
      const rzp = new (window as any).Razorpay({
        key: res.data.razorpayKeyId,
        subscription_id: res.data.razorpaySubscriptionId,
        name: 'ColabHub',
        description: 'Subscription setup',
        image: RAZORPAY_LOGO_URL,
        theme: { color: RAZORPAY_THEME_HEX },
        handler: () => {
          toast.success('Payment received — confirming with your bank now.');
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

  // ── Card change — Checkout.js's subscription_card_change modal. Works on a healthy `active`
  // subscription (verified — not gated to failed/pending, despite most docs framing it around
  // payment-retry recovery). No immediate charge on an active subscription, so we don't attempt
  // to reflect the new card's digits here — institute.cardOnFile only refreshes on the next real
  // cycle charge (webhookService.ts). ─────────────────────────────────────────────────────────
  const [changingCard, setChangingCard] = useState(false);
  const handleChangeCard = useCallback(async () => {
    const status = statusQuery.data;
    if (!status?.razorpaySubscriptionId || !status.razorpayKeyId) return;
    setChangingCard(true);
    const ready = await loadRazorpayCheckoutScript();
    if (!ready || !(window as any).Razorpay) {
      toast.error('Could not load the payment element — check your connection and try again.');
      setChangingCard(false);
      return;
    }
    const rzp = new (window as any).Razorpay({
      key: status.razorpayKeyId,
      subscription_id: status.razorpaySubscriptionId,
      subscription_card_change: true,
      name: 'ColabHub',
      description: 'Update payment card',
      image: RAZORPAY_LOGO_URL,
      theme: { color: RAZORPAY_THEME_HEX },
      handler: () => {
        setChangingCard(false);
        toast.success("Card updated — this takes effect from your next billing cycle.");
      },
      modal: { ondismiss: () => setChangingCard(false) },
    });
    rzp.on('payment.failed', () => setChangingCard(false));
    rzp.open();
  }, [statusQuery.data]);

  // ── Cancel subscription — cycle-end only (locked decision: full access continues through the
  // paid cycle). Inline confirm rather than a modal component, to stay in this page's own
  // hand-styled visual language instead of importing the app's dark-themed ConfirmDialog. ──────
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const cancelMutation = useApiMutation<{ cancelAtCycleEnd: boolean; effectiveAt?: string }, void>(
    () => apiClient.post('/billing/cancel', {}),
    { invalidates: [queryKeys.billing.status()] }
  );
  const handleConfirmCancel = async () => {
    try {
      await cancelMutation.mutateAsync();
      toast.success('Cancellation scheduled — you keep full access through the end of your current billing cycle.');
      setConfirmingCancel(false);
    } catch {
      // useApiMutation's own onError already toasts the specific server message.
    }
  };

  // ── Editable billing/tax details ──────────────────────────────────────────
  const [billToUniversity, setBillToUniversity] = useState(false);
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [billingAddress, setBillingAddress] = useState<BillingAddress>(emptyAddress());
  const [payerAddress, setPayerAddress] = useState<BillingAddress>(emptyAddress());
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const s = statusQuery.data;
    if (!s) return;
    setBillToUniversity(!!s.billToUniversity);
    setLegalName(s.legalName ?? '');
    setGstin(s.gstin ?? '');
    setBillingAddress(s.billingAddress ?? emptyAddress());
    setPayerAddress(s.payerAddress ?? emptyAddress());
  }, [statusQuery.data]);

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
    } else {
      if (!payerAddress.line1.trim()) errors.pLine1 = 'Required';
      if (!payerAddress.city.trim()) errors.pCity = 'Required';
      if (!payerAddress.state.trim()) errors.pState = 'Required';
      if (!payerAddress.pin.trim()) errors.pPin = 'Required';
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
    } catch {
      // toasted by useApiMutation already
    }
  };

  const status = statusQuery.data;
  const invoices = invoicesQuery.data ?? [];
  const tierName = PRICING_TIERS.find((t) => t.id === status?.plan)?.name ?? status?.plan ?? 'No plan';
  const hasSubscription = !!status?.razorpaySubscriptionId;
  const isCancelling = !!status?.cancelAtCycleEnd && status?.accessState !== 'cancelled';
  const isCancelled = status?.accessState === 'cancelled';

  return (
    <div className="flex min-h-screen flex-col bg-[#f7efe3] lg:flex-row">
      {/* Left — branding, one-liner, return, footer. 35% on lg+. */}
      <div className="flex flex-col justify-between px-6 py-10 sm:px-10 lg:w-[35%] lg:px-14 lg:py-14">
        <div className="mx-auto w-full max-w-sm lg:mx-0">
          <Wordmark />
          <p className="mt-6 text-[15px] leading-relaxed text-[#5B5449]">
            ColabHub partners with Razorpay for simplified billing.
          </p>
          <button
            type="button"
            onClick={handleReturn}
            className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#B85C38] underline-offset-2 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to dashboard
          </button>
        </div>

        <p className="mx-auto mt-10 flex w-full max-w-sm flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#A8A094] lg:mx-0">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Razorpay</span>
          <span>·</span>
          <a href="/terms" target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">Terms</a>
          <span>·</span>
          <a href="/privacy" target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">Privacy</a>
        </p>
      </div>

      {/* Right — subscription, payment method, billing details, invoice history. 65% on lg+. */}
      <div className="relative z-10 flex-1 bg-white px-6 py-10 shadow-[0_-8px_24px_-12px_rgba(46,42,38,0.06)] sm:px-10 lg:px-14 lg:py-14 lg:shadow-[-12px_0_28px_-16px_rgba(46,42,38,0.08)]">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="mx-auto w-full max-w-2xl"
        >
          {statusQuery.isLoading ? (
            <div className="space-y-3" aria-hidden>
              <Skeleton className="h-24 w-full rounded-xl bg-[#F3EDE2]/70" />
              <Skeleton className="h-20 w-full rounded-xl bg-[#F3EDE2]/60" />
              <Skeleton className="h-40 w-full rounded-xl bg-[#F3EDE2]/50" />
            </div>
          ) : statusQuery.isError || !status ? (
            <div className="flex items-start gap-2.5 rounded-md border border-[#BE4D3A]/30 bg-[#BE4D3A]/5 px-4 py-3 text-sm text-[#BE4D3A]">
              <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>Couldn't load your billing details. Refresh the page to try again.</span>
            </div>
          ) : (
            <>
              <h1 className="font-heading text-2xl font-bold text-[#2E2A26]">Billing</h1>

              {isCancelling && (
                <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>Your subscription is set to end on {formatDate(status.nextBillingDate)}. You'll keep full access until then.</span>
                </div>
              )}
              {isCancelled && (
                <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#E7E0D4] bg-[#F3EDE2] px-4 py-3 text-sm text-[#5B5449]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>Your subscription has ended. Contact your ColabHub account owner to resubscribe.</span>
                </div>
              )}

              {/* Current subscription */}
              <section className="mt-7 rounded-xl border border-[#E7E0D4] p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#2E2A26]">Current subscription</h2>
                </div>
                {hasSubscription ? (
                  <>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="font-heading text-xl font-bold text-[#2E2A26]">ColabHub {tierName}</span>
                    </div>
                    <div className="mt-3 space-y-1.5 text-sm">
                      {status.recurringCycleAmounts && (
                        <div className="flex items-center justify-between">
                          <span className="text-[#7A736A]">Next charge</span>
                          <span className="font-medium text-[#2E2A26]">{formatPaise(status.recurringCycleAmounts.total)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-[#7A736A]">{isCancelling ? 'Access ends' : 'Next billing date'}</span>
                        <span className="font-medium text-[#2E2A26]">{formatDate(status.nextBillingDate)}</span>
                      </div>
                      {typeof status.seatLimit === 'number' && (
                        <div className="flex items-center justify-between">
                          <span className="text-[#7A736A]">Seat cap</span>
                          <span className="font-medium text-[#2E2A26]">{status.seatLimit.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                    </div>

                    {!isCancelling && !isCancelled && (
                      confirmingCancel ? (
                        <div className="mt-4 rounded-lg border border-[#BE4D3A]/30 bg-[#BE4D3A]/5 p-3.5">
                          <p className="text-sm text-[#2E2A26]">
                            Cancel your subscription? You'll keep full access through {formatDate(status.nextBillingDate)}, then it ends.
                          </p>
                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              onClick={handleConfirmCancel}
                              disabled={cancelMutation.isPending}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#BE4D3A] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#A5402F] disabled:opacity-60"
                            >
                              {cancelMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Yes, cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmingCancel(false)}
                              className="rounded-md border border-[#E7E0D4] px-3 py-1.5 text-xs font-semibold text-[#5B5449] transition-colors hover:bg-[#F3EDE2]"
                            >
                              Keep subscription
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmingCancel(true)}
                          className="mt-4 text-[13px] font-medium text-[#BE4D3A] underline-offset-2 hover:underline"
                        >
                          Cancel subscription
                        </button>
                      )
                    )}
                  </>
                ) : (
                  <>
                    <p className="mt-2 text-sm text-[#7A736A]">No active subscription — set up payment to activate ColabHub {tierName}.</p>
                    <button
                      type="button"
                      onClick={() => void handleSetUpPayment()}
                      disabled={settingUp}
                      className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#B85C38] text-sm font-bold text-[#FFF8F2] transition-colors hover:bg-[#A04E2E] disabled:opacity-60 sm:w-auto sm:px-6"
                    >
                      {settingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Set up payment'}
                    </button>
                  </>
                )}
              </section>

              {/* Payment method (the one mandate a subscription can have — replace only, no add) */}
              {hasSubscription && (
                <section className="mt-5 rounded-xl border border-[#E7E0D4] p-5">
                  <h2 className="text-base font-semibold text-[#2E2A26]">Payment method</h2>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-14 items-center justify-center rounded-md border border-[#E7E0D4] bg-[#FAF7F2]">
                        <CreditCard className="h-5 w-5 text-[#B85C38]" />
                      </div>
                      {status.cardOnFile ? (
                        <div>
                          <p className="text-sm font-medium text-[#2E2A26] capitalize">{status.cardOnFile.network} {status.cardOnFile.type}</p>
                          <p className="text-xs text-[#7A736A]">•••• {status.cardOnFile.last4}</p>
                        </div>
                      ) : (
                        <p className="text-sm text-[#7A736A]">On file with Razorpay</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleChangeCard()}
                      disabled={changingCard}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#E7E0D4] px-3 py-1.5 text-xs font-medium text-[#2E2A26] transition-colors hover:bg-[#F3EDE2] disabled:opacity-60"
                    >
                      {changingCard ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pencil className="h-3.5 w-3.5" />}
                      Update card
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-[#A8A094]">
                    A subscription can only ever have one card on file — updating replaces it, takes effect from your next billing cycle.
                  </p>
                </section>
              )}

              {/* Billing information */}
              <section className="mt-5 rounded-xl border border-[#E7E0D4] p-5">
                <h2 className="text-base font-semibold text-[#2E2A26]">Billing information</h2>
                <p className="mt-0.5 text-xs text-[#A8A094]">Affects future invoices only — already-issued invoices don't change.</p>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBillToUniversity(true)}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${billToUniversity ? 'border-[#B85C38] bg-[#B85C38]/5 text-[#B85C38]' : 'border-[#E7E0D4] text-[#5B5449] hover:bg-[#F3EDE2]'}`}
                  >
                    <Building2 className="h-4 w-4" /> Bill to university
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillToUniversity(false)}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${!billToUniversity ? 'border-[#B85C38] bg-[#B85C38]/5 text-[#B85C38]' : 'border-[#E7E0D4] text-[#5B5449] hover:bg-[#F3EDE2]'}`}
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

                <button
                  type="button"
                  onClick={() => void handleSaveDetails()}
                  disabled={saveDetailsMutation.isPending}
                  className="mt-4 flex h-10 items-center justify-center gap-2 rounded-lg bg-[#2E2A26] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1E1B18] disabled:opacity-60"
                >
                  {saveDetailsMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save billing details'}
                </button>
              </section>

              {/* Invoice history */}
              <section className="mt-5 rounded-xl border border-[#E7E0D4] p-5">
                <h2 className="text-base font-semibold text-[#2E2A26]">Invoice history</h2>
                {invoicesQuery.isLoading ? (
                  <Skeleton className="mt-3 h-20 w-full rounded-lg bg-[#F3EDE2]/60" />
                ) : invoices.length === 0 ? (
                  <p className="mt-3 text-sm text-[#7A736A]">No invoices yet.</p>
                ) : (
                  <div className="mt-3 -mx-1 overflow-x-auto">
                    <table className="w-full min-w-[560px] text-sm">
                      <thead>
                        <tr className="border-b border-[#E7E0D4] text-left text-[#A8A094]">
                          <th className="py-2 px-1 font-medium">Date</th>
                          <th className="py-2 px-1 font-medium">Plan</th>
                          <th className="py-2 px-1 font-medium">Amount</th>
                          <th className="py-2 px-1 font-medium">Status</th>
                          <th className="py-2 px-1 font-medium">Invoice</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoices.map((inv) => (
                          <tr key={inv._id} className="border-b border-[#F3EDE2] last:border-0">
                            <td className="py-2.5 px-1 text-[#2E2A26]">{formatDate(inv.timestamp)}</td>
                            <td className="py-2.5 px-1 text-[#5B5449]">{tierName}</td>
                            <td className="py-2.5 px-1 font-medium text-[#2E2A26]">{formatPaise(inv.total)}</td>
                            <td className="py-2.5 px-1">{statusPill(inv.status)}</td>
                            <td className="py-2.5 px-1">
                              <div className="flex items-center gap-3">
                                {inv.ourInvoiceUrl ? (
                                  <a href={inv.ourInvoiceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#B85C38] hover:underline">
                                    <Download className="h-3.5 w-3.5" /> Ours
                                  </a>
                                ) : (
                                  <span className="text-[#A8A094]">—</span>
                                )}
                                {inv.razorpayInvoiceUrl && (
                                  <a href={inv.razorpayInvoiceUrl} target="_blank" rel="noreferrer" className="text-[#7A736A] hover:underline">
                                    Razorpay
                                  </a>
                                )}
                              </div>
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
      <div className="max-w-[160px]">
        <Field label="PIN code" value={address.pin} onChange={(v) => onChange({ ...address, pin: v })} error={errors[`${prefix}Pin`] ?? errors.pin} />
      </div>
    </div>
  );
}
