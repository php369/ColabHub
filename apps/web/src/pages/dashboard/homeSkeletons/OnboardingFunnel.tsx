import { ChevronRight } from 'lucide-react';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { cn } from '../../../utils/cn';

interface FunnelStage {
    stage: string;
    label: string;
    count: number;
}

interface OnboardingFunnelProps {
    stages: FunnelStage[];
    className?: string;
}

/**
 * Visual sign-up pipeline — proportional bars with stage labels and drop-off hints.
 */
export function OnboardingFunnel({ stages, className }: OnboardingFunnelProps) {
    if (stages.length === 0) return null;

    const maxCount = Math.max(...stages.map(s => s.count), 1);
    const bottleneckIdx = stages.reduce(
        (worst, stage, i) => {
            if (i === 0) return worst;
            const prev = stages[i - 1].count;
            const drop = prev > 0 ? (prev - stage.count) / prev : 0;
            return drop > worst.drop ? { idx: i, drop } : worst;
        },
        { idx: -1, drop: 0 }
    );

    return (
        <SurfaceCard static className={cn('p-4 sm:p-5', className)}>
            <div className="space-y-3">
                {stages.map((stage, i) => {
                    const widthPct = Math.max((stage.count / maxCount) * 100, stage.count > 0 ? 8 : 2);
                    const isBottleneck = i === bottleneckIdx.idx && bottleneckIdx.drop > 0.15;
                    const prevCount = i > 0 ? stages[i - 1].count : null;
                    const dropPct = prevCount && prevCount > 0
                        ? Math.round(((prevCount - stage.count) / prevCount) * 100)
                        : null;

                    return (
                        <div key={stage.stage} className="group">
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surfaceAlt text-[10px] font-bold text-textSecondary">
                                        {i + 1}
                                    </span>
                                    <span className="truncate text-xs font-medium text-text">
                                        {stage.label}
                                    </span>
                                    {isBottleneck && (
                                        <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                                            Bottleneck
                                        </span>
                                    )}
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    {dropPct !== null && dropPct > 0 && (
                                        <span className="text-[10px] text-textSecondary">−{dropPct}%</span>
                                    )}
                                    <span className="font-heading text-sm font-bold tabular-nums text-text">
                                        {stage.count}
                                    </span>
                                </div>
                            </div>
                            <div className="relative h-2 overflow-hidden rounded-full bg-surfaceAlt">
                                <div
                                    className={cn(
                                        'absolute inset-y-0 left-0 rounded-full transition-[width] duration-500',
                                        isBottleneck ? 'bg-warning/70' : 'bg-primary/60'
                                    )}
                                    style={{ width: `${widthPct}%` }}
                                />
                            </div>
                            {i < stages.length - 1 && (
                                <div className="flex justify-center py-0.5" aria-hidden>
                                    <ChevronRight className="h-3 w-3 rotate-90 text-border" />
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            <p className="mt-4 border-t border-border pt-3 text-[11px] text-textSecondary">
                Institutes moving through onboarding — wider bars mean more at that stage right now.
            </p>
        </SurfaceCard>
    );
}
