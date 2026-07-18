import { AlertCircle, Check } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../../ui/select';

/**
 * Onboarding palette (v2): matte terracotta highlight, warm charcoal text,
 * off-white surfaces, deep navy-teal for the illustrative layer. Tailwind
 * classes must stay literal (JIT), so these are for SVG strokes/fills only.
 */
export const INK = {
    terra: '#B85C38',
    terraDeep: '#9E4C2C',
    charcoal: '#2E2A26',
    sub: '#7A736A',
    faint: '#A8A094',
    cream: '#F3EDE2',
    navy: '#1C3641',
    teal: '#5E8E9C',
    tealLight: '#9FC1CB',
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
