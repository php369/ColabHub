import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../utils/cn';

export interface FeaturedMetricProps {
    icon: LucideIcon;
    value: string | number;
    label: string;
    hint?: string;
    delta?: { value: string; positive?: boolean };
    accent?: 'primary' | 'success' | 'neutral';
}

const ACCENT_STYLES = {
    primary: {
        icon: 'bg-primary/12 text-primary',
        ring: 'ring-primary/10',
    },
    success: {
        icon: 'bg-success/12 text-success',
        ring: 'ring-success/10',
    },
    neutral: {
        icon: 'bg-surfaceAlt text-textSecondary',
        ring: 'ring-border/60',
    },
} as const;

/** KPI tile with clearer hierarchy for laptop viewing. */
export function FeaturedMetricTile({
    icon: Icon,
    value,
    label,
    hint,
    delta,
    accent = 'primary',
}: FeaturedMetricProps) {
    const styles = ACCENT_STYLES[accent];

    return (
        <div
            className={cn(
                'relative overflow-hidden rounded-xl border border-border bg-surface p-4 sm:p-5',
                'ring-1 ring-inset',
                styles.ring
            )}
        >
            <div
                className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/70 via-primary/40 to-transparent opacity-80"
                aria-hidden
            />
            <div className="flex items-start justify-between gap-3">
                <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', styles.icon)}>
                    <Icon className="h-5 w-5" />
                </div>
                {delta && (
                    <span
                        className={cn(
                            'rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
                            delta.positive ? 'bg-success/10 text-success' : 'bg-error/10 text-error'
                        )}
                    >
                        {delta.value}
                    </span>
                )}
            </div>
            <p className="mt-4 font-heading text-2xl font-bold tabular-nums tracking-tight text-text sm:text-[1.75rem]">
                {value}
            </p>
            <p className="mt-1 text-sm font-medium text-text">{label}</p>
            {hint && <p className="mt-0.5 text-xs text-textSecondary">{hint}</p>}
        </div>
    );
}
