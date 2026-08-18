import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CreditCard, Loader2, Download, Building2, User as UserIcon } from 'lucide-react';
import { apiClient } from '@/utils/api';
import { useApiQuery, useApiMutation } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';
import { DashboardPageSkeleton } from '@/components/common/DashboardSkeletons';

/**
 * M3 — the Billing page (docs/plan/MONETIZATION_PLAN.md M3). Deliberately restrained per
 * FRONTEND_DESIGN_GUIDE.md's own instruction for transactional surfaces, same bar
 * AdminCheckoutPage.tsx (M4) already set: no Reveal/motion, no backdrop, no bento — hairline
 * cards, `font-heading`, primary-only accent.
 *
 * Payment-method action is deliberately narrow (see the advisor-reviewed M3 scope note in
 * MONETIZATION_STATUS.md): "Set up payment" only ever appears when the institute has no
 * `razorpaySubscriptionId` yet (a comped/waived institution-tier institute, or one whose
 * checkout was never completed) — never a "retry"/"update" action against an existing
 * subscription. `createCheckout`'s own `ALREADY_SUBSCRIBED` guard is the backstop either way.
 */

interface BillingAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pin: string;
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
}

interface PaymentRecord {
  _id: string;
  timestamp: string;
  total: number;
  status: string;
  promoCodeUsed?: string;
  ourInvoiceNumber?: string;
  ourInvoiceUrl?: string;
}

