import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { Wordmark } from '../../components/common/Wordmark';
import { HostedBillingLegalNav } from '../../components/billing/HostedBillingLegalNav';
import type { PaymentMethodSnapshot } from '../../components/billing/PaymentMethodLogo';

interface HostedInvoice {
  invoiceNumber?: string;
  filename?: string;
  status: string;
  timestamp: string;
  periodStart: string;
  periodEnd: string;
  subtotal: number;
  discountAmount: number;
  promoCodeUsed?: string;
  promoPercentOff?: number;
  taxAmount: { cgst: number; sgst: number; igst: number };
  total: number;
  billedTo: 'university' | 'individual';
  payer: { name: string; email: string; mobile: string };
  addressee: { legalName?: string; gstin?: string; line1: string; line2?: string; city: string; state: string; pin: string };
  provider: { legalName: string; gstin?: string; line1?: string; city?: string; state?: string; pin?: string; email?: string };
  instituteName?: string;
  planLabel: string;
  paymentMethod?: PaymentMethodSnapshot;
}

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatLongDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatPeriodRange(start: string, end: string): string {
  const a = new Date(start);
  const b = new Date(end);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return '';
  const left = a.toLocaleDateString('en-IN', { month: 'long', day: 'numeric', timeZone: 'UTC' }).toUpperCase();
  const right = b.toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).toUpperCase();
  return `${left} – ${right}`;
}

function PaidDocumentIcon() {
  return (
    <div className="relative mx-auto h-14 w-12" aria-hidden>
      <div className="h-full w-full rounded-[3px] border border-[#E4DDD2] bg-white shadow-sm">
        <div className="mx-2 mt-3 space-y-1.5">
          <div className="h-1 w-7 rounded-full bg-[#E4DDD2]" />
          <div className="h-1 w-5 rounded-full bg-[#E4DDD2]" />
          <div className="h-1 w-6 rounded-full bg-[#E4DDD2]" />
        </div>
      </div>
      <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-bold text-white">
        ✓
      </span>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-2 text-sm">
      <span className="text-[#8A837A]">{label}</span>
      <span className="text-right text-[#2E2A26]">{value}</span>
    </div>
  );
}

/**
 * Hosted invoice — same AuthGuard + cream shell as /billing. Opened from invoice
 * history at `/billing/invoice/{CODE-0001}`.
 */
