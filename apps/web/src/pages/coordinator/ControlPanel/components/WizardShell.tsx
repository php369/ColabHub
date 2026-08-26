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
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 pb-8 sm:px-6 lg:flex-row lg:gap-6 lg:px-6">
            {/* Step rail */}
            <aside
                className="flex w-full shrink-0 flex-col gap-4 border-border lg:w-64 lg:border-r lg:pr-5 xl:w-72"
            >
                <ISTClock />
                <nav className="relative space-y-1" aria-label="Wizard steps">
                    <div className="absolute bottom-3 left-[1.1875rem] top-3 w-px bg-border" aria-hidden />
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
                                    'relative flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors duration-200',
                                    isActive && 'bg-surface ring-1 ring-border',
                                    !isActive && 'hover:bg-surfaceAlt/80',
                                    !isActive && !isCompleted && 'opacity-75',
                                )}
                            >
                                <div
                                    className={cn(
                                        'relative z-[1] flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold',
                                        !showColor && 'bg-surfaceAlt text-textSecondary',
                                    )}
                                    style={showColor && step.color ? { backgroundColor: step.color, color: 'white' } : undefined}
                                >
                                    <Icon className="h-5 w-5" />
                                </div>
                                <span
                                    className={cn(
                                        'relative z-[1] truncate text-sm font-medium',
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

            {/* Main panel — fixed min-height so steps don't resize the shell */}
            <div className="flex min-h-[560px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface lg:min-h-[620px]">
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
                    <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-text">{activeStep?.label}</p>
                        <p className="text-sm text-textSecondary">
                            Step {currentStep + 1} of {steps.length}
                        </p>
                    </div>
                    {trackLabel && (
                        <span className="hidden shrink-0 rounded-md border border-border bg-surfaceAlt px-3 py-1.5 text-sm font-medium text-text sm:inline-block">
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
    );
}
