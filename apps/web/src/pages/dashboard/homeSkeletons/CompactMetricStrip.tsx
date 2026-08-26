import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../utils/cn';

export interface CompactMetric {
    icon: LucideIcon;
    value: string | number;
    label: string;
    hint?: string;
    delta?: { value: string; positive?: boolean };
}

interface CompactMetricStripProps {
    metrics: CompactMetric[];
    className?: string;
    /** Row for horizontal strips; column stacks metrics to fill a side panel. */
    layout?: 'row' | 'column';
}

/** Space-efficient KPI strip — row or stacked column. */
export function CompactMetricStrip({ metrics, className, layout = 'row' }: CompactMetricStripProps) {
    return (
        <div
            className={cn(
                layout === 'column'
                    ? 'flex flex-col gap-2 sm:gap-2.5'
                    : 'flex flex-wrap gap-2 sm:gap-3',
                className
            )}
        >
            {metrics.map(metric => {
                const Icon = metric.icon;
                return (
                    <div
                        key={metric.label}
                        className={cn(
                            'flex min-w-0 items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5 sm:px-4',
                            layout === 'column' ? 'flex-1' : 'flex-1 sm:min-w-[160px] sm:flex-none'
                        )}
                    >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                            <Icon className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                                <span className="font-heading text-lg font-bold tabular-nums leading-none text-text">
                                    {metric.value}
                                </span>
                                {metric.delta && (
                                    <span
                                        className={cn(
                                            'text-[11px] font-medium tabular-nums',
                                            metric.delta.positive ? 'text-success' : 'text-error'
                                        )}
                                    >
                                        {metric.delta.value}
                                    </span>
                                )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-textSecondary">
                                {metric.label}
                                {metric.hint ? ` · ${metric.hint}` : ''}
                            </p>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
