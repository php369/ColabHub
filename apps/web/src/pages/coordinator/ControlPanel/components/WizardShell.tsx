import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../../utils/cn';
import { Button } from '../../../../components/ui/Button';
import { ISTClock } from '../../../../components/ui/ISTClock';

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
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pb-6 sm:px-6 lg:flex-row lg:gap-6 lg:px-6 md:h-[calc(100vh-11rem)] md:overflow-hidden">
            {/* Step rail */}
            <aside
                className="flex w-full shrink-0 flex-col gap-3 lg:w-56 xl:w-60 md:h-full md:overflow-y-auto md:pr-1"
                data-lenis-prevent
            >
                <ISTClock compact />
                <nav className="relative space-y-0.5" aria-label="Wizard steps">
                    <div className="absolute bottom-2 left-[1.125rem] top-2 w-px bg-border" aria-hidden />
                    {steps.map((step, index) => {
                        const Icon = step.icon;
                        const isActive = currentStep === index;
                        const isCompleted = index < currentStep;
                        const showColor = isActive || isCompleted;

                        return (
                            <button
                                key={step.id}
                                type="button"
                                onClick={() => onStepClick(index)}
                                className={cn(
                                    'relative flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-200',
                                    isActive && 'bg-surface ring-1 ring-border',
                                    !isActive && 'hover:bg-surfaceAlt/80',
                                    !isActive && !isCompleted && 'opacity-70',
                                )}
                            >
                                <div
                                    className={cn(
                                        'relative z-[1] flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold',
                                        !showColor && 'bg-surfaceAlt text-textSecondary',
                                    )}
                                    style={showColor && step.color ? { backgroundColor: step.color, color: 'white' } : undefined}
                                >
                                    <Icon className="h-4 w-4" />
                                </div>
                                <span
                                    className={cn(
                                        'relative z-[1] truncate text-xs font-medium sm:text-sm',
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

            {/* Main panel */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface md:h-full">
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-text truncate">{activeStep?.label}</p>
                        <p className="text-xs text-textSecondary">
                            Step {currentStep + 1} of {steps.length}
                        </p>
                    </div>
                    {trackLabel && (
                        <span className="hidden shrink-0 rounded-md border border-border bg-surfaceAlt px-2.5 py-1 text-xs font-medium text-text sm:inline-block">
                            {trackLabel}
                        </span>
                    )}
                </div>

                <div
                    className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5 custom-scrollbar"
                    data-lenis-prevent
                >
                    {children}
                </div>

                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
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
    );
}
