import { useEffect, useState, type ReactNode } from 'react';
import { Building2, Loader2, User as UserIcon } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface BillingAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pin: string;
  country?: string;
}

export interface BillingDetailsSnapshot {
  billToUniversity?: boolean;
  legalName?: string;
  gstin?: string;
  billingAddress?: BillingAddress;
  payerAddress?: BillingAddress;
}

interface BillingDetailsEditModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: BillingDetailsSnapshot;
  onSave: (payload: {
    billToUniversity: boolean;
    legalName?: string;
    gstin?: string;
    billingAddress?: BillingAddress;
    payerAddress?: BillingAddress;
  }) => Promise<void>;
  isSaving?: boolean;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

function emptyAddress(): BillingAddress {
  return { line1: '', line2: '', city: '', state: '', pin: '', country: 'India' };
}

export function BillingDetailsEditModal({
  open,
  onOpenChange,
  snapshot,
  onSave,
  isSaving = false,
}: BillingDetailsEditModalProps) {
  const [billToUniversity, setBillToUniversity] = useState(false);
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [billingAddress, setBillingAddress] = useState<BillingAddress>(emptyAddress());
  const [payerAddress, setPayerAddress] = useState<BillingAddress>(emptyAddress());
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setBillToUniversity(!!snapshot.billToUniversity);
    setLegalName(snapshot.legalName ?? '');
    setGstin(snapshot.gstin ?? '');
    setBillingAddress(snapshot.billingAddress ?? emptyAddress());
    setPayerAddress(snapshot.payerAddress ?? emptyAddress());
    setFormErrors({});
  }, [open, snapshot]);

  const handleSave = async () => {
    const errors: Record<string, string> = {};
    if (billToUniversity) {
      if (!legalName.trim()) errors.legalName = 'Required';
      if (!GSTIN_REGEX.test(gstin.trim())) errors.gstin = 'Enter a valid 15-character GSTIN';
      if (!billingAddress.line1.trim()) errors.line1 = 'Required';
      if (!billingAddress.city.trim()) errors.city = 'Required';
      if (!billingAddress.state.trim()) errors.state = 'Required';
      if (!billingAddress.pin.trim()) errors.pin = 'Required';
      if (!billingAddress.country?.trim()) errors.country = 'Required';
    } else {
      if (!payerAddress.line1.trim()) errors.pLine1 = 'Required';
      if (!payerAddress.city.trim()) errors.pCity = 'Required';
      if (!payerAddress.state.trim()) errors.pState = 'Required';
      if (!payerAddress.pin.trim()) errors.pPin = 'Required';
      if (!payerAddress.country?.trim()) errors.pCountry = 'Required';
    }
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    await onSave({
      billToUniversity,
      ...(billToUniversity
        ? { legalName: legalName.trim(), gstin: gstin.trim().toUpperCase(), billingAddress }
        : { payerAddress }),
    });
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && isSaving) return;
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-w-md gap-0 overflow-hidden rounded-xl border-[#E7E0D4] bg-white p-0 shadow-[0_24px_48px_-12px_rgba(46,42,38,0.18)] sm:max-w-md"
        data-lenis-prevent
      >
        <DialogHeader className="space-y-1 border-b border-[#F0EBE3] px-5 py-4 text-left sm:px-6">
          <DialogTitle className="font-heading text-[1.05rem] font-semibold tracking-tight text-[#2E2A26]">
            Update billing information
          </DialogTitle>
          <DialogDescription className="text-[13px] leading-relaxed text-[#7A736A]">
            Used on invoices and tax documents. Changes apply to future invoices.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-y-contain px-5 py-4 sm:px-6">
          <div
            role="radiogroup"
            aria-label="Bill to"
            className="inline-flex w-full rounded-lg border border-[#E7E0D4] bg-[#FAF7F2] p-0.5"
          >
            <BillToOption
              selected={billToUniversity}
              onSelect={() => setBillToUniversity(true)}
              icon={<Building2 className="h-3.5 w-3.5" />}
              label="University"
            />
            <BillToOption
              selected={!billToUniversity}
              onSelect={() => setBillToUniversity(false)}
              icon={<UserIcon className="h-3.5 w-3.5" />}
              label="Individual"
            />
          </div>

          {billToUniversity ? (
            <div className="mt-4 space-y-3">
              <Field
                label="University legal name"
                value={legalName}
                onChange={setLegalName}
                error={formErrors.legalName}
                autoFocus
              />
              <Field
                label="GSTIN"
                value={gstin}
                onChange={(v) => setGstin(v.toUpperCase())}
                error={formErrors.gstin}
                placeholder="22AAAAA0000A1Z5"
                mono
              />
              <AddressFields
                address={billingAddress}
                onChange={setBillingAddress}
                errors={formErrors}
                prefix=""
              />
            </div>
          ) : (
            <div className="mt-4">
              <AddressFields
                address={payerAddress}
                onChange={setPayerAddress}
                errors={formErrors}
                prefix="p"
                autoFocusFirst
              />
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 border-t border-[#F0EBE3] bg-[#FAF7F2]/60 px-5 py-3.5 sm:px-6 sm:py-4">
          <button
            type="button"
            onClick={() => handleOpenChange(false)}
            disabled={isSaving}
            className="h-9 rounded-md px-3.5 text-[13px] font-medium text-[#5B5449] transition-colors hover:bg-[#F3EDE2] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#2E2A26] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#1E1B18] disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Save changes
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BillToOption({
  selected,
  onSelect,
  icon,
  label,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[13px] font-medium transition-all ${
        selected
          ? 'bg-white text-[#2E2A26] shadow-sm'
          : 'text-[#7A736A] hover:text-[#5B5449]'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  placeholder,
  mono,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  placeholder?: string;
  mono?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div>
      <label className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#A8A094]">
        {label}
      </label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={`mt-1.5 h-9 w-full rounded-md border bg-white px-2.5 text-[13px] text-[#2E2A26] placeholder:text-[#C4BDB3] focus:border-[#B85C38]/40 focus:outline-none focus:ring-2 focus:ring-[#B85C38]/15 ${
          mono ? 'font-mono tracking-wide' : ''
        } ${error ? 'border-[#BE4D3A]' : 'border-[#E7E0D4]'}`}
      />
      {error && <p className="mt-1 text-[11px] text-[#BE4D3A]">{error}</p>}
    </div>
  );
}

function AddressFields({
  address,
  onChange,
  errors,
  prefix,
  autoFocusFirst,
}: {
  address: BillingAddress;
  onChange: (a: BillingAddress) => void;
  errors: Record<string, string>;
  prefix: string;
  autoFocusFirst?: boolean;
}) {
  return (
    <div className="space-y-3">
      <Field
        label="Address line 1"
        value={address.line1}
        onChange={(v) => onChange({ ...address, line1: v })}
        error={errors[`${prefix}Line1`] ?? errors.line1}
        autoFocus={autoFocusFirst}
      />
      <Field
        label="Address line 2"
        value={address.line2 ?? ''}
        onChange={(v) => onChange({ ...address, line2: v })}
        placeholder="Optional"
      />
      <div className="grid grid-cols-2 gap-2.5">
        <Field
          label="City"
          value={address.city}
          onChange={(v) => onChange({ ...address, city: v })}
          error={errors[`${prefix}City`] ?? errors.city}
        />
        <Field
          label="State"
          value={address.state}
          onChange={(v) => onChange({ ...address, state: v })}
          error={errors[`${prefix}State`] ?? errors.state}
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2.5">
        <Field
          label="PIN"
          value={address.pin}
          onChange={(v) => onChange({ ...address, pin: v })}
          error={errors[`${prefix}Pin`] ?? errors.pin}
        />
        <Field
          label="Country"
          value={address.country ?? ''}
          onChange={(v) => onChange({ ...address, country: v })}
          error={errors[`${prefix}Country`] ?? errors.country}
        />
      </div>
    </div>
  );
}
