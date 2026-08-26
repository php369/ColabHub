import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../utils/cn';

export interface InstituteMetric {
    icon: LucideIcon;
    value: string | number;
    label: string;
    hint?: string;
}

interface InstituteMetricGridProps {
    metrics: InstituteMetric[];
    className?: string;
}

/** Full-width institute detail metrics — equal columns, no trailing gap. */
export function InstituteMetricGrid({ metrics, className }: InstituteMetricGridProps) {
    const count = metrics.length;

    return (
        <div
            className={cn(
                'grid gap-3',
                count <= 3 && 'grid-cols-1 sm:grid-cols-3',
                count === 4 && 'grid-cols-2 lg:grid-cols-4',
                count === 5 && 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
                count >= 6 && 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6',
                className
            )}
        >
            {metrics.map(metric => {
                const Icon = metric.icon;
                return (
                    <div
                        key={metric.label}
                        className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-surface px-4 py-4 sm:px-5 sm:py-5"
                    >
                        <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Icon className="h-4 w-4" />
                        </div>
                        <div>
                            <p className="font-heading text-xl font-bold tabular-nums tracking-tight text-text sm:text-2xl">
                                {metric.value}
                            </p>
                            <p className="mt-1 text-sm font-medium text-text">{metric.label}</p>
                            {metric.hint && (
                                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-textSecondary">
                                    {metric.hint}
                                </p>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
