import { useState } from 'react';
import { Percent, Plus, Loader2, Tag, IndianRupee, Users, Clock, Ticket, Copy, Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys } from '../../lib/queryKeys';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../components/layout/PageEmptyRegion';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

/**
 * M5 (MONETIZATION_PLAN.md): global-admin-only promo-code management panel. `discountValue` here
 * is already the same unit the API returns — a plain 1-100 number for `percent`, integer paise for
 * `flat` (formatted with `formatDiscount` below). Redemptions are reconstructed server-side from
 * `PaymentRecord`, not a separate ledger — see routes/promoCodes.ts for why.
 */
interface PromoCodeRow {
  _id: string;
  code: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  maxUses?: number;
  usedCount: number;
  expiresAt?: string;
  tierRestriction?: 'standard' | 'institution';
  active: boolean;
  duration?: 'first-cycle' | 'recurring';
  redemptionScope?: 'open' | 'single-institute';
  recurringCycleLimit?: number;
  closedToNew?: boolean;
  createdAt: string;
}

interface Redemption {
  instituteId: string;
  instituteName: string;
  discountAmount: number;
  total: number;
  timestamp: string;
}

function formatDiscount(code: PromoCodeRow): string {
  return code.discountType === 'percent' ? `${code.discountValue}% off` : `₹${(code.discountValue / 100).toLocaleString('en-IN')} off`;
}

function formatRupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

function promoLifecycle(code: PromoCodeRow): 'open' | 'closed' | 'revoked' {
  if (!code.active) return 'revoked';
  if (code.closedToNew) return 'closed';
  return 'open';
}

function lifecycleBadge(code: PromoCodeRow) {
  const state = promoLifecycle(code);
  if (state === 'open') return <Badge variant="success" size="sm">Open</Badge>;
  if (state === 'closed') return <Badge variant="warning" size="sm">Closed to new</Badge>;
  return <Badge variant="default" size="sm">Revoked</Badge>;
}

