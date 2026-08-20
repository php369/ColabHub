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
  /** Optional — a distinct field from city so a town's postal district (e.g. Unjha's PIN
   * resolves to Mahesana district) never gets conflated with the town itself. Never autofilled. */
  district?: string;
  state: string;
  pin: string;
  country: string;
}

interface AddressLookupResult {
  found: boolean;
  state?: string;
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
 * state, so a free-typed state is a real correctness risk, not cosmetic). Line 1/2, City, and the
 * optional District are always manual — a postal code's "district" often doesn't match the actual
 * town (e.g. Unjha resolves to Mahesana district though it's a distinct town), so autofilling city
 * from it would be wrong more often than it'd be right. State is never manually typed at all — it
 * only ever holds a value the postal-code lookup verified (India via postalpincode.in, everywhere
 * else via Zippopotam.us; see apps/api/src/services/addressLookupService.ts), and the field stays
 * disabled the whole time. Editing the PIN clears State immediately and re-triggers a lookup, so a
 * bad/unrecognized code just leaves State blank — required-field validation on submit is what
 * actually gates progress on a successful verification, deliberately with no manual fallback.
 */
export function SmartAddressForm({ value, onChange, onBlurField, errors }: SmartAddressFormProps) {
  const [status, setStatus] = useState<LookupStatus>('idle');
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const requestIdRef = useRef(0);
  // The debounced lookup fires after the user may have edited other fields — read the freshest
  // value through a ref instead of closing over a stale one from when the effect was scheduled.
  const valueRef = useRef(value);
  valueRef.current = value;

  const isIndia = value.country === 'India' || !value.country;

  useEffect(() => {
    setStatus('idle');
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
          onChange({ ...valueRef.current, state: result.state });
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
        onChange={(name) => onChange({ ...value, country: name, pin: '', state: '' })}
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

      <div className="grid grid-cols-2 gap-3">
        <FloatingInput
          label="City / Town"
          value={value.city}
          onChange={(e) => set('city', e.target.value)}
          onBlur={() => onBlurField?.('city')}
          error={errors?.city}
        />
        <FloatingInput
          label="District (optional)"
          value={value.district ?? ''}
          onChange={(e) => set('district', e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FloatingInput
          label={isIndia ? 'PIN code' : 'Postal / ZIP code'}
          value={value.pin}
          onChange={(e) => onChange({
            ...value,
            pin: isIndia ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.slice(0, 12),
            state: '',
          })}
          onBlur={() => onBlurField?.('pin')}
          error={errors?.pin}
          inputMode={isIndia ? 'numeric' : 'text'}
        />
        <FloatingInput
          label="State"
          value={value.state}
          onChange={() => {}}
          error={errors?.state}
          disabled
          readOnly
          className="opacity-70"
        />
      </div>

      <LookupStatusRow status={status} isIndia={isIndia} />
    </div>
  );
}

function LookupStatusRow({ status, isIndia }: { status: LookupStatus; isIndia: boolean }) {
  if (status === 'loading') {
    return (
      <p className="flex items-center gap-1.5 pl-1 text-[12px] text-[#A8A094]">
        <Loader2 className="h-3 w-3 animate-spin" /> Looking up {isIndia ? 'PIN code' : 'postal code'}…
      </p>
    );
  }
  if (status === 'verified') {
    return (
      <p className="flex items-center gap-1.5 pl-1 text-[12px] font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" /> State verified from {isIndia ? 'PIN code' : 'postal code'}.
      </p>
    );
  }
  if (status === 'unverified') {
    return (
      <p className="flex items-center gap-1.5 pl-1 text-[12px] text-[#9E4C2C]">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Couldn&apos;t verify that {isIndia ? 'PIN code' : 'postal code'} — double-check it and try again.
      </p>
    );
  }
  return null;
}
