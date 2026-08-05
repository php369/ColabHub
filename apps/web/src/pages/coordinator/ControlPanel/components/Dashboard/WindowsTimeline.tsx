import { motion } from 'framer-motion';
import {
    CalendarDays,
    Clock,
    ChevronRight
} from 'lucide-react';
import { Stats } from '../../types';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/Badge';

interface WindowsTimelineProps {
    stats: Stats | null;
    loading: boolean;
}

export const WindowsTimeline = ({ stats, loading }: WindowsTimelineProps) => {
    if (loading || !stats) {
        return (
            <div className="bg-surface rounded-xl p-6 shadow-sm border border-border mb-8">
                <Skeleton className="h-6 w-48 mb-6" />
                <div className="space-y-4">
                    <Skeleton className="h-16 w-full rounded-xl" />
                    <Skeleton className="h-16 w-full rounded-xl" />
                </div>
            </div>
        );
    }

    const windows = stats.overview.upcomingDeadlines || [];

    return (
        <div className="bg-surface rounded-xl p-4 md:p-6 shadow-sm border border-border mb-8 overflow-hidden">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-6">
                <h3 className="text-base md:text-lg font-bold text-text flex items-center gap-2 min-w-0">
                    <CalendarDays className="w-5 h-5 text-info shrink-0" />
                    <span className="truncate">Active & Upcoming Windows</span>
                </h3>
                <Badge variant="secondary" className="shrink-0 whitespace-nowrap">
                    Next 14 Days
                </Badge>
            </div>

            <div className="relative">
                {/* Timeline vertical line connector — left-4/left-6 matches the
                    marker dots' own responsive left-2/left-4 + half their
                    own 16px width, so the line stays centered through the
                    markers at both breakpoints. */}
                <div className="absolute left-4 md:left-6 top-4 bottom-4 w-0.5 bg-border rounded-full" />

                <div className="space-y-4">
                    {windows.map((window, idx) => (
                        <motion.div
                            key={window._id}
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: idx * 0.1 }}
                            className="relative pl-10 md:pl-14"
                        >
                            {/* Timeline marker */}
                            <div className={`absolute left-2 md:left-4 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 bg-surface z-10 ${window.status === 'upcoming'
                                    ? 'border-info shadow-[0_0_0_4px_oklch(58%_0.13_255/0.15)]'
                                    : window.daysLeft <= 3
                                        ? 'border-error shadow-[0_0_0_4px_oklch(55%_0.19_25/0.15)]'
                                        : 'border-success shadow-[0_0_0_4px_oklch(58%_0.13_165/0.15)]'
                                }`} />

                            <div className="bg-surface border border-border p-3 md:p-4 rounded-xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 group hover:border-info/40 hover:shadow-md transition-all duration-300">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 mb-1">
                                        <h4 className="font-bold text-text capitalize tracking-tight truncate max-w-[220px] sm:max-w-none">
                                            {window.title}
                                        </h4>
                                        {window.status === 'active' && window.daysLeft <= 3 && (
                                            <span className="shrink-0 text-[10px] bg-error/10 text-error px-2 py-0.5 rounded-full uppercase font-black tracking-widest">Urgent</span>
                                        )}
                                        {window.status === 'upcoming' && (
                                            <span className="shrink-0 text-[10px] bg-info/10 text-info px-2 py-0.5 rounded-full uppercase font-black tracking-widest">Upcoming</span>
                                        )}
                                    </div>
                                    <p className="text-xs font-medium text-textSecondary flex items-center gap-1.5">
                                        <Clock className="w-3 h-3 shrink-0" />
                                        {window.status === 'upcoming' ? 'Starts on ' : 'Closes on '}
                                        {new Date(window.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                                    </p>
                                </div>

                                <div className="flex items-center gap-4 shrink-0 ml-auto">
                                    <div className="text-right">
                                        <div className={`text-lg font-black ${window.status === 'upcoming'
                                                ? 'text-info'
                                                : window.daysLeft <= 3
                                                    ? 'text-error'
                                                    : 'text-success'
                                            }`}>
                                            {window.daysLeft}
                                        </div>
                                        <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider whitespace-nowrap">
                                            {window.status === 'upcoming' ? 'Days to Start' : 'Days Left'}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    ))}

                    {windows.length === 0 && (
                        <div className="p-8 text-center text-textSecondary bg-surfaceAlt rounded-xl border border-dashed border-border">
                            <CalendarDays className="w-8 h-8 mx-auto mb-2 text-textSecondary/60" />
                            <p className="font-medium">No deadlines in the next 14 days</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
