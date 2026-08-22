import {
    Layout,
    Users,
    Clock,
    Activity,
} from 'lucide-react';
import { cn } from '../../../../../utils/cn';
import { Reveal } from '../../../../../components/ui/Reveal';
import { Stats } from '../../types';
import { AnimatedCounter } from './AnimatedCounter';
import { Skeleton } from '@/components/ui/skeleton';

interface HeroMetricsProps {
    stats: Stats | null;
    loading: boolean;
}

const METRICS: Array<{
    key: string;
    label: string;
    icon: typeof Layout;
    getValue: (s: Stats) => number;
    suffix?: string;
    getSub?: (s: Stats) => string;
    warnWhen?: (s: Stats) => boolean;
}> = [
    {
        key: 'projects',
        label: 'Total projects',
        icon: Layout,
        getValue: (s: Stats) => s.overview.totalProjects,
    },
    {
        key: 'groups',
        label: 'Active groups',
        icon: Users,
        getValue: (s: Stats) => s.overview.totalGroups,
        getSub: (s: Stats) => `${s.overview.averageGroupSize} avg. size`,
    },
    {
        key: 'reviews',
        label: 'Pending reviews',
        icon: Clock,
        getValue: (s: Stats) => s.overview.pendingApplications,
        warnWhen: (s: Stats) => s.overview.pendingApplications > 0,
    },
    {
        key: 'completion',
        label: 'Completion rate',
        icon: Activity,
        getValue: (s: Stats) => s.overview.evaluationProgress.percentage,
        suffix: '%',
        getSub: (s: Stats) =>
            `${s.overview.evaluationProgress.completed}/${s.overview.evaluationProgress.total} evaluations`,
    },
] as const;

export const HeroMetrics = ({ stats, loading }: HeroMetricsProps) => {
    if (loading || !stats) {
        return (
            <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                {[1, 2, 3, 4].map(i => (
                    <div key={i} className="rounded-lg border border-border bg-surface p-4 sm:p-5">
                        <Skeleton className="mb-3 h-9 w-9 rounded-lg" />
                        <Skeleton className="mb-2 h-7 w-16" />
                        <Skeleton className="h-3 w-24" />
                    </div>
                ))}
            </div>
        );
    }

    return (
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {METRICS.map(({ key, label, icon: Icon, getValue, suffix, getSub, warnWhen }, i) => {
                const value = getValue(stats);
                const sub = getSub?.(stats);
                const warn = warnWhen?.(stats);

                return (
                    <Reveal key={key} delay={i * 50}>
                        <div className="group relative overflow-hidden rounded-lg border border-border bg-surface p-4 sm:p-5">
                            <div
                                aria-hidden
                                className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                                style={{
                                    background:
                                        'radial-gradient(circle at 100% 0%, color-mix(in oklch, var(--primary) 8%, transparent) 0%, transparent 55%)',
                                }}
                            />
                            <div className="relative">
                                <div className="mb-3 flex items-center justify-between">
                                    <div
                                        className={cn(
                                            'flex h-9 w-9 items-center justify-center rounded-lg',
                                            warn ? 'bg-warning/10 text-warning' : 'bg-primary/10 text-primary',
                                        )}
                                    >
                                        <Icon className="h-4 w-4" />
                                    </div>
                                    <span className="font-heading text-2xl font-bold tabular-nums leading-none text-text sm:text-3xl">
                                        <AnimatedCounter value={value} />
                                        {suffix ?? ''}
                                    </span>
                                </div>
                                <p className="text-xs font-medium text-textSecondary">{label}</p>
                                {sub && (
                                    <p className="mt-1 text-[10px] text-textSecondary sm:text-xs">{sub}</p>
                                )}
                            </div>
                        </div>
                    </Reveal>
                );
            })}
        </div>
    );
};
