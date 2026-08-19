import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { Check, Loader2, Mail, Phone, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '../../../utils/api';
import { Wordmark } from '../../../components/common/Wordmark';
import { CheckoutPromoField, PROMO_INVALID_MESSAGE, type CheckoutPromoMode } from '../../../components/billing/CheckoutPromoField';
import { Skeleton } from '../../../components/ui/skeleton';
import { PRICING_INCLUDED, PRICING_TIERS, formatPlanSeatLabel } from '../../../utils/pricing';
import { RAZORPAY_PRIVACY_URL, RAZORPAY_TERMS_URL } from '../../../utils/razorpayLegal';
import { razorpayCheckoutMethodOptions, razorpayPrefill } from '../../../utils/razorpayCheckout';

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
 *
 * The subtotal/discount/GST breakdown is visible immediately (via /checkout/preview, a read-only
 * quote) rather than only after the visitor commits — GST math depends only on the billing address
 * already on file and our own provider state, nothing about it needs Razorpay. Only the *final*
 * numbers (once `result` is set) come from a real, locked-in Razorpay subscription — preview
 * amounts update when the visitor clicks Apply on a promo code.
 */

interface PreviewResult {
  subtotalPaise: number;
  discountAmountPaise: number;
  taxPaise: number;
  totalPaise: number;
  promoCode?: string;
  promoRecurring?: boolean;
  promoRecurringCycleLimit?: number;
  cycleTwoAmountPaise?: number;
  upiAutopaySupported?: boolean;
}

interface CheckoutResult {
  paymentRecordId: string;
  razorpaySubscriptionId?: string;
  razorpayKeyId?: string;
  cycleOneAmountPaise: number;
  cycleTwoAmountPaise: number;
  subtotalPaise: number;
  discountAmountPaise: number;
  taxPaise: number;
  promoCode?: string;
  upiAutopaySupported?: boolean;
  paymentComplete?: boolean;
}

interface BillingSummary {
  billToUniversity?: boolean;
  legalName?: string;
  gstin?: string;
  billingAddress?: { line1: string; line2?: string; city: string; state: string; pin: string };
  payerAddress?: { line1: string; line2?: string; city: string; state: string; pin: string };
}

interface InstituteOnboardingCheckoutProps {
  token: string;
  name?: string;
  tier?: 'standard' | 'institution';
  contactEmail?: string;
  contactPhone?: string;
  contactName?: string;
  amountRupees: number;
  seatLimit?: number;
  expectedStudentCount?: { min: number; max: number };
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

export function InstituteOnboardingCheckout({ token, name, tier, contactEmail, contactPhone, contactName, amountRupees, seatLimit, expectedStudentCount, billing, onPaid }: InstituteOnboardingCheckoutProps) {
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoMode, setPromoMode] = useState<CheckoutPromoMode>('idle');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoRemoving, setPromoRemoving] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [initialPreviewLoading, setInitialPreviewLoading] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [paymentState, setPaymentState] = useState<'idle' | 'processing' | 'captured' | 'dismissed'>('idle');
  const [waitingLong, setWaitingLong] = useState(false);

  useEffect(() => {
    void loadRazorpayCheckoutScript();
  }, []);

  const fetchPreview = useCallback(async (code: string, { promoAction = false }: { promoAction?: boolean } = {}): Promise<boolean> => {
    if (promoAction) {
      setPromoBusy(true);
      setPreviewError(null);
    } else {
      setInitialPreviewLoading(true);
    }
    try {
      const res = await api.post<PreviewResult>(`/institutes/onboarding/${token}/checkout/preview`, {
        promoCode: code.trim() || undefined,
      });
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Could not load pricing.');
      setPreview(res.data);
      return true;
    } catch (e: any) {
      if (promoAction) setPreviewError(PROMO_INVALID_MESSAGE);
      return false;
    } finally {
      if (promoAction) setPromoBusy(false);
      else setInitialPreviewLoading(false);
    }
  }, [token]);

  // Initial quote — no promo — so the breakdown is on screen the moment the page renders.
  useEffect(() => {
    void fetchPreview('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleApplyPromo = useCallback(async () => {
    if (result || promoBusy) return;
    const code = promoInput.trim();
    if (!code) return;
    const ok = await fetchPreview(code, { promoAction: true });
    if (ok) {
      setAppliedPromoCode(code);
      setPromoMode('applied');
      setPreviewError(null);
    }
  }, [promoInput, result, promoBusy, fetchPreview]);

  const handleRemovePromo = useCallback(async () => {
    if (result || promoBusy) return;
    setPromoRemoving(true);
    const ok = await fetchPreview('', { promoAction: true });
    if (ok) {
      setAppliedPromoCode('');
      setPromoInput('');
      setPromoMode('idle');
      setPreviewError(null);
    }
    setPromoRemoving(false);
  }, [result, promoBusy, fetchPreview]);

  const openPromoField = useCallback(() => {
    setPromoMode('input');
    setPreviewError(null);
    if (appliedPromoCode) setPromoInput(appliedPromoCode);
  }, [appliedPromoCode]);

  const closePromoField = useCallback(() => {
    setPromoMode('idle');
    setPromoInput('');
    setPreviewError(null);
  }, []);

  // After Razorpay says the mandate is done, ask our server to read Razorpay and unlock.
  // Parent refetch alone is not enough — accessState only changes once we process the payment.
  useEffect(() => {
    if (paymentState !== 'captured') return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await api.post<{ paymentComplete?: boolean }>(`/institutes/onboarding/${token}/checkout/confirm`, {});
        if (!cancelled && res.success && res.data?.paymentComplete) onPaid();
      } catch {
        if (!cancelled) onPaid();
      }
    };
    void tick();
    const interval = setInterval(() => void tick(), 2500);
    const longWait = setTimeout(() => { if (!cancelled) setWaitingLong(true); }, 20000);
    return () => {
      cancelled = true;
      clearInterval(interval);
      clearTimeout(longWait);
    };
  }, [paymentState, token, onPaid]);

  const openRazorpay = useCallback(async (checkoutResult: CheckoutResult) => {
    if (!checkoutResult.razorpaySubscriptionId || checkoutResult.paymentComplete) {
      setPaymentState('captured');
      onPaid();
      return;
    }
    const ready = await loadRazorpayCheckoutScript();
    if (!ready || !(window as any).Razorpay) {
      setError('Could not load the payment element — check your connection and try again.');
      return;
    }
    setPaymentState('processing');
    const method = razorpayCheckoutMethodOptions({
      upiAutopaySupported: checkoutResult.upiAutopaySupported,
      cycleOnePaise: checkoutResult.cycleOneAmountPaise,
      cycleTwoPaise: checkoutResult.cycleTwoAmountPaise,
    });
    const prefill = razorpayPrefill({ name: contactName, email: contactEmail, phone: contactPhone });
    const rzp = new (window as any).Razorpay({
      key: checkoutResult.razorpayKeyId,
      subscription_id: checkoutResult.razorpaySubscriptionId,
      name: 'ColabHub',
      description: name ? `${name} — subscription setup` : 'Subscription setup',
      image: RAZORPAY_LOGO_URL,
      theme: { color: RAZORPAY_THEME_HEX },
      ...(prefill ? { prefill } : {}),
      ...(method ? { method } : {}),
      handler: () => {
        setPaymentState('captured');
        toast.success(
          checkoutResult.cycleOneAmountPaise === 0
            ? 'Payment method saved — confirming now.'
            : 'Payment received — confirming with your bank now.',
        );
      },
      modal: { ondismiss: () => setPaymentState('dismissed') },
    });
    rzp.on('payment.failed', () => setPaymentState('dismissed'));
    rzp.open();
  }, [name, onPaid, contactName, contactEmail, contactPhone]);

  // Single click does both steps: create the (idempotent, promo-locked) checkout, then hand
  // straight off to Razorpay's modal — no second click needed. Once `result` exists (e.g. the
  // visitor dismissed the modal and is retrying), skip straight to reopening it.
  const handlePrimaryAction = useCallback(async () => {
    if (result) {
      if (paymentState === 'captured') return;
      void openRazorpay(result);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.post<CheckoutResult>(`/institutes/onboarding/${token}/checkout`, {
        promoCode: appliedPromoCode.trim() || undefined,
      }, undefined, 0);
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Checkout could not be created.');
      setResult(res.data);
      setLoading(false);
      if (res.data.paymentComplete) {
        setPaymentState('captured');
        return;
      }
      void openRazorpay(res.data);
    } catch (e: any) {
      const code = e?.error?.code ?? e?.code;
      if (code === 'ALREADY_SUBSCRIBED') {
        setPaymentState('captured');
        setLoading(false);
        return;
      }
      setError(e.message ?? 'Something went wrong creating the checkout.');
      setLoading(false);
    }
  }, [result, paymentState, token, appliedPromoCode, openRazorpay]);

  const addressee = billing.billToUniversity ? billing.billingAddress : billing.payerAddress;
  const tierInfo = PRICING_TIERS.find((t) => t.id === tier);
  const featureList = PRICING_INCLUDED.slice(0, 5);

  // Once `result` exists the numbers are final (a real Razorpay subscription has been minted);
  // until then, `preview` supplies a live, re-quotable estimate — same math, no side effects.
  const subtotalPaise = result?.subtotalPaise ?? preview?.subtotalPaise ?? amountRupees * 100;
  const discountAmountPaise = result?.discountAmountPaise ?? preview?.discountAmountPaise ?? 0;
  const taxPaise = result?.taxPaise ?? preview?.taxPaise;
  const totalPaise = result?.cycleOneAmountPaise ?? preview?.totalPaise ?? amountRupees * 100;
  const promoCodeApplied = result?.promoCode ?? preview?.promoCode;
  const billedToName = billing.billToUniversity ? billing.legalName : contactName;

  return (
    <div className="flex min-h-screen flex-col bg-[#f7efe3] lg:flex-row">
      {/* Left — plan summary, price breakdown, promo code. Everything Razorpay's own modal has no
          concept of, since it only ever sees a final fixed amount. */}
      <div className="flex-1 px-6 py-10 sm:px-10 lg:px-14 lg:py-14">
        <div className="mx-auto w-full max-w-md">
          <Wordmark />
          {name && <p className="mt-6 text-xs font-medium uppercase tracking-wide text-[#A8A094]">For {name}</p>}

          <div className="mt-2">
            <p className="text-sm text-[#7A736A]">Subscribe to</p>
            <h1 className="font-heading text-2xl font-bold text-[#2E2A26]">ColabHub {tierInfo?.name ?? ''}</h1>
            <p className="mt-1 text-sm text-[#7A736A]">
              {formatPlanSeatLabel({ plan: tier, seatLimit, expectedStudentCount })}
            </p>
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
            {/* Skeleton only on the first quote — re-quotes while typing must not unmount the promo field. */}
            {initialPreviewLoading && !preview && !result ? (
              <div className="space-y-2.5" aria-hidden>
                <Skeleton className="h-4 w-full rounded-md bg-[#E7E0D4]/60" />
                <Skeleton className="h-4 w-full rounded-md bg-[#E7E0D4]/45" />
                <Skeleton className="mt-2 h-6 w-full rounded-md bg-[#E7E0D4]/70" />
              </div>
            ) : (
              <>
            <div className={`space-y-2 transition-opacity duration-150 ${promoBusy && !promoRemoving ? 'opacity-70' : ''}`}>
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-[#7A736A]">Subtotal</span>
                <span className="font-medium text-[#2E2A26]">{formatPaise(subtotalPaise)}</span>
              </div>

              {!result && (
                <CheckoutPromoField
                  mode={promoMode}
                  inputValue={promoInput}
                  appliedCode={appliedPromoCode}
                  discountAmountPaise={discountAmountPaise}
                  subtotalPaise={subtotalPaise}
                  busy={promoBusy}
                  removing={promoRemoving}
                  error={previewError}
                  formatAmount={formatPaise}
                  onOpen={openPromoField}
                  onClose={closePromoField}
                  onInputChange={setPromoInput}
                  onApply={() => void handleApplyPromo()}
                  onRemove={() => void handleRemovePromo()}
                  onClearError={() => setPreviewError(null)}
                />
              )}

              {result && discountAmountPaise > 0 && (
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-[#7A736A]">Promotion {promoCodeApplied ? `(${promoCodeApplied})` : ''}</span>
                  <span className="font-medium text-emerald-700">−{formatPaise(discountAmountPaise)}</span>
                </div>
              )}

              {taxPaise !== undefined && (
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-[#7A736A]">GST (18%)</span>
                  <span className="font-medium text-[#2E2A26]">{formatPaise(taxPaise)}</span>
                </div>
              )}
            </div>

            <div className={`mt-4 flex items-center justify-between border-t border-[#E7E0D4] pt-4 transition-opacity duration-150 ${promoRemoving ? 'opacity-70' : ''}`}>
              <span className="text-[13px] font-semibold text-[#2E2A26]">Total due today</span>
              {promoRemoving ? (
                <Skeleton className="h-5 w-[5.5rem] rounded bg-[#E7E0D4]/60" aria-hidden />
              ) : (
                <span className="font-heading text-lg font-bold text-[#2E2A26]">{formatPaise(totalPaise)}</span>
              )}
            </div>
            {result && result.cycleOneAmountPaise !== result.cycleTwoAmountPaise && (
              <p className="mt-1 text-right text-[11px] text-[#A8A094]">Then {formatPaise(result.cycleTwoAmountPaise)} every month after</p>
            )}
            {!result && preview?.promoCode && preview.promoRecurring && (
              <p className="mt-1 text-right text-[11px] text-[#A8A094]">
                {preview.promoRecurringCycleLimit
                  ? `Promotion applies for ${preview.promoRecurringCycleLimit} billing cycles`
                  : 'Promotion applies every month until withdrawn'}
              </p>
            )}
            {!result && preview?.promoCode && !preview.promoRecurring && preview.cycleTwoAmountPaise != null && preview.cycleTwoAmountPaise !== preview.totalPaise && (
              <p className="mt-1 text-right text-[11px] text-[#A8A094]">Then {formatPaise(preview.cycleTwoAmountPaise)} every month after</p>
            )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right — contact/billing summary + the single payment action. Lifted white sheet: shadow
          falls onto the cream left pane along the split (and upward onto it when stacked). */}
      <div className="relative z-10 flex-1 bg-white px-6 py-10 shadow-[0_-8px_24px_-12px_rgba(46,42,38,0.06)] sm:px-10 lg:px-14 lg:py-14 lg:shadow-[-12px_0_28px_-16px_rgba(46,42,38,0.08)]">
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
            <div className="rounded-2xl border border-[#E7E0D4] bg-[#FFFDF9] px-5 py-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <Check className="h-6 w-6" />
              </div>
              <h2 className="mt-5 font-heading text-xl font-bold text-[#2E2A26]">Payment authorized</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#7A736A]">
                Confirming with the bank and unlocking {name ?? 'your'} portal.
              </p>
              <div className="mt-6 flex items-center gap-2.5 text-sm font-medium text-[#5B5449]">
                <Loader2 className="h-4 w-4 animate-spin text-[#B85C38]" />
                {waitingLong ? 'Still confirming — keep this tab open.' : 'This usually takes a few seconds.'}
              </div>
            </div>
          ) : (
            <>
              {/* Invisible twin of the left column's logo so "Contact information" lands on the
                  same row as the left column's "For {name}" eyebrow line, instead of the top of
                  the page — only matters once the two columns sit side by side (lg+), so it's a
                  no-op in the stacked mobile layout. */}
              <div aria-hidden="true" className="hidden invisible select-none lg:block">
                <Wordmark />
              </div>
              <h2 className="text-base font-semibold text-[#2E2A26] lg:mt-6">Contact information</h2>
              <div className="mt-3 space-y-2">
                {contactEmail && (
                  <div className="flex items-center gap-2.5 text-sm text-[#5B5449]">
                    <Mail className="h-4 w-4 shrink-0 text-[#A8A094]" />
                    <span>{contactEmail}</span>
                  </div>
                )}
                {contactPhone && (
                  <div className="flex items-center gap-2.5 text-sm text-[#5B5449]">
                    <Phone className="h-4 w-4 shrink-0 text-[#A8A094]" />
                    <span>{contactPhone}</span>
                  </div>
                )}
              </div>

              {addressee && (
                <div className="mt-7">
                  <h2 className="text-base font-semibold text-[#2E2A26]">Billing details</h2>
                  <div className="mt-3 space-y-1 text-sm leading-relaxed text-[#5B5449]">
                    <p className="font-medium text-[#2E2A26]">Billed To:</p>
                    <p>{billedToName}</p>
                    <p>{addressee.line1}</p>
                    {addressee.line2 && <p>{addressee.line2}</p>}
                    <p>{addressee.city}, {addressee.state} - {addressee.pin}</p>
                    {billing.billToUniversity && billing.gstin && <p>GSTIN: {billing.gstin}</p>}
                  </div>
                </div>
              )}

              <h2 className="mt-7 text-base font-semibold text-[#2E2A26]">Payment</h2>

              <button
                type="button"
                onClick={() => void handlePrimaryAction()}
                disabled={loading || paymentState === 'processing'}
                className="mt-4 flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-base font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] disabled:opacity-60"
              >
                {loading || paymentState === 'processing' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : result && !result.razorpaySubscriptionId ? (
                  'Start free access'
                ) : result && result.cycleOneAmountPaise === 0 ? (
                  'Set up payment method'
                ) : result ? (
                  `Subscribe — pay ${formatPaise(result.cycleOneAmountPaise)}`
                ) : (
                  'Subscribe'
                )}
              </button>
              {paymentState === 'dismissed' && (
                <p className="mt-2 text-center text-sm text-[#7A736A]">Payment window closed without completing — try again.</p>
              )}

              <p className="mt-4 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-xs text-[#A8A094]">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Secured by Razorpay</span>
                <span>·</span>
                <a href={RAZORPAY_TERMS_URL} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">Terms</a>
                <span>·</span>
                <a href={RAZORPAY_PRIVACY_URL} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">Privacy</a>
              </p>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
