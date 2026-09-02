import { useMemo, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { FieldError, GroupLabel } from '../../../components/modals/onboarding/fields';
import { COUNTRY_CALLING_CODES } from './countryCallingCodes';

interface CountryCodeComboboxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
}

/** Searchable country-calling-code picker — same shape as TimezoneCombobox,
 * built on the existing Radix Popover rather than a free-text field, so the
 * stored value is always a well-formed "+N" dial code instead of whatever a
 * user happens to type. */
export function CountryCodeCombobox({ label, value, onChange, onBlur, error }: CountryCodeComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(
    () => COUNTRY_CALLING_CODES.find((c) => c.dial === value),
    [value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRY_CALLING_CODES;
    return COUNTRY_CALLING_CODES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.dial.includes(q)
    );
  }, [query]);

  return (
    <div>
      <GroupLabel>{label}</GroupLabel>
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setQuery('');
          else onBlur?.();
        }}
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            onBlur={() => { if (!open) onBlur?.(); }}
            className={cn(
              'flex h-14 w-full items-center justify-between rounded-xl bg-[#F3EFE8] px-4 text-left text-[15px] font-medium text-[#2E2A26] outline-none transition-colors hover:bg-[#EFE9DF]',
              error && 'ring-1 ring-inset ring-[#D26A55]'
            )}
          >
            <span className="min-w-0 truncate">{selected ? `${selected.name} (${selected.dial})` : value || 'Select a country'}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-[#A8A094]" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            className="z-[200] w-[--radix-popover-trigger-width] overflow-hidden rounded-xl border border-[#E7E0D4] bg-white shadow-lg"
          >
            <div className="flex items-center gap-2 border-b border-[#E7E0D4] px-3 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#A8A094]" />
              <input
                autoFocus
                autoComplete="off"
                data-1p-ignore=""
                data-lpignore="true"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search country or code"
                className="h-6 w-full bg-transparent text-sm outline-none placeholder:text-[#A8A094]"
              />
            </div>
            <div data-lenis-prevent className="max-h-64 overflow-y-auto py-1">
              {filtered.length === 0 && (
                <p className="px-3 py-3 text-sm text-[#A8A094]">No match</p>
              )}
              {filtered.map((c) => (
                <button
                  key={`${c.name}-${c.dial}`}
                  type="button"
                  onClick={() => { onChange(c.dial); setOpen(false); }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-[#2E2A26] hover:bg-[#F3EFE8]"
                >
                  <span className="truncate">{c.name} <span className="text-[#A8A094]">{c.dial}</span></span>
                  {c.dial === value && <Check className="h-3.5 w-3.5 shrink-0 text-[#B85C38]" />}
                </button>
              ))}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <FieldError message={error} />
    </div>
  );
}
