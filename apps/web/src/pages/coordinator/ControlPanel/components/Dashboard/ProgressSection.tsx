import { BarChart3, CheckCircle2, Video } from 'lucide-react';
import { Stats } from '../../types';
import { Skeleton } from '@/components/ui/skeleton';
import { AnimatedCounter } from './AnimatedCounter';
import { EmptyState } from '../../../../../components/ui/EmptyState';
import { Reveal } from '../../../../../components/ui/Reveal';

const SimpleDonut = ({ percentage, color }: { percentage: number; color: string }) => {
    const circumference = 2 * Math.PI * 40;
    const strokeDashoffset = circumference - (percentage / 100) * circumference;

    return (
        <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
            <svg className="h-28 w-28 -rotate-90 transform">
                <circle cx="56" cy="56" r="40" stroke="currentColor" strokeWidth="8" fill="transparent" className="text-border" />
                <circle
                    cx="56"
                    cy="56"
                    r="40"
                    stroke="currentColor"
                    strokeWidth="8"
                    fill="transparent"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round"
                    className={color}
                    style={{ transition: 'stroke-dashoffset 0.6s ease-out' }}
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-text">
                <span className="font-heading text-xl font-bold tabular-nums">
                    <AnimatedCounter value={percentage} />%
                </span>
            </div>
        </div>
    );
};

interface ProgressSectionProps {
    stats: Stats | null;
    loading: boolean;
}

export const ProgressSection = ({ stats, loading }: ProgressSectionProps) => {
    if (loading || !stats) {
        return (
            <div className="mb-8 grid grid-cols-1 gap-6 xl:grid-cols-3">
                <Skeleton className="h-[280px] rounded-lg xl:col-span-2" />
                <Skeleton className="h-[280px] rounded-lg" />
            </div>
        );
    }

    const maxProjectCount = Math.max(...(stats.breakdown.projectsByType.map(p => p.count) || [0]), 10);
    const hasProjects = stats.breakdown.projectsByType?.length > 0;

    return (
        <div className="mb-8 grid grid-cols-1 gap-6 xl:grid-cols-3">
            <Reveal className="xl:col-span-2">
                <div className="flex h-full flex-col rounded-lg border border-border bg-surface p-5 sm:p-6">
                    <h3 className="mb-5 flex items-center gap-2 text-base font-semibold text-text [text-wrap:pretty]">
                        <BarChart3 className="h-4 w-4 text-primary" />
                        Programme distribution
                    </h3>

                    {hasProjects ? (
                        <div className="flex min-h-[160px] flex-1 items-end justify-around gap-3 px-2 pb-2">
                            {stats.breakdown.projectsByType.map((item, i) => {
                                const height = Math.max((item.count / maxProjectCount) * 100, 10);
                                return (
                                    <div key={item._id} className="group flex w-full max-w-[80px] flex-col items-center gap-2">
                                        <div className="relative flex h-36 w-full items-end overflow-hidden rounded-t-lg bg-surfaceAlt">
                                            <div
                                                className="w-full bg-primary/70 transition-[height,opacity] duration-300 group-hover:bg-primary"
                                                style={{ height: `${height}%` }}
                                            />
                                            <span className="absolute -top-6 left-0 right-0 text-center text-xs font-semibold tabular-nums text-text opacity-0 transition-opacity group-hover:opacity-100">
                                                {item.count}
                                            </span>
                                        </div>
                                        <span className="text-center text-[10px] font-medium text-textSecondary sm:text-xs">
                                            {item.code || item.label || 'Unknown'}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <EmptyState
                            variant="empty"
                            size="sm"
                            title="No project data yet"
                            description="Projects will appear here once faculty start proposing."
                        />
                    )}
                </div>
            </Reveal>

            <Reveal delay={80}>
                <div className="flex h-full flex-col gap-5 rounded-lg border border-border bg-surface p-5 sm:p-6">
                    <h3 className="border-b border-border pb-3 text-base font-semibold text-text [text-wrap:pretty]">
                        Operational health
                    </h3>

                    <div className="flex items-center gap-4">
                        <SimpleDonut percentage={stats.overview.evaluationProgress.percentage} color="text-success" />
                        <div className="min-w-0 flex-1">
                            <h4 className="flex items-center gap-2 text-sm font-semibold text-text">
                                <CheckCircle2 className="h-4 w-4 text-success" />
                                Evaluations
                            </h4>
                            <p className="mt-1 text-sm text-textSecondary">
                                <span className="font-semibold tabular-nums text-text">
                                    {stats.overview.evaluationProgress.completed}
                                </span>{' '}
                                of {stats.overview.evaluationProgress.total} completed
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-4">
                        <SimpleDonut percentage={stats.overview.meetingCompletionRate.percentage} color="text-primary" />
                        <div className="min-w-0 flex-1">
                            <h4 className="flex items-center gap-2 text-sm font-semibold text-text">
                                <Video className="h-4 w-4 text-primary" />
                                Meetings
                            </h4>
                            <p className="mt-1 text-sm text-textSecondary">
                                <span className="font-semibold tabular-nums text-text">
                                    {stats.overview.meetingCompletionRate.completed}
                                </span>{' '}
                                of {stats.overview.meetingCompletionRate.total} logged
                            </p>
                        </div>
                    </div>
                </div>
            </Reveal>
        </div>
    );
};
