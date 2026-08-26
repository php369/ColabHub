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
    /** Stretch steps to fill the panel height beside the ops cards. */
    fillHeight?: boolean;
}

/**
 * Onboarding pipeline — vertical connected stepper with counts in each node.
 */
export function OnboardingPipeline({ stages, className, compact = false, fillHeight = false }: OnboardingPipelineProps) {
    if (stages.length === 0) return null;

    const entryCount = stages[0]?.count ?? 0;
    const nodeSize = compact ? 'h-7 w-7 text-[11px]' : 'h-8 w-8 text-xs';
    const nodeLeft = compact ? 'left-[13px]' : 'left-[15px]';
    const labelClass = compact ? 'text-[11px]' : 'text-xs';
    const metaClass = compact ? 'text-[10px]' : 'text-[10px]';
    const stepPad = fillHeight ? 'pb-0' : compact ? 'pb-3' : 'pb-4';

    return (
        <div className={cn('flex min-h-0 flex-col', className)}>
            <ol className={cn('flex min-h-0 flex-1 flex-col', fillHeight ? 'justify-between' : 'gap-0')}>
                {stages.map((stage, i) => {
                    const prevCount = i > 0 ? stages[i - 1].count : null;
                    const conversionPct = prevCount && prevCount > 0
                        ? Math.round((stage.count / prevCount) * 100)
                        : null;
                    const isLast = i === stages.length - 1;
                    const isActive = stage.count > 0 && (isLast || stages[i + 1].count < stage.count);

                    const metaLine = (() => {
                        if (i === 0) {
                            return entryCount > 0 ? `${entryCount} in pipeline` : 'No institutes yet';
                        }
                        if (stage.stage === 'form-submitted' && stage.count > 0) {
                            return 'Enrollment in, checkout not started';
                        }
                        if (stage.stage === 'awaiting-payment' && stage.count > 0) {
                            return 'Checkout open, payment not captured';
                        }
                        if (conversionPct !== null) return `${conversionPct}% from previous`;
                        return '—';
                    })();

                    return (
                        <li key={stage.stage} className="relative flex gap-2.5 sm:gap-3">
                            {!isLast && (
                                <div
                                    className={cn(
                                        'absolute top-7 w-px bg-border',
                                        nodeLeft,
                                        fillHeight ? 'bottom-0' : 'h-[calc(100%-12px)]'
                                    )}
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

                            <div className={cn('min-w-0 flex-1', !isLast && stepPad)}>
                                <p className={cn('font-semibold leading-snug text-text', labelClass)}>
                                    {stage.label}
                                </p>
                                <p className={cn('mt-0.5 text-textSecondary', metaClass)}>
                                    {metaLine}
                                </p>
                            </div>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
