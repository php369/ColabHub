import { cn } from '../../../utils/cn';

interface PipelineStage {
    stage: string;
    label: string;
    count: number;
}

interface OnboardingPipelineProps {
    stages: PipelineStage[];
    className?: string;
}

/**
 * Onboarding pipeline — vertical connected stepper with counts in each node.
 */
export function OnboardingPipeline({ stages, className }: OnboardingPipelineProps) {
    if (stages.length === 0) return null;

    const entryCount = stages[0]?.count ?? 0;

    return (
        <div className={cn('flex h-full flex-col', className)}>
            <ol className="flex flex-1 flex-col justify-between gap-0">
                {stages.map((stage, i) => {
                    const prevCount = i > 0 ? stages[i - 1].count : null;
                    const conversionPct = prevCount && prevCount > 0
                        ? Math.round((stage.count / prevCount) * 100)
                        : null;
                    const isLast = i === stages.length - 1;
                    const isActive = stage.count > 0 && (isLast || stages[i + 1].count < stage.count);

                    return (
                        <li key={stage.stage} className="relative flex gap-3">
                            {!isLast && (
                                <div
                                    className="absolute left-[15px] top-8 h-[calc(100%-8px)] w-px bg-border"
                                    aria-hidden
                                />
                            )}

                            <div
                                className={cn(
                                    'relative z-[1] flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 font-heading text-xs font-bold tabular-nums',
                                    isActive
                                        ? 'border-primary bg-primary/10 text-primary'
                                        : stage.count > 0
                                            ? 'border-border bg-surfaceAlt text-text'
                                            : 'border-dashed border-border bg-surface text-textSecondary'
                                )}
                            >
                                {stage.count}
                            </div>

                            <div className={cn('min-w-0 flex-1', !isLast && 'pb-4')}>
                                <p className="text-xs font-semibold leading-snug text-text">
                                    {stage.label}
                                </p>
                                <p className="mt-0.5 text-[10px] text-textSecondary">
                                    {i === 0 && entryCount > 0 && `${entryCount} in pipeline`}
                                    {i === 0 && entryCount === 0 && 'No institutes yet'}
                                    {i > 0 && conversionPct !== null && `${conversionPct}% from previous`}
                                    {i > 0 && conversionPct === null && '—'}
                                </p>
                            </div>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
