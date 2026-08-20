import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { Wordmark } from '../../components/common/Wordmark';
import { HostedBillingLegalNav } from '../../components/billing/HostedBillingLegalNav';
import { ContactLink } from '../../components/ui/ContactLink';
import { Skeleton } from '../../components/ui/skeleton';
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

/** Fixed square card — skeleton and loaded content share the same footprint. */
const CARD_SIZE = 'min(400px, calc(100vw - 3rem))';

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

function totalTax(tax: HostedInvoice['taxAmount']): number {
  return tax.cgst + tax.sgst + tax.igst;
}

function PaidDocumentIcon() {
  return (
    <div className="relative mx-auto h-16 w-14" aria-hidden>
      <div className="h-full w-full rounded-[3px] border border-[#E4DDD2] bg-white shadow-sm">
        <div className="mx-2.5 mt-3.5 space-y-1.5">
          <div className="h-1 w-8 rounded-full bg-[#E4DDD2]" />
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

function InvoiceCardShell({ children }: { children: ReactNode }) {
  return (
    <div
      className="flex flex-col justify-center rounded-lg border border-[#EDE6DA] bg-white px-7 py-8 shadow-[0_24px_60px_-28px_rgba(46,42,38,0.28)] sm:px-8"
      style={{ width: CARD_SIZE, height: CARD_SIZE, minWidth: CARD_SIZE, minHeight: CARD_SIZE }}
    >
      {children}
    </div>
  );
}

function InvoiceCardSkeleton() {
  return (
    <InvoiceCardShell>
      <div className="flex h-full flex-col justify-center" aria-hidden>
        <Skeleton className="mx-auto h-16 w-14 rounded-[3px] bg-[#F3EDE2]/80" />
        <Skeleton className="mx-auto mt-4 h-3.5 w-20 bg-[#F3EDE2]/70" />
        <Skeleton className="mx-auto mt-3 h-10 w-36 bg-[#F3EDE2]/75" />
        <Skeleton className="mx-auto mt-3 h-3.5 w-44 bg-[#F3EDE2]/55" />
        <div className="mt-6 space-y-2">
          <Skeleton className="h-3.5 w-full bg-[#F3EDE2]/50" />
          <Skeleton className="h-3.5 w-full bg-[#F3EDE2]/45" />
        </div>
        <Skeleton className="mt-5 h-12 w-full rounded-md bg-[#F3EDE2]/65" />
      </div>
    </InvoiceCardShell>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[13px] leading-snug">
      <span className="text-[#8A837A]">{label}</span>
      <span className="text-right text-[#2E2A26]">{value}</span>
    </div>
  );
}

function BreakdownRow({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 text-[13px]">
      <span className="text-[#7A736A]">{label}</span>
      <span className={`tabular-nums font-medium text-[#2E2A26] ${valueClassName ?? ''}`}>{value}</span>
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
        className={`flex min-h-screen flex-col items-center justify-center gap-10 px-6 py-10 transition-[transform] duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none sm:gap-10 sm:px-10 sm:py-10 ${
          detailsOpen ? 'lg:-translate-x-[min(18vw,210px)]' : ''
        }`}
      >
        <Wordmark className="shrink-0 [&_img]:h-8 [&_img]:w-8 [&_span]:text-[1.75rem]" />

        {status === 'loading' && <InvoiceCardSkeleton />}

        {status === 'not-found' && (
          <InvoiceCardShell>
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-sm text-[#7A736A]">This invoice could not be found.</p>
              <Link
                to="/billing"
                className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B5449] underline-offset-2 hover:text-[#2E2A26] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to billing
              </Link>
            </div>
          </InvoiceCardShell>
        )}

        {status === 'found' && invoice && (
          <InvoiceCardShell>
            <div className="flex h-full flex-col justify-center">
              <PaidDocumentIcon />
              <p className="mt-4 text-center text-[13px] text-[#8A837A]">Invoice paid</p>
              <p className="mt-1.5 text-center font-heading text-[2.15rem] font-bold leading-none tracking-tight">
                {formatPaise(invoice.total)}
              </p>
              <button
                type="button"
                onClick={() => setDetailsOpen((v) => !v)}
                className="mx-auto mt-2.5 block text-[13px] text-[#8A837A] underline-offset-2 hover:text-[#2E2A26] hover:underline"
              >
                {detailsOpen ? 'Close invoice and payment details ✕' : 'View invoice and payment details ›'}
              </button>

              <div className="mt-5 space-y-1.5">
                <MetaRow label="Invoice number" value={invoice.invoiceNumber ?? '—'} />
                <MetaRow label="Payment date" value={formatLongDate(invoice.timestamp)} />
              </div>

              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={downloading}
                className="mt-5 flex h-12 w-full items-center justify-center rounded-md border border-[#2E2A26] bg-[#2E2A26] text-[15px] font-semibold text-[#f7efe3] disabled:opacity-60"
              >
                {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Download Invoice'}
              </button>

              <Link
                to="/billing"
                className="mx-auto mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B5449] underline-offset-2 hover:text-[#2E2A26] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to billing
              </Link>
            </div>
          </InvoiceCardShell>
        )}

        <HostedBillingLegalNav className="flex shrink-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] text-[#A8A094]" />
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
                {invoice.billedTo === 'university' && (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#8A837A]">Paid by</dt>
                      <dd className="text-right text-[#2E2A26]">{invoice.payer.name}</dd>
                    </div>
                    {(invoice.payer.mobile || invoice.payer.email) && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-[#8A837A]">Contact</dt>
                        <dd className="text-right text-[#2E2A26]">
                          {[invoice.payer.mobile, invoice.payer.email].filter(Boolean).join(' · ')}
                        </dd>
                      </div>
                    )}
                  </>
                )}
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

              <div className="mt-4 border-t border-[#E7E0D4] pt-4">
                <div className="space-y-2">
                  <BreakdownRow label="Subtotal" value={formatPaise(invoice.subtotal)} />
                  {invoice.discountAmount > 0 && (
                    <BreakdownRow
                      label={`Promotion${invoice.promoCodeUsed ? ` (${invoice.promoCodeUsed})` : ''}`}
                      value={`−${formatPaise(invoice.discountAmount)}`}
                      valueClassName="text-emerald-700"
                    />
                  )}
                  <BreakdownRow label="GST (18%)" value={formatPaise(totalTax(invoice.taxAmount))} />
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[#E7E0D4] pt-4">
                  <span className="text-[13px] font-semibold text-[#2E2A26]">Total</span>
                  <span className="font-heading text-lg font-bold tabular-nums text-[#2E2A26]">
                    {formatPaise(invoice.total)}
                  </span>
                </div>
                <div className="mt-2 flex justify-between gap-4 text-[13px]">
                  <span className="text-[#8A837A]">Amount paid</span>
                  <span className="tabular-nums text-[#2E2A26]">{formatPaise(invoice.total)}</span>
                </div>
                <div className="mt-1.5 flex justify-between gap-4 text-[13px]">
                  <span className="text-[#8A837A]">Amount remaining</span>
                  <span className="tabular-nums text-[#2E2A26]">{formatPaise(0)}</span>
                </div>
              </div>

              <p className="mt-8 text-[13px] font-medium text-[#2E2A26]">Payment history</p>
              {invoice.total === 0 ? (
                <p className="mt-2 text-sm text-[#8A837A]">No payments have been made</p>
              ) : (
                <div className="mt-2 flex justify-between gap-4 text-sm">
                  <span className="text-[#8A837A]">{formatShortDate(invoice.timestamp)}</span>
                  <span className="tabular-nums">{formatPaise(invoice.total)}</span>
                </div>
              )}
            </div>
            <p className="border-t border-[#F0EBE3] px-6 py-4 text-[13px] text-[#8A837A]">
              Questions?{' '}
              <ContactLink className="font-medium text-[#2E2A26] underline-offset-2 hover:underline">
                Contact ColabHub
              </ContactLink>
            </p>
          </>
        )}
      </aside>
    </div>
  );
}
