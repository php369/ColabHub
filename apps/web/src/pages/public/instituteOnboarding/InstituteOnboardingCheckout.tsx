import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, ShieldCheck, Tag, XCircle } from 'lucide-react';
import { api } from '../../../utils/api';

/**
 * M2: the real payment handoff into M4's checkout core — shared by both tiers. Standard tier
 * lands here immediately after /submit; Institution tier lands here once the platform owner has
 * set a price (adminSetPriceRupees). Both POST to the same token-scoped
 * /institutes/onboarding/:token/checkout, which resolves the institute purely from the
 * unguessable token (no institute-admin account exists yet — that's created on payment success).
 *
 * Deliberately restrained per FRONTEND_DESIGN_GUIDE.md's transactional-surface guidance (same bar
 * AdminCheckoutPage.tsx already follows) — hairline cards, font-heading, primary-only accent.
 */

interface CheckoutResult {
  paymentRecordId: string;
  razorpaySubscriptionId: string;
  razorpayKeyId?: string;
  cycleOneAmountPaise: number;
  cycleTwoAmountPaise: number;
}

interface BillingSummary {
  billToUniversity?: boolean;
  legalName?: string;
  gstin?: string;
  billingAddress?: { line1: string; city: string; state: string; pin: string };
  payerAddress?: { line1: string; city: string; state: string; pin: string };
}

interface InstituteOnboardingCheckoutProps {
  token: string;
  name?: string;
  amountRupees: number;
  billing: BillingSummary;
  /** Called once payment has captured and the caller should refetch the parent state. */
  onPaid: () => void;
}

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Same fixed hex as AdminCheckoutPage — Razorpay's overlay can't read our CSS custom properties.
const RAZORPAY_THEME_HEX = '#B85C38';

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

