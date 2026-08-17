import {
    GraduationCap, Users, Inbox, CheckCircle2,
} from 'lucide-react';
import { cn } from '../../../utils/cn';
import { Reveal } from '../../../components/ui/Reveal';

interface StudentMetricsProps {
    trackCount: number;
    groupCount: number;
    applicationCount: number;
    approvedCount: number;
}

const METRICS = [
    { key: 'tracks', label: 'Active tracks', icon: GraduationCap },
    { key: 'groups', label: 'In a group', icon: Users },
    { key: 'applications', label: 'Applications', icon: Inbox },
    { key: 'approved', label: 'Approved', icon: CheckCircle2 },
] as const;

export function StudentMetrics({ trackCount, groupCount, applicationCount, approvedCount }: StudentMetricsProps) {
    const values: Record<(typeof METRICS)[number]['key'], number> = {
        tracks: trackCount,
        groups: groupCount,
        applications: applicationCount,
        approved: approvedCount,
    };

    return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {METRICS.map(({ key, label, icon: Icon }, i) => (
                <Reveal key={key} delay={i * 50}>
                    <div className="group relative overflow-hidden rounded-lg border border-border bg-surface p-4 sm:p-5">
                        <div
                            aria-hidden
                            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                            style={{
                                background: 'radial-gradient(circle at 100% 0%, color-mix(in oklch, var(--primary) 8%, transparent) 0%, transparent 55%)',
                            }}
                        />
                        <div className="relative">
                            <div className="mb-3 flex items-center justify-between">
                                <div className={cn(
                                    'flex h-9 w-9 items-center justify-center rounded-lg',
                                    key === 'approved' ? 'bg-success/10 text-success' : 'bg-primary/10 text-primary'
                                )}>
                                    <Icon className="h-4 w-4" />
                                </div>
                                <span className="font-heading text-2xl font-bold tabular-nums leading-none text-text sm:text-3xl">
                                    {values[key]}
                                </span>
                            </div>
                            <p className="text-xs font-medium text-textSecondary">{label}</p>
                        </div>
                    </div>
                </Reveal>
            ))}
        </div>
    );
}
