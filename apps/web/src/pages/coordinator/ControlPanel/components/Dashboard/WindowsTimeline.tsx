import { CalendarDays, Clock } from 'lucide-react';
import { cn } from '../../../../../utils/cn';
import { Stats } from '../../types';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/Badge';
import { DashedEmptyRegion } from '../../../../../components/ui/DashedEmptyRegion';
import { Reveal } from '../../../../../components/ui/Reveal';

interface WindowsTimelineProps {
    stats: Stats | null;
    loading: boolean;
}

export const WindowsTimeline = ({ stats, loading }: WindowsTimelineProps) => {
    if (loading || !stats) {
        return (
            <div className="mb-8 rounded-lg border border-border bg-surface p-5 sm:p-6">
                <Skeleton className="mb-5 h-5 w-48" />
                <div className="space-y-3">
                    <Skeleton className="h-16 w-full rounded-lg" />
                    <Skeleton className="h-16 w-full rounded-lg" />
                </div>
            </div>
        );
    }

    const windows = stats.overview.upcomingDeadlines || [];

    return (
        <Reveal>
            <div className="mb-8 overflow-hidden rounded-lg border border-border bg-surface p-5 sm:p-6">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex min-w-0 items-center gap-2 text-base font-semibold text-text [text-wrap:pretty]">
                        <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
                        <span className="truncate">Active &amp; upcoming windows</span>
                    </h3>
                    <Badge variant="secondary" className="shrink-0 whitespace-nowrap">
                        Next 14 days
                    </Badge>
                </div>

                {windows.length === 0 ? (
                    <DashedEmptyRegion
                        title="Nothing closing soon"
                        description="No active or upcoming windows in the next fortnight."
                        icon={CalendarDays}
                        size="md"
                        className="min-h-[180px]"
                    />
                ) : (
                    <div className="relative">
                        <div className="absolute bottom-4 left-4 top-4 w-0.5 rounded-full bg-border md:left-6" />
                        <div className="space-y-3">
                            {windows.map(window => (
                                <div key={window._id} className="relative pl-10 md:pl-14">
                                    <div
                                        className={cn(
                                            'absolute left-2 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 bg-surface md:left-4',
                                            window.status === 'upcoming' && 'border-info ring-2 ring-info/15',
                                            window.status === 'active' && window.daysLeft <= 3 && 'border-error ring-2 ring-error/15',
                                            window.status === 'active' && window.daysLeft > 3 && 'border-success ring-2 ring-success/15',
                                        )}
                                    />
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3 transition-[border-color] duration-200 hover:border-primary/25 md:p-4 sm:flex-nowrap">
                                        <div className="min-w-0">
                                            <div className="mb-1 flex flex-wrap items-center gap-2">
                                                <h4 className="truncate font-semibold capitalize tracking-tight text-text">
                                                    {window.title}
                                                </h4>
                                                {window.status === 'active' && window.daysLeft <= 3 && (
                                                    <Badge variant="error" size="sm">Urgent</Badge>
                                                )}
                                                {window.status === 'upcoming' && (
                                                    <Badge variant="secondary" size="sm">Upcoming</Badge>
                                                )}
                                            </div>
                                            <p className="flex items-center gap-1.5 text-xs text-textSecondary">
                                                <Clock className="h-3 w-3 shrink-0" />
                                                {window.status === 'upcoming' ? 'Opens ' : 'Closes '}
                                                {new Date(window.date).toLocaleDateString('en-GB', {
                                                    weekday: 'short',
                                                    month: 'short',
                                                    day: 'numeric',
                                                    hour: 'numeric',
                                                    minute: '2-digit',
                                                })}
                                            </p>
                                        </div>
                                        <div className="ml-auto shrink-0 text-right">
                                            <div
                                                className={cn(
                                                    'font-heading text-lg font-bold tabular-nums',
                                                    window.status === 'upcoming' && 'text-info',
                                                    window.status === 'active' && window.daysLeft <= 3 && 'text-error',
                                                    window.status === 'active' && window.daysLeft > 3 && 'text-success',
                                                )}
                                            >
                                                {window.daysLeft}
                                            </div>
                                            <div className="text-[10px] font-medium text-textSecondary">
                                                {window.status === 'upcoming' ? 'Days to open' : 'Days left'}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </Reveal>
    );
};
