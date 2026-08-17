import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { Check, Loader2, Mail, ShieldCheck, Tag, XCircle } from 'lucide-react';
import { api } from '../../../utils/api';
import { Wordmark } from '../../../components/common/Wordmark';
import { PRICING_INCLUDED, PRICING_TIERS } from '../../../utils/pricing';

/**
 * M2: the real payment handoff into M4's checkout core — shared by both tiers. Standard tier
 * lands here immediately after /submit; Institution tier lands here once the platform owner has
 * set a price (adminSetPriceRupees). Both POST to the same token-scoped
 * /institutes/onboarding/:token/checkout, which resolves the institute purely from the
 * unguessable token (no institute-admin account exists yet — that's created on payment success).
 *
 * Layout: a split summary/payment page (left = plan + price breakdown, right = contact + payment)
 * rebuilt to the owner's reference (a Stripe-style hosted checkout). Razorpay's own Checkout.js
 * modal is a fixed template — see the code comment on RAZORPAY_THEME_HEX below — so this page owns
 * everything Razorpay's modal can't be restyled into: the subtotal/discount/tax/total breakdown,
 * the promo code field, and the contact/billing summary. The modal itself only ever collects the
 * card/UPI details, themed with our color and logo.
 */

interface CheckoutResult {
  paymentRecordId: string;
  razorpaySubscriptionId: string;
  razorpayKeyId?: string;
  cycleOneAmountPaise: number;
  cycleTwoAmountPaise: number;
  subtotalPaise: number;
  discountAmountPaise: number;
  taxPaise: number;
  promoCode?: string;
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
  tier?: 'standard' | 'institution';
  contactEmail?: string;
  amountRupees: number;
  billing: BillingSummary;
  /** Called once payment has captured and the caller should refetch the parent state. */
  onPaid: () => void;
}

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Razorpay's Checkout.js renders a fixed, largely non-restyleable overlay template — this is the
// entire customization surface it exposes (accent color + logo + name/description), which is why
// the subtotal/discount/tax breakdown and contact/billing summary live on this page instead.
const RAZORPAY_THEME_HEX = '#B85C38';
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