interface CheckoutResult {
  razorpaySubscriptionId: string;
  razorpayKeyId?: string;
  cycleOneAmountPaise: number;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function accessStateBadge(accessState?: string) {
  switch (accessState) {
    case 'frozen-pending-dns': return <Badge variant="warning">Frozen — pending DNS</Badge>;
    case 'suspended-non-payment': return <Badge variant="error">Suspended — payment overdue</Badge>;
    case 'overdue': return <Badge variant="warning">Payment overdue</Badge>;
    default: return <Badge variant="success">Active</Badge>;
  }
}

const RAZORPAY_THEME_HEX = '#4338CA';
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

function emptyAddress(): BillingAddress {
  return { line1: '', line2: '', city: '', state: '', pin: '' };
}

export function InstituteBillingPage() {
  const statusQuery = useApiQuery<BillingStatus>(
    queryKeys.billing.status(),
    () => apiClient.get('/billing/status'),
    { staleTime: staleTimes.standard }
  );
  const invoicesQuery = useApiQuery<PaymentRecord[]>(
    queryKeys.billing.invoices(),
    () => apiClient.get('/billing/invoices'),
    { staleTime: staleTimes.standard }
  );
  const seatUsageQuery = useApiQuery<{ users: unknown[]; count: number }>(
    queryKeys.admin.users(),
    () => apiClient.get('/users'),
    { staleTime: staleTimes.standard }
  );

  useEffect(() => {
    void loadRazorpayCheckoutScript();
  }, []);

  // ── Payment setup (only when no subscription exists yet) ─────────────────
  const [settingUp, setSettingUp] = useState(false);
  const handleSetUpPayment = useCallback(async () => {
    setSettingUp(true);
    try {
      const res = await apiClient.post<CheckoutResult>('/billing/checkout', {});
      if (!res.success || !res.data) throw new Error(res.error?.message ?? 'Checkout could not be created.');
      const ready = await loadRazorpayCheckoutScript();
      if (!ready || !(window as any).Razorpay) {
        throw new Error('Could not load the payment element — check your connection and try again.');
      }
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
      // useApiMutation's own onError already toasts the specific server message
      // (e.g. GSTIN_STATE_MISMATCH), which is more useful than a generic one here.
    }
  };

  if (statusQuery.isLoading) {
    return <DashboardPageSkeleton />;
  }

  if (statusQuery.isError || !statusQuery.data) {
    return (
      <div className="p-6">
        <EmptyState
          variant="error"
          title="Couldn't load billing"
          description="Something went wrong while fetching your institute's billing status."
          action={<Button onClick={() => statusQuery.refetch()}>Retry</Button>}
        />
      </div>
    );
  }

  const status = statusQuery.data;
  const invoices = invoicesQuery.data ?? [];
  const seatsUsed = seatUsageQuery.data?.count;
  const seatLimit = status.seatLimit;
  const nearCap = typeof seatsUsed === 'number' && typeof seatLimit === 'number' && seatsUsed >= seatLimit * 0.9;

  return (
    <div>
      <PageHeader
        title="Billing"
        description="Plan, payment method, and invoices for your institute."
        icon={<CreditCard className="h-6 w-6" />}
      />
      <div className="max-w-6xl mx-auto px-4 lg:px-6 pb-10 space-y-6">
        {/* Plan + status */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-border bg-surface rounded-md p-6">
            <h2 className="font-heading text-lg font-semibold text-text mb-4">Plan</h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-textSecondary">Tier</span>
                <span className="text-text font-medium capitalize">{status.plan ?? 'Not set'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-textSecondary">Seats</span>
                <span className={nearCap ? 'text-warning font-medium' : 'text-text font-medium'}>
                  {seatsUsed ?? '—'}{typeof seatLimit === 'number' ? ` / ${seatLimit}` : ''}
                  {nearCap && ' — approaching cap'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-textSecondary">Access</span>
                {accessStateBadge(status.accessState)}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-textSecondary">Next billing date</span>
                <span className="text-text font-medium">{formatDate(status.nextBillingDate)}</span>
              </div>
              {status.gracePeriodEndsAt && (
                <div className="flex items-center justify-between">
                  <span className="text-textSecondary">Grace period ends</span>
                  <span className="text-warning font-medium">{formatDate(status.gracePeriodEndsAt)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="border border-border bg-surface rounded-md p-6">
            <h2 className="font-heading text-lg font-semibold text-text mb-4">Payment method</h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-textSecondary">Status</span>
                <span className="text-text font-medium">
                  {status.razorpaySubscriptionId ? (status.paymentMethodStatus ?? 'On file') : 'Not set up'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-textSecondary">Billing status</span>
                <span className="text-text font-medium capitalize">{status.billingStatus ?? 'none'}</span>
              </div>
            </div>
            {!status.razorpaySubscriptionId && (
              <Button variant="primary" className="w-full mt-5" onClick={handleSetUpPayment} disabled={settingUp}>
                {settingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Set up payment'}
              </Button>
            )}
          </div>
        </div>

        {/* Payment history */}
        <div className="border border-border bg-surface rounded-md p-6">
          <h2 className="font-heading text-lg font-semibold text-text mb-4">Payment history</h2>
          {invoices.length === 0 ? (
            <p className="text-sm text-textSecondary">No payments yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-textSecondary border-b border-border">
                    <th className="py-2 pr-4 font-medium">Date</th>
                    <th className="py-2 pr-4 font-medium">Amount</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 pr-4 font-medium">Promo</th>
                    <th className="py-2 font-medium">Invoice</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((rec) => (
                    <tr key={rec._id} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-4 text-text">{formatDate(rec.timestamp)}</td>
                      <td className="py-2.5 pr-4 text-text font-medium">{formatPaise(rec.total)}</td>
                      <td className="py-2.5 pr-4">
                        <Badge
                          size="sm"
                          variant={rec.status === 'success' ? 'success' : rec.status === 'failed' ? 'error' : 'secondary'}
                        >
                          {rec.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4 text-textSecondary">{rec.promoCodeUsed ?? '—'}</td>
                      <td className="py-2.5">
                        {rec.ourInvoiceUrl ? (
                          <a
                            href={rec.ourInvoiceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-primary hover:underline"
                          >
                            <Download className="h-3.5 w-3.5" /> {rec.ourInvoiceNumber ?? 'Download'}
                          </a>
                        ) : (
                          <span className="text-textSecondary">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Editable billing/tax details — affects future invoices only (issued ones are immutable
            snapshots, MD12) */}
        <div className="border border-border bg-surface rounded-md p-6">
          <h2 className="font-heading text-lg font-semibold text-text mb-1">Billing details</h2>
          <p className="text-xs text-textSecondary mb-4">Affects future invoices only — already-issued invoices don't change.</p>

          <div className="flex gap-2 mb-5">
            <Button
              type="button"
              variant={billToUniversity ? 'primary' : 'outline'}
              className="flex-1 gap-2"
              onClick={() => setBillToUniversity(true)}
            >
              <Building2 className="h-4 w-4" /> Bill to university
            </Button>
            <Button
              type="button"
              variant={!billToUniversity ? 'primary' : 'outline'}
              className="flex-1 gap-2"
              onClick={() => setBillToUniversity(false)}
            >
              <UserIcon className="h-4 w-4" /> Bill to me
            </Button>
          </div>

          {billToUniversity ? (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-textSecondary" htmlFor="legalName">University legal name</label>
                <Input id="legalName" className="mt-1" value={legalName} onChange={(e) => setLegalName(e.target.value)} error={formErrors.legalName} />
              </div>
              <div>
                <label className="text-xs font-medium text-textSecondary" htmlFor="gstin">GSTIN</label>
                <Input id="gstin" className="mt-1" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} error={formErrors.gstin} />
              </div>
              <AddressFields address={billingAddress} onChange={setBillingAddress} errors={formErrors} prefix="" />
            </div>
          ) : (
            <AddressFields address={payerAddress} onChange={setPayerAddress} errors={formErrors} prefix="p" />
          )}

          <Button variant="primary" className="mt-5" onClick={handleSaveDetails} disabled={saveDetailsMutation.isPending}>
            {saveDetailsMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save billing details'}
          </Button>
        </div>
      </div>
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
  const set = (field: keyof BillingAddress) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...address, [field]: e.target.value });
  return (
    <div className="space-y-3">
      <div>
        <label className="text-xs font-medium text-textSecondary">Address line 1</label>
        <Input className="mt-1" value={address.line1} onChange={set('line1')} error={errors[`${prefix}Line1`] ?? errors.line1} />
      </div>
      <div>
        <label className="text-xs font-medium text-textSecondary">Address line 2 (optional)</label>
        <Input className="mt-1" value={address.line2 ?? ''} onChange={set('line2')} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium text-textSecondary">City</label>
          <Input className="mt-1" value={address.city} onChange={set('city')} error={errors[`${prefix}City`] ?? errors.city} />
        </div>
        <div>
          <label className="text-xs font-medium text-textSecondary">State</label>
          <Input className="mt-1" value={address.state} onChange={set('state')} error={errors[`${prefix}State`] ?? errors.state} />
        </div>
      </div>
      <div>
        <label className="text-xs font-medium text-textSecondary">PIN code</label>
        <Input className="mt-1 max-w-[160px]" value={address.pin} onChange={set('pin')} error={errors[`${prefix}Pin`] ?? errors.pin} />
      </div>
    </div>
  );
}
