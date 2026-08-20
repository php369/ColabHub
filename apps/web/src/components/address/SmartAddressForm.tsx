import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import { api } from '../../utils/api';
import { FloatingInput } from '../modals/onboarding/fields';
import { CountrySelect } from './CountrySelect';
import { getCountryCode } from '../../data/countries';

export interface SmartAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pin: string;
  country: string;
}

interface AddressLookupResult {
  found: boolean;
  state?: string;
  city?: string;
}

type LookupStatus = 'idle' | 'loading' | 'verified' | 'unverified';

interface SmartAddressFormProps {
  value: SmartAddress;
  onChange: (next: SmartAddress) => void;
  onBlurField?: (field: keyof SmartAddress) => void;
  errors?: Partial<Record<keyof SmartAddress, string>>;
}

/**
 * Robust address entry for onboarding + billing (MD12: tax is computed off the addressee's
 * state, so a free-typed city/state is a real correctness risk, not cosmetic). Line 1/2 stay
 * manual — no API can supply exact building/street detail. City + state are resolved from the
 * postal code instead: India via postalpincode.in, everywhere else via Zippopotam.us (see
 * apps/api/src/services/addressLookupService.ts). Any lookup failure (bad code, third-party
 * outage) falls back to manual entry rather than blocking the form — an "Edit manually" link
 * also lets someone override a verified result if the API got a locality name wrong.
 */
export function SmartAddressForm({ value, onChange, onBlurField, errors }: SmartAddressFormProps) {
  const [status, setStatus] = useState<LookupStatus>('idle');
  const [manualOverride, setManualOverride] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const requestIdRef = useRef(0);
  // The debounced lookup fires after the user may have edited line1/line2 — read the freshest
  // value through a ref instead of closing over a stale one from when the effect was scheduled.
  const valueRef = useRef(value);
  valueRef.current = value;

  const isIndia = value.country === 'India' || !value.country;
  const locked = status === 'verified' && !manualOverride;

  useEffect(() => {
    setStatus('idle');
    setManualOverride(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const code = isIndia ? 'IN' : getCountryCode(value.country);
    const postcode = value.pin.trim();
    const readyToLookup = isIndia ? /^\d{6}$/.test(postcode) : postcode.length >= 3 && !!code;
    if (!readyToLookup) return;

    const myRequestId = ++requestIdRef.current;
    setStatus('loading');
    debounceRef.current = setTimeout(async () => {
      try {
        const res = isIndia
          ? await api.get<AddressLookupResult>(`/public/address-lookup/in/${postcode}`)
          : await api.get<AddressLookupResult>('/public/address-lookup/intl', { country: code, postcode });
        if (requestIdRef.current !== myRequestId) return;
        const result = res.data;
        if (result?.found && result.state) {
          setStatus('verified');
          onChange({ ...valueRef.current, state: result.state, city: result.city ?? valueRef.current.city });
        } else {
          setStatus('unverified');
        }
      } catch {
        if (requestIdRef.current === myRequestId) setStatus('unverified');
      }
    }, 500);

    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.pin, value.country]);

  const set = <K extends keyof SmartAddress>(key: K, v: SmartAddress[K]) => onChange({ ...value, [key]: v });

  return (
    <div className="space-y-3">
      <CountrySelect
        label="Country"
        value={value.country || 'India'}
        onChange={(name) => onChange({ ...value, country: name, pin: '', city: '', state: '' })}
        onBlur={() => onBlurField?.('country')}
        error={errors?.country}
      />
      <FloatingInput
        label="Address line 1"
        value={value.line1}
        onChange={(e) => set('line1', e.target.value)}
        onBlur={() => onBlurField?.('line1')}
        error={errors?.line1}
      />
      <FloatingInput
        label="Address line 2 (optional)"
        value={value.line2 ?? ''}
        onChange={(e) => set('line2', e.target.value)}
      />
      <FloatingInput
        label={isIndia ? 'PIN code' : 'Postal / ZIP code'}
        value={value.pin}
        onChange={(e) => set('pin', isIndia ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.slice(0, 12))}
        onBlur={() => onBlurField?.('pin')}
        error={errors?.pin}
        inputMode={isIndia ? 'numeric' : 'text'}
      />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <FloatingInput
            label="City / District"
            value={value.city}
            onChange={(e) => set('city', e.target.value)}
            onBlur={() => onBlurField?.('city')}
            error={errors?.city}
            disabled={locked}
            className={locked ? 'opacity-70' : undefined}
          />
        </div>
        <div>
          <FloatingInput
            label="State"
            value={value.state}
            onChange={(e) => set('state', e.target.value)}
            onBlur={() => onBlurField?.('state')}
            error={errors?.state}
            disabled={locked}
            className={locked ? 'opacity-70' : undefined}
          />
        </div>
      </div>

      <LookupStatusRow status={status} locked={locked} onEditManually={() => setManualOverride(true)} isIndia={isIndia} />
    </div>
  );
}

function LookupStatusRow({
  status, locked, onEditManually, isIndia,
}: {
  status: LookupStatus;
  locked: boolean;
  onEditManually: () => void;
  isIndia: boolean;
}) {
  if (status === 'loading') {
    return (
      <p className="flex items-center gap-1.5 pl-1 text-[12px] text-[#A8A094]">
        <Loader2 className="h-3 w-3 animate-spin" /> Looking up {isIndia ? 'PIN code' : 'postal code'}…
      </p>
    );
  }
  if (status === 'verified') {
    return (
      <div className="flex items-center justify-between gap-2 pl-1">
        <p className="flex items-center gap-1.5 text-[12px] font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" /> City and state verified from {isIndia ? 'PIN code' : 'postal code'}.
        </p>
        {locked && (
          <button type="button" onClick={onEditManually} className="text-[12px] font-medium text-[#7A736A] underline-offset-2 hover:text-[#2E2A26] hover:underline">
            Edit manually
          </button>
        )}
      </div>
    );
  }
  if (status === 'unverified') {
    return (
      <p className="flex items-center gap-1.5 pl-1 text-[12px] text-[#9E4C2C]">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Couldn&apos;t verify that {isIndia ? 'PIN code' : 'postal code'} — double-check city and state below.
      </p>
    );
  }
  return null;
}
