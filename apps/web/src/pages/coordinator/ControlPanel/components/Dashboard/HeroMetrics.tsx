import { motion } from 'framer-motion';
import {
    FileText,
    Users,
    Clock,
    Layout,
    TrendingUp,
    Activity,
    Layers
} from 'lucide-react';
import { Stats } from '../../types';
import { AnimatedCounter } from './AnimatedCounter';
import { Skeleton } from '@/components/ui/skeleton';

interface HeroMetricsProps {
    stats: Stats | null;
    loading: boolean;
}

export const HeroMetrics = ({ stats, loading }: HeroMetricsProps) => {
    if (loading || !stats) {
        return (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-6 mb-8">
                {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="bg-surface rounded-xl p-3 md:p-6 shadow-sm border border-border h-[110px] md:h-[140px] flex flex-col justify-between">
                        <div className="flex justify-between items-start">
                            <Skeleton className="h-8 w-8 md:h-10 md:w-10 rounded-xl" />
                            <Skeleton className="h-4 w-12 md:w-16" />
                        </div>
                        <div>
                            <Skeleton className="h-6 md:h-8 w-16 md:w-24 mb-2" />
                            <Skeleton className="h-3 w-20 md:w-32" />
                        </div>
                    </div>
                ))}
            </div>
        );
    }

    const metrics = [
        {
            label: 'Total Projects',
            value: stats.overview.totalProjects,
            icon: Layout,
            color: 'bg-primary/10 text-primary',
            trend: '+12%', // This would typically come from backend too
            trendUp: true
        },
        {
            label: 'Active Groups',
            value: stats.overview.totalGroups,
            icon: Users,
            color: 'bg-info/10 text-info',
            subLabel: `${stats.overview.averageGroupSize} avg. size`
        },
        {
            label: 'Pending Reviews',
            value: stats.overview.pendingApplications,
            icon: Clock,
            color: 'bg-warning/10 text-warning',
            urgent: stats.overview.pendingApplications > 0
        },
        {
            label: 'Completion Rate',
            value: stats.overview.evaluationProgress.percentage,
            suffix: '%',
            icon: Activity,
            color: 'bg-success/10 text-success',
            subLabel: `${stats.overview.evaluationProgress.completed}/${stats.overview.evaluationProgress.total} Evals`
        }
    ];

    const container = {
        hidden: { opacity: 0 },
        show: {
            opacity: 1,
            transition: {
                staggerChildren: 0.1
            }
        }
    };

    const item = {
        hidden: { opacity: 0, y: 20 },
        show: { opacity: 1, y: 0 }
    };

    return (
        <motion.div
            variants={container}
            initial="hidden"
            animate="show"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-6 mb-8"
        >
            {metrics.map((metric, idx) => (
                <motion.div
                    key={idx}
                    variants={item}
                    className="bg-surface rounded-xl p-3 md:p-6 shadow-sm border border-border hover:border-text/20 hover:bg-surfaceAlt transition-colors duration-200"
                >
                    <div className="flex justify-between items-start mb-2 md:mb-4">
                        <div className={`p-2 md:p-3 rounded-lg md:rounded-xl ${metric.color}`}>
                            <metric.icon className="w-4 h-4 md:w-6 md:h-6" />
                        </div>
                        {metric.trend && (
                            <span className={`text-[10px] md:text-xs font-bold px-1.5 md:px-2 py-0.5 md:py-1 rounded-full ${metric.trendUp ? 'bg-success/10 text-success' : 'bg-error/10 text-error'}`}>
                                {metric.trend}
                            </span>
                        )}
                        {metric.urgent && (
                            <span className="flex h-3 w-3 relative">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-warning opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-warning"></span>
                            </span>
                        )}
                    </div>

                    <div>
                        <h3 className="text-xl md:text-3xl font-black text-text tracking-tight">
                            <AnimatedCounter value={metric.value} />
                            {metric.suffix}
                        </h3>
                        <p className="text-[10px] md:text-sm font-bold text-textSecondary mt-1 uppercase tracking-wide md:text-[11px]">
                            {metric.label}
                        </p>
                        {metric.subLabel && (
                            <p className="text-[10px] md:text-xs font-medium text-textSecondary mt-1.5 md:mt-2 bg-surfaceAlt inline-block px-1.5 md:px-2 py-0.5 md:py-1 rounded-md">
                                {metric.subLabel}
                            </p>
                        )}
                    </div>
                </motion.div>
            ))}
        </motion.div>
    );
};
