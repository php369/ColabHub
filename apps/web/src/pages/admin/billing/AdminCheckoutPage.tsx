import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditCard, Loader2, CheckCircle2, XCircle, Tag } from 'lucide-react';
import { api } from '../../../utils/api';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { razorpayCheckoutMethodOptions } from '../../../utils/razorpayCheckout';

/**
 * M4 — throwaway admin-triggered checkout verification entry point
 * (docs/plan/MONETIZATION_PLAN.md). The route is admin-only for now (POST /billing/checkout
 * requires the `admin` role) — M2 replaces this trigger with the real post-onboarding-form
 * handoff, but the checkout surface itself (this component's split layout, breakdown panel,
 * Razorpay Checkout.js wiring) is not throwaway; it's built to the same bar M2 will reuse.
 *
 * Deliberately restrained per FRONTEND_DESIGN_GUIDE.md's own instruction for transactional
 * surfaces (§1 "ink on paper", §4 "never artificial delays"): no entrance motion, no backdrop,
 * no bento grid — hairline-card language, `font-heading`, primary-only accent, and stop.
 */

interface CheckoutResult {
  paymentRecordId: string;
  razorpaySubscriptionId: string;
  razorpayKeyId?: string;
  cycleOneAmountPaise: number;
  cycleTwoAmountPaise: number;
  upiAutopaySupported?: boolean;
}

interface BillingStatus {
  accessState?: string;
  billingStatus?: string;
  legalName?: string;
  gstin?: string;
  billingAddress?: { line1: string; city: string; state: string; pin: string };
  payerAddress?: { line1: string; city: string; state: string; pin: string };
  billToUniversity?: boolean;
}

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Razorpay Checkout.js renders in its own overlay outside our stylesheet's reach — it needs a
// literal color it can parse, not a CSS custom property or oklch(). Matches --primary's rendered
// hue (index.css) as closely as a static hex can; this is the one deliberate fixed-hex exception
// FRONTEND_DESIGN_GUIDE.md §6 already carves out for real-world artifacts outside our token system.
const RAZORPAY_THEME_HEX = '#4338CA';
// Without this, Razorpay's modal falls back to a merchant-initial-letter avatar ("C").
const RAZORPAY_LOGO_URL = `${window.location.origin}/branding/ColabHub-Mark.png`;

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

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-error/30 bg-error/5 px-4 py-3 text-sm text-error">
      <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function BreakdownRow({ label, value, muted, strong }: { label: string; value: string; muted?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between py-2 text-sm">
      <span className={muted ? 'text-textSecondary' : 'text-text'}>{label}</span>
      <span className={strong ? 'font-semibold text-text' : muted ? 'text-textSecondary' : 'text-text'}>{value}</span>
    </div>
  );
}

