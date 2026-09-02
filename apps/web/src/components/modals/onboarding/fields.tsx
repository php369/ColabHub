import { useEffect, useMemo, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { AlertCircle, CalendarDays, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../../ui/select';

import { FUNNEL_INK } from '../../../utils/funnelTheme';

/**
 * SVG stroke/fill palette for funnel illustrations — mirrors FUNNEL_INK.
 * Tailwind classes in funnel surfaces stay literal (JIT); use INK in SVG only.
 */
export const INK = {
    terra: FUNNEL_INK.terra,
    terraDeep: FUNNEL_INK.terraDeep,
    charcoal: FUNNEL_INK.charcoal,
    sub: FUNNEL_INK.sub,
    faint: FUNNEL_INK.faint,
    cream: FUNNEL_INK.cream,
    navy: FUNNEL_INK.navy,
    teal: FUNNEL_INK.teal,
    tealLight: FUNNEL_INK.tealLight,
};

export function FieldError({ message, className }: { message?: string; className?: string }) {
    if (!message) return null;
    return (
        <p className={cn('mt-1.5 flex items-center gap-1 text-xs font-semibold text-[#BE4D3A]', className)}>
            <AlertCircle className="h-3 w-3 shrink-0" /> {message}
        </p>
    );
}

/** Small overline label for pill groups and non-floating fields. */
export function GroupLabel({ children }: { children: React.ReactNode }) {
    return (
        <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#7A736A]">
            {children}
        </p>
    );
}

const FLOAT_LABEL =
    'pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-medium text-[#A8A094] transition-all duration-150 ease-out ' +
    'peer-[:not(:placeholder-shown)]:top-[9px] peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[10.5px] peer-[:not(:placeholder-shown)]:font-bold peer-[:not(:placeholder-shown)]:uppercase peer-[:not(:placeholder-shown)]:tracking-[0.08em] peer-[:not(:placeholder-shown)]:text-[#7A736A] ' +
    'peer-focus:top-[9px] peer-focus:translate-y-0 peer-focus:text-[10.5px] peer-focus:font-bold peer-focus:uppercase peer-focus:tracking-[0.08em] peer-focus:text-[#B85C38]';

interface FloatingInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix' | 'placeholder'> {
    label: string;
    error?: string;
    /** Static prefix (e.g. "AP") that fades in once the field is focused or filled. */
    prefix?: string;
}

/**
 * "Soft box" floating-label input: warm surface, no border; the label rests as
 * the placeholder and floats up on focus/fill while a terracotta underline draws in.
 */
export function FloatingInput({ label, error, prefix, className, ...props }: FloatingInputProps) {
    return (
        <div>
            <div className="relative">
                <input
                    {...props}
                    autoComplete={props.autoComplete ?? 'off'}
                    autoCorrect={props.autoCorrect ?? 'off'}
                    autoCapitalize={props.autoCapitalize ?? 'off'}
                    data-1p-ignore=""
                    data-lpignore="true"
                    data-form-type="other"
                    placeholder=" "
                    className={cn(
                        'peer h-14 w-full rounded-xl border-0 bg-[#F3EFE8] px-4 pb-1.5 pt-5 text-base font-medium text-[#2E2A26] outline-none transition-colors focus:bg-[#EFE9DF] sm:text-[15px]',
                        prefix && 'pl-12',
                        className
                    )}
                />
                {prefix && (
                    <span className="pointer-events-none absolute bottom-[11px] left-4 select-none text-[15px] font-bold text-[#B85C38] opacity-0 transition-opacity duration-150 peer-focus:opacity-100 peer-[:not(:placeholder-shown)]:opacity-100">
                        {prefix}
                    </span>
                )}
                <label className={FLOAT_LABEL}>{label}</label>
                <span
                    className={cn(
                        'pointer-events-none absolute inset-x-3 bottom-0 h-[2px] origin-left scale-x-0 rounded-full bg-[#B85C38] transition-transform duration-200 ease-out peer-focus:scale-x-100',
                        error && 'scale-x-100 bg-[#D26A55]'
                    )}
                />
            </div>
            <FieldError message={error} />
        </div>
    );
}

export function FloatingSelect({
    label,
    value,
    onValueChange,
    options,
    error,
}: {
    label: string;
    value: string;
    onValueChange: (v: string) => void;
    options: readonly string[];
    error?: string;
}) {
    return (
        <div>
            <div className="relative">
                <Select value={value} onValueChange={onValueChange}>
                    <SelectTrigger
                        className={cn(
                            'h-14 w-full rounded-xl border-0 bg-[#F3EFE8] px-4 pb-1.5 pt-5 text-left text-base font-medium text-[#2E2A26] shadow-none transition-colors focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:bg-[#EFE9DF] sm:text-[15px]'
                        )}
                    >
                        <SelectValue placeholder=" " />
                    </SelectTrigger>
                    <SelectContent className="z-[9999] rounded-xl border-[#E7E0D4] bg-white text-[#2E2A26]">
                        {options.map((o) => (
                            <SelectItem key={o} value={o}>{o}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <label
                    className={cn(
                        'pointer-events-none absolute left-4 transition-all duration-150 ease-out',
                        value
                            ? 'top-[9px] text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#7A736A]'
                            : 'top-1/2 -translate-y-1/2 text-[15px] font-medium text-[#A8A094]'
                    )}
                >
                    {label}
                </label>
                <span
                    className={cn(
                        'pointer-events-none absolute inset-x-3 bottom-0 h-[2px] origin-left scale-x-0 rounded-full bg-[#D26A55] transition-transform duration-200',
                        error && 'scale-x-100'
                    )}
                />
            </div>
            <FieldError message={error} />
        </div>
    );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const pad2 = (n: number) => String(n).padStart(2, '0');

const isoToText = (iso: string | null | undefined): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/**
 * Floating-label date field matching the FloatingInput anatomy exactly:
 * - Masked typing — digits flow into dd/mm/yyyy (e.g. "08122003" → 08/12/2003)
 * - Calendar popover with month + year dropdowns for direct navigation
 * - Emits ISO `yyyy-mm-ddT00:00:00` (or null while incomplete/invalid)
 * - Past dates only (up to today), back to `minYear`
 */
export function FloatingDateField({
    label,
    value,
    onChange,
    error,
    minYear = 1950,
}: {
    label: string;
    value: string | null;
    onChange: (iso: string | null) => void;
    error?: string;
    minYear?: number;
}) {
    const today = useMemo(() => {
        const t = new Date();
        t.setHours(23, 59, 59, 999);
        return t;
    }, []);
    const [text, setText] = useState(() => isoToText(value));
    const [localError, setLocalError] = useState<string>();
    const [open, setOpen] = useState(false);
    const selected = value ? new Date(value) : null;
    const [view, setView] = useState(() => {
        const base = selected && !Number.isNaN(selected.getTime()) ? selected : new Date();
        return { month: base.getMonth(), year: base.getFullYear() };
    });

    // External updates (e.g. a restored draft) — sync only complete values so
    // partial typing is never clobbered.
    useEffect(() => {
        const t = isoToText(value);
        if (t && t !== text) setText(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    const commit = (day: number, month: number, year: number) => {
        setLocalError(undefined);
        setView({ month: month - 1, year });
        onChange(`${year}-${pad2(month)}-${pad2(day)}T00:00:00`);
    };

    const handleText = (raw: string) => {
        const digits = raw.replace(/\D/g, '').slice(0, 8);
        setText(
            digits.length > 4
                ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
                : digits.length > 2
                    ? `${digits.slice(0, 2)}/${digits.slice(2)}`
                    : digits
        );
        if (digits.length === 8) {
            const day = Number(digits.slice(0, 2));
            const month = Number(digits.slice(2, 4));
            const year = Number(digits.slice(4));
            const d = new Date(year, month - 1, day);
            const realDate =
                d.getDate() === day && d.getMonth() === month - 1 && d.getFullYear() === year &&
                year >= minYear;
            if (realDate && d <= today) {
                commit(day, month, year);
                return;
            }
            setLocalError(realDate ? "Date can't be in the future" : 'Enter a valid date (dd/mm/yyyy)');
            if (value) onChange(null);
        } else {
            setLocalError(undefined);
            if (value) onChange(null);
        }
    };

    const pickDay = (day: number) => {
        commit(day, view.month + 1, view.year);
        setText(`${pad2(day)}/${pad2(view.month + 1)}/${view.year}`);
        setOpen(false);
    };

    const years: number[] = [];
    for (let y = today.getFullYear(); y >= minYear; y--) years.push(y);

    const firstOffset = (new Date(view.year, view.month, 1).getDay() + 6) % 7; // Monday-first grid
    const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
    const isSelected = (day: number) =>
        !!selected && !Number.isNaN(selected.getTime()) &&
        selected.getDate() === day && selected.getMonth() === view.month && selected.getFullYear() === view.year;
    const isDisabled = (day: number) => new Date(view.year, view.month, day) > today;

    const shiftMonth = (delta: number) => {
        setView((v) => {
            const m = v.month + delta;
            if (m < 0) return { month: 11, year: v.year - 1 };
            if (m > 11) return { month: 0, year: v.year + 1 };
            return { ...v, month: m };
        });
    };

    // The view can never navigate past the current month — future dates are
    // unreachable in the calendar UI, not just disabled.
    const atCurrentMonth = view.year === today.getFullYear() && view.month === today.getMonth();

    const shownError = error ?? localError;
    const navBtn =
        'flex h-8 w-8 items-center justify-center rounded-lg text-[#7A736A] transition-colors hover:bg-[#F3EFE8] hover:text-[#2E2A26] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40 disabled:cursor-not-allowed disabled:text-[#D8D2C6] disabled:hover:bg-transparent disabled:hover:text-[#D8D2C6]';
    // shadcn Select, re-outlined in the onboarding palette (never the default black ring)
    const calSelectTrigger =
        'h-8 w-auto gap-1 rounded-lg border-[#E7E0D4] bg-white px-2.5 py-0 text-sm font-bold text-[#2E2A26] shadow-none transition-colors hover:border-[#C9BFAF] focus-visible:ring-2 focus-visible:ring-[#B85C38]/40 focus-visible:ring-offset-0 focus-visible:border-[#B85C38] data-[state=open]:border-[#B85C38]';
    const calSelectContent = 'z-[10000] max-h-60 rounded-xl border-[#E7E0D4] bg-white';
    const calSelectItem =
        'rounded-lg text-sm font-medium text-[#2E2A26] focus:bg-[#F3EFE8] focus:text-[#2E2A26] data-[disabled]:text-[#D8D2C6]';

    return (
        <div>
            <div className="relative">
                <input
                    autoComplete="off"
                    data-1p-ignore=""
                    data-lpignore="true"
                    value={text}
                    onChange={(e) => handleText(e.target.value)}
                    onBlur={() => {
                        const digits = text.replace(/\D/g, '');
                        if (digits.length > 0 && digits.length < 8) {
                            setLocalError('Enter a complete date (dd/mm/yyyy)');
                        }
                    }}
                    placeholder=" "
                    inputMode="numeric"
                    className="peer h-14 w-full rounded-xl border-0 bg-[#F3EFE8] px-4 pb-1.5 pr-12 pt-5 text-base font-medium tracking-wide text-[#2E2A26] outline-none transition-colors focus:bg-[#EFE9DF] sm:text-[15px]"
                />
                <span
                    className={cn(
                        'pointer-events-none absolute inset-x-3 bottom-0 h-[2px] origin-left scale-x-0 rounded-full bg-[#B85C38] transition-transform duration-200 ease-out peer-focus:scale-x-100',
                        open && 'scale-x-100',
                        shownError && 'scale-x-100 bg-[#D26A55]'
                    )}
                />
                <label className={FLOAT_LABEL}>{label}</label>
                <Popover.Root open={open} onOpenChange={setOpen}>
                    <Popover.Trigger asChild>
                        <button
                            type="button"
                            aria-label="Open calendar"
                            className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#7A736A] transition-colors hover:bg-[#E7E0D4]/60 hover:text-[#B85C38] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40"
                        >
                            <CalendarDays className="h-4 w-4" />
                        </button>
                    </Popover.Trigger>
                    <Popover.Portal>
                        <Popover.Content
                            align="end"
                            sideOffset={8}
                            className="z-[9999] w-[292px] rounded-2xl border border-[#E7E0D4] bg-white p-3 shadow-[0_20px_50px_-16px_rgba(28,54,65,0.3)]"
                        >
                            <div className="flex items-center justify-between gap-1">
                                <button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month" className={navBtn}>
                                    <ChevronLeft className="h-4 w-4" />
                                </button>
                                <div className="flex items-center gap-1.5">
                                    <Select
                                        value={String(view.month)}
                                        onValueChange={(v) => setView((s) => ({ ...s, month: Number(v) }))}
                                    >
                                        <SelectTrigger aria-label="Month" className={calSelectTrigger}>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className={calSelectContent}>
                                            {MONTHS.map((m, i) => (
                                                <SelectItem
                                                    key={m}
                                                    value={String(i)}
                                                    disabled={view.year === today.getFullYear() && i > today.getMonth()}
                                                    className={calSelectItem}
                                                >
                                                    {m}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Select
                                        value={String(view.year)}
                                        onValueChange={(v) => {
                                            const year = Number(v);
                                            setView((s) => ({
                                                year,
                                                month: year === today.getFullYear() ? Math.min(s.month, today.getMonth()) : s.month,
                                            }));
                                        }}
                                    >
                                        <SelectTrigger aria-label="Year" className={calSelectTrigger}>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className={calSelectContent}>
                                            {years.map((y) => (
                                                <SelectItem key={y} value={String(y)} className={calSelectItem}>
                                                    {y}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <button type="button" onClick={() => shiftMonth(1)} disabled={atCurrentMonth} aria-label="Next month" className={navBtn}>
                                    <ChevronRight className="h-4 w-4" />
                                </button>
                            </div>

                            <div className="mt-2 grid grid-cols-7 text-center">
                                {WEEKDAYS.map((d) => (
                                    <span key={d} className="py-1 text-[10.5px] font-bold uppercase tracking-wide text-[#A8A094]">{d}</span>
                                ))}
                            </div>
                            <div className="grid grid-cols-7 gap-y-0.5">
                                {Array.from({ length: firstOffset }).map((_, i) => (
                                    <span key={`blank-${i}`} />
                                ))}
                                {Array.from({ length: daysInMonth }).map((_, i) => {
                                    const day = i + 1;
                                    const disabled = isDisabled(day);
                                    return (
                                        <button
                                            key={day}
                                            type="button"
                                            disabled={disabled}
                                            onClick={() => pickDay(day)}
                                            className={cn(
                                                'mx-auto flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40',
                                                isSelected(day)
                                                    ? 'bg-[#B85C38] text-white shadow-md'
                                                    : 'text-[#2E2A26] hover:bg-[#F3EFE8]',
                                                disabled && 'cursor-not-allowed text-[#D8D2C6] hover:bg-transparent'
                                            )}
                                        >
                                            {day}
                                        </button>
                                    );
                                })}
                            </div>
                        </Popover.Content>
                    </Popover.Portal>
                </Popover.Root>
            </div>
            <FieldError message={shownError} />
        </div>
    );
}

/** Minimalist outline pills — one-tap alternative to dropdowns. */
export function PillGroup({
    options,
    value,
    onChange,
    cols,
    hasError,
}: {
    options: readonly string[];
    value: string;
    onChange: (v: string) => void;
    cols: string;
    hasError?: boolean;
}) {
    return (
        <div className={`grid gap-2 ${cols}`}>
            {options.map((option) => {
                const selected = value === option;
                return (
                    <button
                        key={option}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onChange(option)}
                        className={cn(
                            'flex h-12 items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40',
                            selected
                                ? 'border-[#B85C38] bg-[#F6E8E0] text-[#9E4C2C]'
                                : 'border-[#E7E0D4] bg-white text-[#7A736A] hover:border-[#C9BFAF] hover:text-[#2E2A26]',
                            hasError && !value && 'border-[#D26A55]'
                        )}
                    >
                        {selected && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />}
                        <span className="truncate">{option}</span>
                    </button>
                );
            })}
        </div>
    );
}