export function PromoCodesPage() {
  const codesQuery = useApiQuery<{ promoCodes: PromoCodeRow[] }>(
    queryKeys.admin.promoCodes(),
    () => api.get('/promo-codes')
  );
  const codes = codesQuery.data?.promoCodes ?? [];

  const [createOpen, setCreateOpen] = useState(false);
  const [redemptionsTarget, setRedemptionsTarget] = useState<PromoCodeRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PromoCodeRow | null>(null);
  const [closeTarget, setCloseTarget] = useState<PromoCodeRow | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PromoCodeRow | null>(null);
  const [reopenTarget, setReopenTarget] = useState<PromoCodeRow | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const patchMutation = useApiMutation<{ promoCode: PromoCodeRow }, { id: string; active?: boolean; closedToNew?: boolean }>(
    ({ id, ...body }) => api.patch(`/promo-codes/${id}`, body),
    {
      invalidates: [queryKeys.admin.promoCodes()],
      successMessage: (_data, vars) => {
        if (vars.active === false) return 'Promo code revoked';
        if (vars.closedToNew === true) return 'Closed to new customers';
        if (vars.closedToNew === false || vars.active === true) return 'Promo code reopened to new customers';
        return 'Promo code updated';
      },
      onSuccess: () => {
        setCloseTarget(null);
        setRevokeTarget(null);
        setReopenTarget(null);
      },
    }
  );

  const deleteMutation = useApiMutation<{ deleted: boolean }, string>(
    (id) => api.delete(`/promo-codes/${id}`),
    {
      successMessage: 'Promo code deleted',
      invalidates: [queryKeys.admin.promoCodes()],
      onSuccess: () => setDeleteTarget(null),
    }
  );

  const copyCode = (code: PromoCodeRow) => {
    navigator.clipboard.writeText(code.code).then(
      () => {
        setCopiedCodeId(code._id);
        toast.success('Code copied');
        window.setTimeout(() => setCopiedCodeId((current) => (current === code._id ? null : current)), 1500);
      },
      () => toast.error('Could not copy — copy it manually'),
    );
  };

  return (
    <PageRoot>
      <PageHeader
        title="Promo codes"
        icon={<Percent className="w-6 h-6" />}
        iconVariant="bare"
        mobileAction={
          <Button onClick={() => setCreateOpen(true)} size="icon" aria-label="New promo code">
            <Plus className="w-4 h-4" />
          </Button>
        }
        actions={
          <Button onClick={() => setCreateOpen(true)} className="hidden md:flex gap-2">
            <Plus className="w-4 h-4" /> New code
          </Button>
        }
      />

      {codesQuery.isLoading ? (
        <AdminPageBody>
          <div className="py-12 text-center text-textSecondary">Loading...</div>
        </AdminPageBody>
      ) : codesQuery.isError ? (
        <PageEmptyRegion variant="belowHeader">
          <EmptyState
            variant="error"
            title="Couldn't load promo codes"
            description="Something went wrong while fetching promo codes."
            action={<Button onClick={() => codesQuery.refetch()}>Retry</Button>}
          />
        </PageEmptyRegion>
      ) : codes.length === 0 ? (
        <PageEmptyRegion variant="belowHeader">
          <EmptyState
            variant="empty"
            icon={Ticket}
            title="No promo codes yet"
            description="Create a code to offer a first-cycle discount at checkout."
            action={<Button onClick={() => setCreateOpen(true)} className="gap-2"><Plus className="w-4 h-4" /> New Code</Button>}
          />
        </PageEmptyRegion>
      ) : (
      <AdminPageBody className="space-y-3">
            {codes.map((code) => (
              <div key={code._id} className="rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-text">{code.code}</span>
                      <button
                        type="button"
                        onClick={() => copyCode(code)}
                        className="rounded p-1 text-textSecondary transition-colors hover:text-text"
                        aria-label={`Copy ${code.code}`}
                      >
                        {copiedCodeId === code._id ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                      {lifecycleBadge(code)}
                      {code.tierRestriction && (
                        <Badge variant="secondary" size="sm">{code.tierRestriction === 'standard' ? 'Standard only' : 'Institution only'}</Badge>
                      )}
                      {code.duration === 'recurring' ? (
                        <Badge variant="secondary" size="sm">
                          {code.recurringCycleLimit ? `Recurring · ${code.recurringCycleLimit} cycles` : 'Recurring'}
                        </Badge>
                      ) : (
                        <Badge variant="default" size="sm">First cycle</Badge>
                      )}
                      {code.redemptionScope === 'single-institute' && (
                        <Badge variant="secondary" size="sm">One institute</Badge>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-textSecondary">
                      <span className="flex items-center gap-1"><Tag className="w-3 h-3" /> {formatDiscount(code)}</span>
                      <span className="flex items-center gap-1">
                        <Users className="w-3 h-3" /> {code.usedCount}{code.maxUses !== undefined ? ` / ${code.maxUses}` : ''} redeemed
                      </span>
                      {code.expiresAt && (
                        <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> Expires {new Date(code.expiresAt).toLocaleDateString('en-IN')}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                    <Button size="sm" variant="ghost" onClick={() => setRedemptionsTarget(code)}>
                      View redemptions
                    </Button>
                    {promoLifecycle(code) === 'open' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={patchMutation.isPending}
                        onClick={() => setCloseTarget(code)}
                      >
                        Close to new
                      </Button>
                    )}
                    {promoLifecycle(code) === 'closed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={patchMutation.isPending}
                        onClick={() => patchMutation.mutate({ id: code._id, closedToNew: false })}
                      >
                        Reopen
                      </Button>
                    )}
                    {promoLifecycle(code) === 'revoked' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={patchMutation.isPending}
                        onClick={() => setReopenTarget(code)}
                      >
                        Reopen
                      </Button>
                    )}
                    {promoLifecycle(code) !== 'revoked' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={patchMutation.isPending}
                        onClick={() => setRevokeTarget(code)}
                        className="text-textSecondary hover:text-error"
                      >
                        Revoke
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteTarget(code)}
                      disabled={deleteMutation.isPending}
                      className="text-textSecondary hover:text-error"
                      aria-label={`Delete ${code.code}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
      </AdminPageBody>
      )}

      <CreatePromoCodeModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <RedemptionsModal code={redemptionsTarget} onClose={() => setRedemptionsTarget(null)} />
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Delete promo code"
        description={deleteTarget ? `Delete "${deleteTarget.code}"? This cannot be undone. Codes with successful redemptions cannot be deleted.` : ''}
        confirmText="Delete"
        destructive
        onConfirm={() => { if (deleteTarget) deleteMutation.mutate(deleteTarget._id); }}
      />
      <ConfirmDialog
        open={!!closeTarget}
        onOpenChange={(open) => { if (!open) setCloseTarget(null); }}
        title="Close to new customers"
        description={closeTarget ? `"${closeTarget.code}" will stop working at new checkouts. Institutes already subscribed keep the discount until you revoke it or their cycle limit ends.` : ''}
        confirmText="Close to new"
        onConfirm={() => { if (closeTarget) patchMutation.mutate({ id: closeTarget._id, closedToNew: true }); }}
      />
      <ConfirmDialog
        open={!!revokeTarget}
        onOpenChange={(open) => { if (!open) setRevokeTarget(null); }}
        title="Revoke promo code"
        description={revokeTarget ? `"${revokeTarget.code}" will stop working for new checkouts. Unpaid checkouts using it will be cancelled. Institutes already subscribed lose the discount from their next billing cycle. Reopening later will not put those discounts back.` : ''}
        confirmText="Revoke"
        destructive
        onConfirm={() => { if (revokeTarget) patchMutation.mutate({ id: revokeTarget._id, active: false }); }}
      />
      <ConfirmDialog
        open={!!reopenTarget}
        onOpenChange={(open) => { if (!open) setReopenTarget(null); }}
        title="Reopen promo code"
        description={reopenTarget ? `"${reopenTarget.code}" will work at new checkouts again. Institutes that already lost the discount stay at full price.` : ''}
        confirmText="Reopen"
        onConfirm={() => { if (reopenTarget) patchMutation.mutate({ id: reopenTarget._id, active: true, closedToNew: false }); }}
      />
    </PageRoot>
  );
}

function CreatePromoCodeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'flat'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [tierRestriction, setTierRestriction] = useState<'any' | 'standard' | 'institution'>('any');
  const [duration, setDuration] = useState<'first-cycle' | 'recurring'>('first-cycle');
  const [redemptionScope, setRedemptionScope] = useState<'open' | 'single-institute'>('open');
  const [recurringCycleLimit, setRecurringCycleLimit] = useState('');

  const reset = () => {
    setCode(''); setDiscountType('percent'); setDiscountValue(''); setMaxUses(''); setExpiresAt(''); setTierRestriction('any');
    setDuration('first-cycle'); setRedemptionScope('open'); setRecurringCycleLimit('');
  };

  const createMutation = useApiMutation<{ promoCode: PromoCodeRow }, Record<string, unknown>>(
    (payload) => api.post('/promo-codes', payload),
    {
      successMessage: 'Promo code created',
      invalidates: [queryKeys.admin.promoCodes()],
      onSuccess: () => { reset(); onClose(); },
    }
  );

  const value = Number(discountValue);
  const valid = code.trim().length > 0 && discountValue !== '' && value > 0 && (discountType === 'flat' || value <= 100);

  const submit = () => {
    createMutation.mutate({
      code: code.trim(),
      discountType,
      discountValue: value,
      maxUses: redemptionScope === 'single-institute' ? undefined : (maxUses ? Number(maxUses) : undefined),
      expiresAt: expiresAt || undefined,
      tierRestriction: tierRestriction === 'any' ? undefined : tierRestriction,
      duration,
      redemptionScope,
      recurringCycleLimit: duration === 'recurring' && recurringCycleLimit ? Number(recurringCycleLimit) : undefined,
    });
  };

  return (
    <Modal isOpen={open} onClose={() => { reset(); onClose(); }} title="New promo code" size="md">
      <div className="space-y-4">
        <div>
          <Label className="mb-1 block">Code</Label>
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. LAUNCH20" autoFocus className="font-mono" maxLength={40} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="mb-1 block">Discount type</Label>
            <Select value={discountType} onValueChange={(v) => setDiscountType(v as 'percent' | 'flat')}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="percent">Percent</SelectItem>
                <SelectItem value="flat">Flat (₹)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="mb-1 block">{discountType === 'percent' ? 'Percent off' : 'Rupees off'}</Label>
            <div className="relative">
              {discountType === 'flat' && <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-textSecondary" />}
              <Input
                type="number" min="1" max={discountType === 'percent' ? '100' : undefined}
                value={discountValue} onChange={(e) => setDiscountValue(e.target.value)}
                placeholder={discountType === 'percent' ? 'e.g. 20' : 'e.g. 5000'}
                className={discountType === 'flat' ? 'pl-8' : undefined}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="mb-1 block">Max uses <span className="text-textSecondary font-normal">(optional)</span></Label>
            <Input
              type="number"
              min="1"
              value={redemptionScope === 'single-institute' ? '1' : maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Unlimited"
              disabled={redemptionScope === 'single-institute'}
            />
          </div>
          <div>
            <Label className="mb-1 block">Redeem by <span className="text-textSecondary font-normal">(optional)</span></Label>
            <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </div>
        </div>

        <div>
          <Label className="mb-1 block">Who can redeem</Label>
          <Select value={redemptionScope} onValueChange={(v) => setRedemptionScope(v as typeof redemptionScope)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Anyone with the code</SelectItem>
              <SelectItem value="single-institute">One institute only</SelectItem>
            </SelectContent>
          </Select>
          <p className="mt-1.5 text-xs text-textSecondary">
            {redemptionScope === 'single-institute'
              ? 'The first institute that starts checkout with this code locks it — even if they never pay. Anyone else who types it will see an invalid-code error.'
              : 'Anyone can apply it until max uses or the redeem-by date. Use this for a public onboarding offer.'}
          </p>
        </div>

        <div>
          <Label className="mb-1 block">Applies to</Label>
          <Select value={duration} onValueChange={(v) => setDuration(v as typeof duration)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="first-cycle">First billing cycle only</SelectItem>
              <SelectItem value="recurring">Every billing cycle</SelectItem>
            </SelectContent>
          </Select>
          {duration === 'recurring' ? (
            <div className="mt-3">
              <Label className="mb-1 block">Discounted cycles <span className="text-textSecondary font-normal">(optional)</span></Label>
              <Input
                type="number"
                min="1"
                max="1200"
                value={recurringCycleLimit}
                onChange={(e) => setRecurringCycleLimit(e.target.value)}
                placeholder="No limit — until you deactivate"
              />
              <p className="mt-1.5 text-xs text-textSecondary">
                Example: 12 = one year of monthly discount after they subscribe. Leave empty to keep discounting until you close or revoke the code. Close to new stops future checkouts; current subscribers keep the discount. Revoke also ends the discount for them from their next cycle.
              </p>
            </div>
          ) : (
            <p className="mt-1.5 text-xs text-textSecondary">Cycle 2 onward is billed at full price. This is the safe default.</p>
          )}
        </div>

        <div>
          <Label className="mb-1 block">Tier restriction</Label>
          <Select value={tierRestriction} onValueChange={(v) => setTierRestriction(v as typeof tierRestriction)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Either tier</SelectItem>
              <SelectItem value="standard">Standard only</SelectItem>
              <SelectItem value="institution">Institution only</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <p className="text-xs text-textSecondary">
          The redeem-by date only stops new checkouts. It does not cut off a recurring discount already on a subscription — use discounted-cycle limit or revoke for that.
        </p>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => { reset(); onClose(); }}>Cancel</Button>
          <Button disabled={!valid || createMutation.isPending} onClick={submit} className="gap-2">
            {createMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Create code
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function RedemptionsModal({ code, onClose }: { code: PromoCodeRow | null; onClose: () => void }) {
  const redemptionsQuery = useApiQuery<{ redemptions: Redemption[] }>(
    queryKeys.admin.promoCodeRedemptions(code?._id ?? ''),
    () => api.get(`/promo-codes/${code!._id}/redemptions`),
    { enabled: !!code }
  );
  const redemptions = redemptionsQuery.data?.redemptions ?? [];

  return (
    <Modal isOpen={!!code} onClose={onClose} title={code ? `Redemptions — ${code.code}` : undefined} size="md">
      {redemptionsQuery.isLoading ? (
        <div className="py-8 text-center text-textSecondary text-sm">Loading...</div>
      ) : redemptions.length === 0 ? (
        <EmptyState variant="empty" size="sm" title="No redemptions yet" description="This code hasn't been used in a successful payment yet." />
      ) : (
        <div className="space-y-2">
          {redemptions.map((r, i) => (
            <div key={`${r.instituteId}-${i}`} className="flex items-center justify-between rounded-lg border border-border bg-surfaceAlt px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-semibold text-text truncate">{r.instituteName}</p>
                <p className="text-xs text-textSecondary">{new Date(r.timestamp).toLocaleDateString('en-IN')}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-semibold text-text">{formatRupees(r.total)}</p>
                <p className="text-xs text-success">−{formatRupees(r.discountAmount)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