export function AdminCheckoutPage() {
  const [searchParams] = useSearchParams();
  const [instituteId, setInstituteId] = useState(searchParams.get('instituteId') ?? '');
  const [promoCode, setPromoCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [paymentState, setPaymentState] = useState<'idle' | 'processing' | 'success' | 'dismissed'>('idle');

  useEffect(() => {
    void loadRazorpayCheckoutScript();
  }, []);

  const loadStatus = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const res = await api.get<BillingStatus>('/billing/status', { instituteId: id });
      if (res.success) setStatus(res.data ?? null);
    } catch {
      // Non-fatal — the checkout call below surfaces the authoritative error.
    }
  }, []);

  useEffect(() => {
    if (instituteId) void loadStatus(instituteId);
  }, [instituteId, loadStatus]);

  const handleCreateCheckout = useCallback(async () => {
    setError(null);
    setResult(null);
    setPaymentState('idle');
    setLoading(true);
    try {
      const res = await api.post<CheckoutResult>('/billing/checkout', {
        instituteId,
        promoCode: promoCode.trim() || undefined,
      }, undefined, 0);
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Checkout could not be created.');
      setResult(res.data);
    } catch (e: any) {
      setError(e.message ?? 'Something went wrong creating the checkout.');
    } finally {
      setLoading(false);
    }
  }, [instituteId, promoCode]);

  const handlePay = useCallback(async () => {
    if (!result) return;
    const ready = await loadRazorpayCheckoutScript();
    if (!ready || !(window as any).Razorpay) {
      setError('Could not load the Razorpay payment element — check your connection and try again.');
      return;
    }
    setPaymentState('processing');
    const method = razorpayCheckoutMethodOptions({
      upiAutopaySupported: result.upiAutopaySupported,
      cycleOnePaise: result.cycleOneAmountPaise,
      cycleTwoPaise: result.cycleTwoAmountPaise,
    });
    const rzp = new (window as any).Razorpay({
      key: result.razorpayKeyId,
      subscription_id: result.razorpaySubscriptionId,
      name: 'ColabHub',
      description: 'Subscription setup',
      image: RAZORPAY_LOGO_URL,
      theme: { color: RAZORPAY_THEME_HEX },
      ...(method ? { method } : {}),
      handler: () => setPaymentState('success'),
      modal: { ondismiss: () => setPaymentState('dismissed') },
    });
    rzp.on('payment.failed', () => setPaymentState('dismissed'));
    rzp.open();
  }, [result]);

  const addressee = status?.billToUniversity ? status?.billingAddress : status?.payerAddress;

  return (
    <div>
      <PageHeader
        title="Checkout (verification)"
        description="M4 admin-triggered entry point — replaced by the real onboarding handoff in M2."
        icon={<CreditCard className="h-6 w-6" />}
      />
      <div className="max-w-6xl mx-auto px-4 lg:px-6 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-6">
          {/* Left: breakdown + inputs */}
          <div className="border border-border bg-surface rounded-md p-6">
            <h2 className="font-heading text-lg font-semibold text-text mb-4">Order summary</h2>

            <div className="space-y-3 mb-5">
              <div>
                <label className="text-xs font-medium text-textSecondary" htmlFor="instituteId">Institute ID</label>
                <input
                  id="instituteId"
                  value={instituteId}
                  onChange={(e) => setInstituteId(e.target.value.trim())}
                  placeholder="Institute ObjectId"
                  className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-textSecondary" htmlFor="promoCode">Promo code (optional)</label>
                <div className="relative mt-1">
                  <Tag className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-textSecondary" />
                  <input
                    id="promoCode"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="SAVE10"
                    className="w-full rounded-md border border-border bg-background pl-8 pr-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>
            </div>

            {error && <div className="mb-4"><ErrorBanner message={error} /></div>}

            {!result && (
              <Button variant="primary" className="w-full" disabled={!instituteId || loading} onClick={handleCreateCheckout}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create checkout'}
              </Button>
            )}

            {result && (
              <div className="border-t border-border pt-4">
                <BreakdownRow label="This cycle (today)" value={formatPaise(result.cycleOneAmountPaise)} strong />
                {result.cycleOneAmountPaise !== result.cycleTwoAmountPaise && (
                  <BreakdownRow label="Every cycle after" value={formatPaise(result.cycleTwoAmountPaise)} muted />
                )}
                <p className="text-xs text-textSecondary mt-2">
                  Billed monthly from today's date (rolling 30/31-day period, not calendar-month
                  anchored). Subscription <code className="text-[11px]">{result.razorpaySubscriptionId}</code>.
                </p>

                {paymentState === 'success' ? (
                  <div className="mt-4 flex items-center gap-2 rounded-md border border-success/30 bg-success/5 px-4 py-3 text-sm text-success">
                    <CheckCircle2 className="h-4 w-4" />
                    Payment authorized — the webhook will confirm capture and unlock the institute.
                  </div>
                ) : (
                  <Button variant="primary" className="w-full mt-4" onClick={handlePay} disabled={paymentState === 'processing'}>
                    {paymentState === 'processing' ? <Loader2 className="h-4 w-4 animate-spin" /> : `Pay ${formatPaise(result.cycleOneAmountPaise)}`}
                  </Button>
                )}
                {paymentState === 'dismissed' && (
                  <p className="text-xs text-textSecondary mt-2">Payment window closed without completing — try again.</p>
                )}
              </div>
            )}
          </div>

          {/* Right: pre-filled, non-editable details sourced from the Institute document */}
          <div className="border border-border bg-surface rounded-md p-6">
            <h2 className="font-heading text-lg font-semibold text-text mb-4">Billing details</h2>
            {!status ? (
              <p className="text-sm text-textSecondary">Enter an institute id to load its billing details.</p>
            ) : (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-textSecondary mb-1">
                    {status.billToUniversity ? 'University details' : 'Billing address'}
                  </h3>
                  {status.billToUniversity && status.legalName && (
                    <p className="text-sm text-text font-medium">{status.legalName}</p>
                  )}
                  {status.billToUniversity && status.gstin && (
                    <p className="text-sm text-textSecondary">GSTIN: {status.gstin}</p>
                  )}
                  {addressee && (
                    <p className="text-sm text-textSecondary mt-1">
                      {addressee.line1}, {addressee.city}, {addressee.state} {addressee.pin}
                    </p>
                  )}
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-textSecondary mb-1">Status</h3>
                  <p className="text-sm text-textSecondary">
                    accessState: <span className="text-text">{status.accessState ?? 'unset (legacy/active)'}</span>
                    {' · '}billingStatus: <span className="text-text">{status.billingStatus ?? 'none'}</span>
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
