import { useMemo, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { FieldError, GroupLabel } from '../../../components/modals/onboarding/fields';

const ALL_TIMEZONES: string[] = (() => {
  try {
    // Intl.supportedValuesOf is ES2022 — not in this project's current lib target.
    return (Intl as unknown as { supportedValuesOf(key: 'timeZone'): string[] }).supportedValuesOf('timeZone');
  } catch {
    // Very old runtimes without Intl.supportedValuesOf — a short fallback keeps the field usable.
    return ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'UTC'];
  }
})();

interface TimezoneComboboxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
}

/** Searchable IANA timezone picker — no full list existed anywhere in the codebase before this,
 * only a short 9-item hardcoded sample elsewhere. Built on the existing Radix Popover (no new
 * dependency) rather than a full combobox library, since filtering a flat list is all this needs. */
export function TimezoneCombobox({ label, value, onChange, onBlur, error }: TimezoneComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ALL_TIMEZONES.filter((tz) => tz.toLowerCase().includes(q)) : ALL_TIMEZONES;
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
            <span className="min-w-0 truncate">{value || 'Select a timezone'}</span>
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
                placeholder="Search timezones"
                className="h-6 w-full bg-transparent text-sm outline-none placeholder:text-[#A8A094]"
              />
            </div>
            <div data-lenis-prevent className="max-h-64 overflow-y-auto py-1">
              {filtered.length === 0 && (
                <p className="px-3 py-3 text-sm text-[#A8A094]">No match</p>
              )}
              {filtered.map((tz) => (
                <button
                  key={tz}
                  type="button"
                  onClick={() => { onChange(tz); setOpen(false); }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-[#2E2A26] hover:bg-[#F3EFE8]"
                >
                  <span className="truncate">{tz}</span>
                  {tz === value && <Check className="h-3.5 w-3.5 shrink-0 text-[#B85C38]" />}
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