export function InstituteOnboardingCheckout({ token, name, tier, contactEmail, amountRupees, billing, onPaid }: InstituteOnboardingCheckoutProps) {
  const [promoCode, setPromoCode] = useState('');
  const [promoOpen, setPromoOpen] = useState(false);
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
      image: RAZORPAY_LOGO_URL,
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

  const handlePrimaryAction = useCallback(() => {
    if (result) {
      void handlePay();
    } else {
      void handleCreateCheckout();
    }
  }, [result, handlePay, handleCreateCheckout]);

  const addressee = billing.billToUniversity ? billing.billingAddress : billing.payerAddress;
  const tierInfo = PRICING_TIERS.find((t) => t.id === tier);
  const featureList = PRICING_INCLUDED.slice(0, 5);

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFDF9] lg:flex-row">
      {/* Left — plan summary, price breakdown, promo code. Everything Razorpay's own modal has no
          concept of, since it only ever sees a final fixed amount. */}
      <div className="flex-1 border-b border-[#E7E0D4] bg-[#FAF7F2] px-6 py-10 sm:px-10 lg:border-b-0 lg:border-r lg:px-14 lg:py-14">
        <div className="mx-auto w-full max-w-md">
          <Wordmark />

          <div className="mt-8">
            <p className="text-sm text-[#7A736A]">Subscribe to</p>
            <h1 className="font-heading text-2xl font-bold text-[#2E2A26]">
              {name ? `${name}'s ${tierInfo?.name ?? 'plan'}` : `ColabHub ${tierInfo?.name ?? ''}`}
            </h1>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-heading text-4xl font-bold tracking-tight text-[#2E2A26]">{formatPaise(amountRupees * 100)}</span>
              <span className="text-sm text-[#7A736A]">/month + GST</span>
            </div>
          </div>

          <ul className="mt-8 space-y-2.5">
            {featureList.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[13px] text-[#5B5449]">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B85C38]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 border-t border-[#E7E0D4] pt-6">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#7A736A]">Subtotal</span>
              <span className="font-medium text-[#2E2A26]">{formatPaise((result?.subtotalPaise ?? amountRupees * 100))}</span>
            </div>

            {result && result.discountAmountPaise > 0 && (
              <div className="mt-2 flex items-center justify-between text-[13px]">
                <span className="text-[#7A736A]">Promotion {result.promoCode ? `(${result.promoCode})` : ''}</span>
                <span className="font-medium text-emerald-700">−{formatPaise(result.discountAmountPaise)}</span>
              </div>
            )}

            {result && (
              <div className="mt-2 flex items-center justify-between text-[13px]">
                <span className="text-[#7A736A]">GST (18%)</span>
                <span className="font-medium text-[#2E2A26]">{formatPaise(result.taxPaise)}</span>
              </div>
            )}

            {!result && (
              <div className="mt-3">
                {promoOpen ? (
                  <div className="relative">
                    <Tag className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A8A094]" />
                    <input
                      autoFocus
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      placeholder="Promotion code"
                      className="w-full rounded-lg border border-[#E7E0D4] bg-white py-2 pl-8 pr-3 text-[13px] text-[#2E2A26] focus:outline-none focus:ring-2 focus:ring-[#B85C38]/30"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPromoOpen(true)}
                    className="text-[13px] font-medium text-[#B85C38] underline-offset-2 hover:underline"
                  >
                    Add promotion code
                  </button>
                )}
              </div>
            )}

            <div className="mt-4 flex items-center justify-between border-t border-[#E7E0D4] pt-4">
              <span className="text-[13px] font-semibold text-[#2E2A26]">Total due today</span>
              <span className="font-heading text-lg font-bold text-[#2E2A26]">
                {formatPaise(result ? result.cycleOneAmountPaise : amountRupees * 100)}
              </span>
            </div>
            {result && result.cycleOneAmountPaise !== result.cycleTwoAmountPaise && (
              <p className="mt-1 text-right text-[11px] text-[#A8A094]">Then {formatPaise(result.cycleTwoAmountPaise)} every month after</p>
            )}
          </div>
        </div>
      </div>

      {/* Right — contact/billing summary + the single payment action. The actual card/UPI fields
          live inside Razorpay's own modal (opened by the button below), not on this page. */}
      <div className="flex-1 px-6 py-10 sm:px-10 lg:px-14 lg:py-14">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="mx-auto w-full max-w-md"
        >
          {error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-md border border-[#BE4D3A]/30 bg-[#BE4D3A]/5 px-4 py-3 text-sm text-[#BE4D3A]">
              <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" /><span>{error}</span>
            </div>
          )}

          {paymentState === 'captured' ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm font-semibold text-emerald-700">
              <Check className="h-4 w-4" /> Payment authorized — confirming and unlocking your portal now.
            </div>
          ) : (
            <>
              <h2 className="text-sm font-semibold text-[#2E2A26]">Contact information</h2>
              {contactEmail && (
                <div className="mt-2.5 flex items-center gap-2.5 rounded-lg border border-[#E7E0D4] bg-[#F9F6EF] px-3.5 py-2.5 text-[13px] text-[#5B5449]">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-[#A8A094]" />
                  <span>{contactEmail}</span>
                </div>
              )}

              {addressee && (
                <div className="mt-6">
                  <h2 className="text-sm font-semibold text-[#2E2A26]">Billing details</h2>
                  <div className="mt-2.5 rounded-lg border border-[#E7E0D4] bg-[#F9F6EF] px-3.5 py-3 text-[12.5px] leading-relaxed text-[#5B5449]">
                    <p className="font-medium text-[#2E2A26]">{billing.billToUniversity ? 'Billed to university' : 'Billed to you'}</p>
                    {billing.billToUniversity && billing.legalName && <p>{billing.legalName}</p>}
                    {billing.billToUniversity && billing.gstin && <p>GSTIN: {billing.gstin}</p>}
                    <p>{addressee.line1}, {addressee.city}, {addressee.state} {addressee.pin}</p>
                  </div>
                </div>
              )}

              <h2 className="mt-6 text-sm font-semibold text-[#2E2A26]">Payment</h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#7A736A]">
                You'll securely enter your card, UPI, or netbanking details in Razorpay's window.
              </p>

              <button
                type="button"
                onClick={handlePrimaryAction}
                disabled={loading || paymentState === 'processing'}
                className="mt-4 flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] disabled:opacity-60"
              >
                {loading || paymentState === 'processing' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : result ? (
                  `Subscribe — pay ${formatPaise(result.cycleOneAmountPaise)}`
                ) : (
                  'Continue to payment'
                )}
              </button>
              {paymentState === 'dismissed' && (
                <p className="mt-2 text-center text-xs text-[#7A736A]">Payment window closed without completing — try again.</p>
              )}

              <p className="mt-4 flex items-center justify-center gap-1 text-[11px] text-[#A8A094]">
                <ShieldCheck className="h-3 w-3" /> Payments secured by Razorpay
              </p>
              <p className="mt-1.5 text-center text-[11px] text-[#A8A094]">
                <a
                  href="https://razorpay.com/terms/"
                  target="_blank"
                  rel="noreferrer"
                  className="underline-offset-2 hover:underline"
                >
                  Terms
                </a>

                <span className="mx-1.5">·</span>

                <a
                  href="https://razorpay.com/privacy-policy/"
                  target="_blank"
                  rel="noreferrer"
                  className="underline-offset-2 hover:underline"
                >
                  Privacy
                </a>
              </p>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