export function InstituteOnboardingCheckout({ token, name, amountRupees, billing, onPaid }: InstituteOnboardingCheckoutProps) {
  const [promoCode, setPromoCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [paymentState, setPaymentState] = useState<'idle' | 'processing' | 'captured' | 'dismissed'>('idle');

  useEffect(() => {
    void loadRazorpayCheckoutScript();
  }, []);

  // M2: the webhook unlocks frozen-pending-dns asynchronously (Razorpay -> our server), so a
  // client-side "payment authorized" moment doesn't mean the parent's own state has caught up
  // yet. Poll onPaid (the parent's refetch) until the parent stops rendering this component at
  // all — it swaps to the DNS-challenge screen the instant accessState appears, which is what
  // actually ends this interval (unmount), not a fixed try count.
  useEffect(() => {
    if (paymentState !== 'captured') return;
    const interval = setInterval(onPaid, 2500);
    return () => clearInterval(interval);
  }, [paymentState, onPaid]);

  const handleCreateCheckout = useCallback(async () => {
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const res = await api.post<CheckoutResult>(`/institutes/onboarding/${token}/checkout`, {
        promoCode: promoCode.trim() || undefined,
      });
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Checkout could not be created.');
      setResult(res.data);
    } catch (e: any) {
      setError(e.message ?? 'Something went wrong creating the checkout.');
    } finally {
      setLoading(false);
    }
  }, [token, promoCode]);

  const handlePay = useCallback(async () => {
    if (!result) return;
    const ready = await loadRazorpayCheckoutScript();
    if (!ready || !(window as any).Razorpay) {
      setError('Could not load the payment element — check your connection and try again.');
      return;
    }
    setPaymentState('processing');
    const rzp = new (window as any).Razorpay({
      key: result.razorpayKeyId,
      subscription_id: result.razorpaySubscriptionId,
      name: 'ColabHub',
      description: name ? `${name} — subscription setup` : 'Subscription setup',
      theme: { color: RAZORPAY_THEME_HEX },
      handler: () => {
        setPaymentState('captured');
        toast.success('Payment received — confirming with your bank now.');
        onPaid();
      },
      modal: { ondismiss: () => setPaymentState('dismissed') },
    });
    rzp.on('payment.failed', () => setPaymentState('dismissed'));
    rzp.open();
  }, [result, name, onPaid]);

  const addressee = billing.billToUniversity ? billing.billingAddress : billing.payerAddress;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="w-full max-w-lg rounded-2xl border border-[#E7E0D4] bg-[#FFFDF9] p-8 shadow-sm"
      >
        <div className="mb-5 flex items-center justify-center gap-2.5">
          <img src="/branding/ColabHub-Logo.svg" alt="ColabHub" className="h-7 w-7 object-contain" />
          <span className="font-brand text-xl font-bold leading-none tracking-tight text-[#2E2A26]">ColabHub</span>
        </div>

        <div className="text-center mb-6">
          <h2 className="font-heading text-lg font-bold text-[#2E2A26]">One step left — set up billing</h2>
          <p className="mt-1 text-sm text-[#7A736A]">
            {name ? `${name}'s` : 'Your'} plan is {formatPaise(amountRupees * 100)}/month. Complete payment to unlock your portal.
          </p>
        </div>

        {addressee && (
          <div className="mb-5 rounded-xl border border-[#E7E0D4] bg-[#F9F6EF] p-4 text-[12.5px]">
            <p className="mb-1 font-semibold text-[#2E2A26]">{billing.billToUniversity ? 'Billed to university' : 'Billed to you'}</p>
            {billing.billToUniversity && billing.legalName && <p className="text-[#7A736A]">{billing.legalName}</p>}
            {billing.billToUniversity && billing.gstin && <p className="text-[#7A736A]">GSTIN: {billing.gstin}</p>}
            <p className="text-[#7A736A]">{addressee.line1}, {addressee.city}, {addressee.state} {addressee.pin}</p>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-md border border-[#BE4D3A]/30 bg-[#BE4D3A]/5 px-4 py-3 text-sm text-[#BE4D3A]">
            <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" /><span>{error}</span>
          </div>
        )}

        {paymentState === 'captured' ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Payment authorized — confirming and unlocking your portal now.
          </div>
        ) : !result ? (
          <>
            <div className="relative mb-4">
              <Tag className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A8A094]" />
              <input
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="Promo code (optional)"
                className="w-full rounded-lg border border-[#E7E0D4] bg-white py-2.5 pl-8 pr-3 text-sm text-[#2E2A26] focus:outline-none focus:ring-2 focus:ring-[#B85C38]/30"
              />
            </div>
            <button
              type="button"
              onClick={handleCreateCheckout}
              disabled={loading}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue to payment'}
            </button>
          </>
        ) : (
          <>
            <div className="mb-4 rounded-xl border border-[#E7E0D4] bg-[#F9F6EF] p-4 text-[13px]">
              <div className="flex items-center justify-between py-1">
                <span className="text-[#7A736A]">This cycle (today)</span>
                <span className="font-semibold text-[#2E2A26]">{formatPaise(result.cycleOneAmountPaise)}</span>
              </div>
              {result.cycleOneAmountPaise !== result.cycleTwoAmountPaise && (
                <div className="flex items-center justify-between py-1">
                  <span className="text-[#7A736A]">Every cycle after</span>
                  <span className="text-[#7A736A]">{formatPaise(result.cycleTwoAmountPaise)}</span>
                </div>
              )}
              <p className="mt-2 flex items-center gap-1 text-[11px] text-[#A8A094]"><ShieldCheck className="h-3 w-3" /> Billed monthly, rolling from today's date.</p>
            </div>
            <button
              type="button"
              onClick={handlePay}
              disabled={paymentState === 'processing'}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] disabled:opacity-60"
            >
              {paymentState === 'processing' ? <Loader2 className="h-4 w-4 animate-spin" /> : `Pay ${formatPaise(result.cycleOneAmountPaise)}`}
            </button>
            {paymentState === 'dismissed' && (
              <p className="mt-2 text-center text-xs text-[#7A736A]">Payment window closed without completing — try again.</p>
            )}
          </>
        )}
      </motion.div>
    </div>
  );
}
