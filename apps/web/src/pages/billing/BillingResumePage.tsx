import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { Wordmark } from '../../components/common/Wordmark';
import { HostedBillingLegalNav } from '../../components/billing/HostedBillingLegalNav';
import { razorpayCheckoutMethodOptions, razorpayPrefill } from '../../utils/razorpayCheckout';

interface ResumePreview {
  instituteName: string;
  legalName?: string;
  retentionEndsAt?: string;
  pointOfContact?: { name?: string; email?: string; phone?: string };
  cycleOneAmountPaise: number;
}

interface CheckoutResult {
  razorpaySubscriptionId: string;
  razorpayKeyId?: string;
  cycleOneAmountPaise: number;
}

const RAZORPAY_THEME_HEX = '#B85C38';
const RAZORPAY_LOGO_URL = `${window.location.origin}/branding/ColabHub-Mark.png`;
const footerLink = 'underline-offset-2 hover:underline hover:text-[#7A736A]';

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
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

export function BillingResumePage() {
  const { token } = useParams<{ token: string }>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'invalid' | 'paid'>('loading');
  const [preview, setPreview] = useState<ResumePreview | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (!token) {
      setStatus('invalid');
      return;
    }
    let cancelled = false;
    api.get<ResumePreview>(`/billing/resume/${encodeURIComponent(token)}`)
      .then((res) => {
        if (cancelled) return;
        if (!res.success || !res.data) {
          setStatus('invalid');
          return;
        }
        setPreview(res.data);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('invalid');
      });
    return () => { cancelled = true; };
  }, [token]);

  const handlePay = useCallback(async () => {
    if (!token || !preview) return;
    setPaying(true);
    try {
      const res = await api.post<CheckoutResult>(`/billing/resume/${encodeURIComponent(token)}`, {}, undefined, 0);
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Could not start checkout.');
      if (!res.data.razorpayKeyId || !res.data.razorpaySubscriptionId) {
        throw new Error('Payment could not be started — missing checkout details. Try again in a moment.');
      }
      const ready = await loadRazorpayCheckoutScript();
      if (!ready || !(window as any).Razorpay) {
        throw new Error('Could not load the payment element — check your connection and try again.');
      }
      const poc = preview.pointOfContact;
      const method = razorpayCheckoutMethodOptions();
      const prefill = razorpayPrefill({ name: poc?.name, email: poc?.email, phone: poc?.phone });
      const rzp = new (window as any).Razorpay({
        key: res.data.razorpayKeyId,
        subscription_id: res.data.razorpaySubscriptionId,
        name: 'ColabHub',
        description: 'Resume subscription',
        image: RAZORPAY_LOGO_URL,
        theme: { color: RAZORPAY_THEME_HEX },
        ...(prefill ? { prefill } : {}),
        ...(method ? { method } : {}),
        handler: () => {
          setStatus('paid');
          toast.success('Payment received — access will restore shortly.');
        },
      });
      rzp.open();
    } catch (e: any) {
      toast.error(e.message ?? 'Something went wrong starting checkout.');
    } finally {
      setPaying(false);
    }
  }, [token, preview]);

  return (
    <div className="flex min-h-screen flex-col bg-[#f7efe3] lg:h-dvh lg:flex-row lg:overflow-hidden">
      <div className="flex shrink-0 flex-col px-6 py-10 sm:px-10 lg:h-full lg:w-[35%] lg:overflow-hidden lg:px-14 lg:py-14">
        <Wordmark />
        <div className="mt-10 max-w-sm lg:mt-0 lg:flex lg:flex-1 lg:flex-col lg:justify-center">
          <h1 className="font-heading text-[1.85rem] font-bold leading-[1.15] tracking-tight text-[#2E2A26] sm:text-[2.15rem] lg:text-[2.35rem]">
            Resume your ColabHub subscription.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#7A736A]">
            Paying restores the same institute and the academic data still on file.
          </p>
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
        {status === 'loading' && (
          <div className="flex items-center gap-2 text-sm text-[#7A736A]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading this resume link…
          </div>
        )}

        {status === 'invalid' && (
          <div>
            <p className="text-sm text-[#BE4D3A]">This resume link is invalid or has expired.</p>
            <p className="mt-3 text-sm text-[#7A736A]">
              Ask your ColabHub account owner for a new link, or write to support@colabhub.in.
            </p>
          </div>
        )}

        {status === 'paid' && (
          <div>
            <p className="text-[15px] font-semibold text-[#2E2A26]">Payment received.</p>
            <p className="mt-2 text-sm text-[#7A736A]">
              Access restores once the payment is confirmed. You can sign in to the portal after that.
            </p>
            <Link to="/login" className="mt-6 inline-flex text-sm font-medium text-[#2E2A26] underline-offset-2 hover:underline">
              Go to sign in
            </Link>
          </div>
        )}

        {status === 'ready' && preview && (
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#A8A094]">Resume payment</p>
            <p className="mt-4 text-[15px] font-semibold text-[#2E2A26]">{preview.instituteName}</p>
            <p className="mt-1 font-heading text-[1.85rem] font-bold leading-tight tracking-tight text-[#2E2A26]">
              {formatPaise(preview.cycleOneAmountPaise)}{' '}
              <span className="text-[1.05rem] font-semibold">this cycle</span>
            </p>
            {preview.retentionEndsAt && (
              <p className="mt-3 text-sm text-[#7A736A]">
                Academic data is kept until {formatDate(preview.retentionEndsAt)}. After that date it is removed and cannot be restored.
              </p>
            )}
            <button
              type="button"
              onClick={() => void handlePay()}
              disabled={paying}
              className="mt-8 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#B85C38] px-5 text-sm font-semibold text-[#FFF8F2] transition-colors hover:bg-[#A04E2E] disabled:opacity-60"
            >
              {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Set up payment'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
