import { cn } from '../../../utils/cn';

interface PipelineStage {
    stage: string;
    label: string;
    count: number;
}

interface OnboardingPipelineProps {
    stages: PipelineStage[];
    className?: string;
    /** Tighter spacing for the narrow sidebar column. */
    compact?: boolean;
}

/**
 * Onboarding pipeline — vertical connected stepper with counts in each node.
 */
export function OnboardingPipeline({ stages, className, compact = false }: OnboardingPipelineProps) {
    if (stages.length === 0) return null;

    const entryCount = stages[0]?.count ?? 0;
    const nodeSize = compact ? 'h-7 w-7 text-[11px]' : 'h-8 w-8 text-xs';
    const nodeLeft = compact ? 'left-[13px]' : 'left-[15px]';
    const labelClass = compact ? 'text-[11px]' : 'text-xs';
    const metaClass = compact ? 'text-[10px]' : 'text-[10px]';

    return (
        <div className={cn('flex flex-col', className)}>
            <ol className={cn('flex flex-col', compact ? 'gap-0' : 'gap-0')}>
                {stages.map((stage, i) => {
                    const prevCount = i > 0 ? stages[i - 1].count : null;
                    const conversionPct = prevCount && prevCount > 0
                        ? Math.round((stage.count / prevCount) * 100)
                        : null;
                    const isLast = i === stages.length - 1;
                    const isActive = stage.count > 0 && (isLast || stages[i + 1].count < stage.count);

                    return (
                        <li key={stage.stage} className="relative flex gap-2.5 sm:gap-3">
                            {!isLast && (
                                <div
                                    className={cn('absolute top-7 h-[calc(100%-12px)] w-px bg-border', nodeLeft)}
                                    aria-hidden
                                />
                            )}

                            <div
                                className={cn(
                                    'relative z-[1] flex shrink-0 items-center justify-center rounded-full border-2 font-heading font-bold tabular-nums',
                                    nodeSize,
                                    isActive
                                        ? 'border-primary bg-primary/10 text-primary'
                                        : stage.count > 0
                                            ? 'border-border bg-surfaceAlt text-text'
                                            : 'border-dashed border-border bg-surface text-textSecondary'
                                )}
                            >
                                {stage.count}
                            </div>

                            <div className={cn('min-w-0 flex-1', !isLast && (compact ? 'pb-3' : 'pb-4'))}>
                                <p className={cn('font-semibold leading-snug text-text', labelClass)}>
                                    {stage.label}
                                </p>
                                <p className={cn('mt-0.5 text-textSecondary', metaClass)}>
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