export function BillingInvoicePage() {
  const { invoiceNumber } = useParams<{ invoiceNumber: string }>();
  const [status, setStatus] = useState<'loading' | 'found' | 'not-found'>('loading');
  const [invoice, setInvoice] = useState<HostedInvoice | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!invoiceNumber) {
      setStatus('not-found');
      return;
    }
    let cancelled = false;
    api.get<HostedInvoice>(`/billing/invoices/${encodeURIComponent(invoiceNumber)}`)
      .then((response) => {
        if (cancelled) return;
        if (response.success && response.data) {
          setInvoice(response.data);
          setStatus('found');
        } else {
          setStatus('not-found');
        }
      })
      .catch(() => !cancelled && setStatus('not-found'));
    return () => { cancelled = true; };
  }, [invoiceNumber]);

  const handleDownload = async () => {
    if (!invoiceNumber) return;
    setDownloading(true);
    try {
      const res = await api.get<Response>(`/billing/invoices/${encodeURIComponent(invoiceNumber)}/pdf`);
      const blob = await (res.data as unknown as Response).blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = invoice?.filename ?? `Invoice-${invoiceNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not download this invoice. Try again in a moment.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#f7efe3] text-[#2E2A26]">
      <div
        className={`flex min-h-screen flex-col items-center px-4 py-10 transition-[transform] duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none sm:py-16 ${
          detailsOpen ? 'lg:-translate-x-[min(18vw,210px)]' : ''
        }`}
      >
        <div className="w-full max-w-[440px]">
          <Link to="/billing" className="inline-flex" aria-label="Back to billing">
            <Wordmark />
          </Link>

          <div className="mt-8 rounded-lg border border-[#EDE6DA] bg-white px-8 py-10 shadow-[0_24px_60px_-28px_rgba(46,42,38,0.28)] sm:px-10">
            {status === 'loading' && (
              <div className="flex flex-col items-center gap-3 py-16 text-[#7A736A]">
                <Loader2 className="h-6 w-6 animate-spin" />
                <p className="text-sm">Loading invoice…</p>
              </div>
            )}

            {status === 'not-found' && (
              <div className="py-10 text-center">
                <p className="text-sm text-[#7A736A]">This invoice could not be found.</p>
                <Link to="/billing" className="mt-4 inline-block text-sm font-medium text-[#2E2A26] underline-offset-2 hover:underline">
                  Back to billing
                </Link>
              </div>
            )}

            {status === 'found' && invoice && (
              <>
                <PaidDocumentIcon />
                <p className="mt-5 text-center text-[13px] text-[#8A837A]">Invoice paid</p>
                <p className="mt-2 text-center font-heading text-[2.35rem] font-bold leading-none tracking-tight">
                  {formatPaise(invoice.total)}
                </p>
                <button
                  type="button"
                  onClick={() => setDetailsOpen((v) => !v)}
                  className="mx-auto mt-3 block text-[13px] text-[#8A837A] underline-offset-2 hover:text-[#2E2A26] hover:underline"
                >
                  {detailsOpen ? 'Close invoice and payment details ✕' : 'View invoice and payment details ›'}
                </button>

                <div className="mt-8 space-y-3 border-t border-[#F0EBE3] pt-6 text-sm">
                  <Row label="Invoice number" value={invoice.invoiceNumber ?? '—'} />
                  <Row label="Payment date" value={formatLongDate(invoice.timestamp)} />
                </div>

                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={downloading}
                  className="mt-8 flex h-11 w-full items-center justify-center rounded-md border border-[#2E2A26] text-sm font-semibold text-[#2E2A26] transition-colors hover:bg-[#FAF7F2] disabled:opacity-60"
                >
                  {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Download invoice'}
                </button>
              </>
            )}
          </div>

          <HostedBillingLegalNav className="mt-8 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] text-[#A8A094]" />
        </div>
      </div>

      {detailsOpen && (
        <button
          type="button"
          aria-label="Close invoice details"
          onClick={() => setDetailsOpen(false)}
          className="fixed inset-0 z-10 bg-[#2E2A26]/20 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 right-0 z-20 flex w-full max-w-md flex-col border-l border-[#EDE6DA] bg-white shadow-[-18px_0_40px_-24px_rgba(46,42,38,0.18)] transition-transform duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none ${
          detailsOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        aria-hidden={!detailsOpen}
      >
        {invoice && (
          <>
            <button
              type="button"
              onClick={() => setDetailsOpen(false)}
              className="px-6 pt-6 text-left text-[13px] text-[#8A837A] hover:text-[#2E2A26]"
            >
              ✕ Close invoice and payment details
            </button>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-4">
              <h1 className="font-heading text-[1.65rem] font-bold leading-tight tracking-tight">
                Paid on {formatShortDate(invoice.timestamp)}
              </h1>

              <p className="mt-8 text-[11px] font-medium uppercase tracking-[0.16em] text-[#A8A094]">Summary</p>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#8A837A]">To</dt>
                  <dd className="text-right text-[#2E2A26]">
                    {invoice.billedTo === 'university' && invoice.addressee.legalName
                      ? invoice.addressee.legalName
                      : invoice.payer.name}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#8A837A]">From</dt>
                  <dd className="text-right text-[#2E2A26]">{invoice.provider.legalName}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#8A837A]">Invoice</dt>
                  <dd className="text-right text-[#2E2A26]">No. {invoice.invoiceNumber}</dd>
                </div>
              </dl>

              <p className="mt-8 text-[11px] font-medium uppercase tracking-[0.16em] text-[#A8A094]">Items</p>
              <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.08em] text-[#A8A094]">
                {formatPeriodRange(invoice.periodStart, invoice.periodEnd)}
              </p>
              <div className="mt-2 flex items-start justify-between gap-4 text-sm">
                <div>
                  <p className="text-[#2E2A26]">{invoice.planLabel}</p>
                  <p className="mt-0.5 text-[13px] text-[#8A837A]">Qty 1</p>
                </div>
                <p className="tabular-nums text-[#2E2A26]">{formatPaise(invoice.subtotal)}</p>
              </div>

              <div className="mt-4 border-t border-[#F0EBE3] pt-3 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-[#8A837A]">Subtotal</span>
                  <span className="tabular-nums">{formatPaise(invoice.subtotal)}</span>
                </div>
                {invoice.discountAmount > 0 && (
                  <div className="mt-2 flex justify-between gap-4">
                    <span className="text-[#8A837A]">
                      {invoice.promoCodeUsed
                        ? `${invoice.promoCodeUsed}${invoice.promoPercentOff != null ? ` (${invoice.promoPercentOff}% off)` : ''}`
                        : 'Discount'}
                    </span>
                    <span className="tabular-nums">−{formatPaise(invoice.discountAmount)}</span>
                  </div>
                )}
                {invoice.taxAmount.igst > 0 && (
                  <div className="mt-2 flex justify-between gap-4 text-[#8A837A]">
                    <span>GST (18%)</span>
                    <span className="tabular-nums">{formatPaise(invoice.taxAmount.igst)}</span>
                  </div>
                )}
                {(invoice.taxAmount.cgst > 0 || invoice.taxAmount.sgst > 0) && (
                  <>
                    <div className="mt-2 flex justify-between gap-4 text-[#8A837A]">
                      <span>CGST</span>
                      <span className="tabular-nums">{formatPaise(invoice.taxAmount.cgst)}</span>
                    </div>
                    <div className="mt-2 flex justify-between gap-4 text-[#8A837A]">
                      <span>SGST</span>
                      <span className="tabular-nums">{formatPaise(invoice.taxAmount.sgst)}</span>
                    </div>
                  </>
                )}
                <div className="mt-3 flex justify-between gap-4 border-t border-[#F0EBE3] pt-3 font-semibold">
                  <span>Total due</span>
                  <span className="tabular-nums">{formatPaise(invoice.total)}</span>
                </div>
                <div className="mt-2 flex justify-between gap-4">
                  <span className="text-[#8A837A]">Amount paid</span>
                  <span className="tabular-nums">{formatPaise(invoice.total)}</span>
                </div>
                <div className="mt-2 flex justify-between gap-4">
                  <span className="text-[#8A837A]">Amount remaining</span>
                  <span className="tabular-nums">{formatPaise(0)}</span>
                </div>
              </div>

              <p className="mt-10 text-[13px] font-medium text-[#2E2A26]">Payment history</p>
              {invoice.total === 0 ? (
                <p className="mt-2 text-sm text-[#8A837A]">No payments have been made</p>
              ) : (
                <div className="mt-2 flex justify-between gap-4 text-sm">
                  <span className="text-[#8A837A]">{formatShortDate(invoice.timestamp)}</span>
                  <span className="tabular-nums">{formatPaise(invoice.total)}</span>
                </div>
              )}
            </div>
            {invoice.provider.email && (
              <p className="border-t border-[#F0EBE3] px-6 py-4 text-[13px] text-[#8A837A]">
                Questions?{' '}
                <a href={`mailto:${invoice.provider.email}`} className="text-[#2E2A26] underline-offset-2 hover:underline">
                  Contact {invoice.provider.legalName}
                </a>
              </p>
            )}
          </>
        )}
      </aside>
    </div>
  );
}
