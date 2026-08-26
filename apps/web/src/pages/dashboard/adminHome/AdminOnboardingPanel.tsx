import { Building2 } from 'lucide-react';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { OnboardingPipeline } from '../homeSkeletons/OnboardingPipeline';
import { cn } from '../../../utils/cn';

interface PipelineStage {
    stage: string;
    label: string;
    count: number;
}

interface AdminOnboardingPanelProps {
    stages: PipelineStage[];
    className?: string;
}

/** Narrow onboarding pipeline column for global admin home. */
export function AdminOnboardingPanel({ stages, className }: AdminOnboardingPanelProps) {
    const funnelTotal = stages.reduce((sum, s) => sum + s.count, 0);

    return (
        <aside
            className={cn(
                'flex h-full min-h-0 w-full flex-col rounded-xl border border-border bg-surface p-4 sm:p-5 lg:max-w-[280px] lg:justify-self-end xl:max-w-[300px]',
                className
            )}
        >
            <h2 className="mb-1 font-heading text-sm font-bold tracking-tight text-text">
                Onboarding pipeline
            </h2>
            <p className="mb-4 text-xs text-textSecondary">
                Institutes moving through setup
            </p>

            {funnelTotal === 0 ? (
                <DashedEmptyRegion
                    className="min-h-0 flex-1 border-0 bg-transparent py-4"
                    icon={Building2}
                    title="Nothing in flight"
                    description="New sign-ups will show up here."
                />
            ) : (
                <OnboardingPipeline stages={stages} compact fillHeight className="min-h-0 flex-1" />
            )}
        </aside>
    );
}
