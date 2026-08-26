import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../../utils/cn';
import { ISTClock } from '../../../../components/ui/ISTClock';
import { Button } from '../../../../components/ui/Button';

export interface WizardStepItem {
    id: string;
    label: string;
    icon: LucideIcon;
    color?: string;
}

interface WizardShellProps {
    steps: WizardStepItem[];
    currentStep: number;
    onStepClick: (index: number) => void;
    trackLabel?: string;
    children: ReactNode;
    onBack: () => void;
    onNext: () => void;
    backLabel?: string;
    nextLabel: string;
    nextLoading?: boolean;
    nextDisabled?: boolean;
}

/** Consistent full-width step body — content stays top-aligned inside fixed shell height. */
export function WizardStepContent({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <div className={cn('flex min-h-full w-full flex-col', className)}>
            <div className="w-full flex-1">{children}</div>
        </div>
    );
}

function StepIcon({
    step,
    index,
    currentStep,
    compact = false,
}: {
    step: WizardStepItem;
    index: number;
    currentStep: number;
    compact?: boolean;
}) {
    const Icon = step.icon;
    const isActive = currentStep === index;
    const isCompleted = index < currentStep;
    const showColor = isActive || isCompleted;

    return (
        <div
            className={cn(
                'relative z-[2] flex shrink-0 items-center justify-center rounded-lg font-semibold',
                compact ? 'h-8 w-8' : 'h-10 w-10',
                !showColor && 'bg-surfaceAlt text-textSecondary',
            )}
            style={showColor && step.color ? { backgroundColor: step.color, color: 'white' } : undefined}
        >
            <Icon className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
        </div>
    );
}

export function WizardShell({
    steps,
    currentStep,
    onStepClick,
    trackLabel,
    children,
    onBack,
    onNext,
    backLabel = 'Back',
    nextLabel,
    nextLoading = false,
    nextDisabled = false,
}: WizardShellProps) {
    const activeStep = steps[currentStep];

    return (
        <div
            className={cn(
                'mx-auto flex w-full max-w-7xl flex-col px-4 pb-8 sm:px-6 lg:px-6',
                'h-[min(720px,calc(100dvh-12rem))] min-h-[600px]',
            )}
        >
            {/* Mobile — horizontal scroll step strip */}
            <div className="mb-4 shrink-0 lg:hidden">
                {trackLabel && (
                    <p className="mb-2 truncate text-xs font-medium text-textSecondary">{trackLabel}</p>
                )}
                <div className="overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-lenis-prevent>
                    <ol className="flex min-w-min gap-2">
                        {steps.map((step, index) => {
                            const isActive = currentStep === index;
                            const isCompleted = index < currentStep;

                            return (
                                <li key={step.id}>
                                    <button
                                        type="button"
                                        onClick={() => onStepClick(index)}
                                        className={cn(
                                            'flex items-center gap-2 rounded-full border px-3 py-1.5 whitespace-nowrap transition-colors',
                                            isActive && 'border-primary/40 bg-primary/10',
                                            !isActive && isCompleted && 'border-border bg-surfaceAlt/80',
                                            !isActive && !isCompleted && 'border-border bg-surface opacity-80',
                                        )}
                                    >
                                        <StepIcon step={step} index={index} currentStep={currentStep} compact />
                                        <span className={cn('text-xs font-medium', isActive ? 'text-text' : 'text-textSecondary')}>
                                            {step.label}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-5 lg:flex-row lg:gap-6">
                {/* Desktop — vertical step rail */}
                <aside className="hidden h-full w-64 shrink-0 flex-col gap-4 pr-2 xl:w-72 lg:flex">
                    <ISTClock />
                    <nav className="relative min-h-0 flex-1 overflow-y-auto" aria-label="Wizard steps">
                        {/* Line runs behind icon centres only — not through step labels or card bg */}
                        <div className="pointer-events-none absolute inset-x-0 top-7 bottom-7 flex px-2" aria-hidden>
                            <div className="relative w-10">
                                <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border" />
                            </div>
                        </div>
                        {steps.map((step, index) => {
                            const isActive = currentStep === index;
                            const isCompleted = index < currentStep;

                            return (
                                <button
                                    key={step.id}
                                    type="button"
                                    onClick={() => onStepClick(index)}
                                    className={cn(
                                        'relative flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-200',
                                        isActive && 'bg-surface ring-1 ring-border',
                                        !isActive && 'hover:bg-surfaceAlt/80',
                                    )}
                                >
                                    <StepIcon step={step} index={index} currentStep={currentStep} />
                                    <span
                                        className={cn(
                                            'relative z-[1] min-w-0 flex-1 truncate text-sm font-medium',
                                            isActive ? 'text-text' : 'text-textSecondary',
                                        )}
                                    >
                                        {step.label}
                                    </span>
                                </button>
                            );
                        })}
                    </nav>
                </aside>

                {/* Main panel — fixed height, all steps share this frame */}
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface">
                    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
                        <div className="min-w-0">
                            <p className="truncate text-base font-semibold text-text">{activeStep?.label}</p>
                            <p className="text-sm text-textSecondary">
                                Step {currentStep + 1} of {steps.length}
                            </p>
                        </div>
                        {trackLabel && (
                            <span className="hidden max-w-[min(100%,280px)] shrink-0 truncate rounded-md border border-border bg-surfaceAlt px-3 py-1.5 text-sm font-medium text-text sm:inline-block">
                                {trackLabel}
                            </span>
                        )}
                    </div>

                    <div
                        className="min-h-0 flex-1 overflow-y-auto px-5 py-5 custom-scrollbar"
                        data-lenis-prevent
                    >
                        {children}
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-4">
                        <Button type="button" variant="ghost" onClick={onBack}>
                            {backLabel}
                        </Button>
                        <Button
                            type="button"
                            onClick={onNext}
                            loading={nextLoading}
                            disabled={nextDisabled || nextLoading}
                        >
                            {nextLabel}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
