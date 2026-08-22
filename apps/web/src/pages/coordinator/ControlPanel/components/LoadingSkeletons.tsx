
import { Skeleton } from "@/components/ui/skeleton";

export function WindowsListSkeleton() {
    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between rounded-lg border border-border bg-surfaceAlt p-4">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-6 w-12 rounded-full" />
            </div>
            {[1, 2, 3].map(groupIndex => (
                <div key={groupIndex} className="space-y-3">
                    <Skeleton className="h-6 w-28 rounded-md" />
                    <div className="space-y-2">
                        {[1, 2].map(cardIndex => (
                            <div key={cardIndex} className="flex gap-4 rounded-lg border border-border bg-surface p-4">
                                <div className="flex-1 space-y-2">
                                    <Skeleton className="h-4 w-40" />
                                    <Skeleton className="h-3 w-56" />
                                </div>
                                <Skeleton className="h-9 w-9 rounded-lg" />
                            </div>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}

export function AssignmentsHeaderSkeleton() {
    return (
        <div className="mb-6 rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-col gap-4 xl:flex-row">
                <Skeleton className="h-10 flex-1 rounded-lg" />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Skeleton className="h-10 w-full rounded-lg sm:w-[130px]" />
                    <Skeleton className="h-10 w-full rounded-lg sm:w-[130px]" />
                    <Skeleton className="h-10 w-full rounded-lg sm:w-[130px]" />
                </div>
            </div>
        </div>
    );
}

export function PanelsSkeleton() {
    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[1, 2, 3, 4].map(i => (
                    <Skeleton key={i} className="h-20 rounded-lg" />
                ))}
            </div>
            <AssignmentsHeaderSkeleton />
            <EvaluatorListSkeleton />
        </div>
    );
}

export function EvaluatorListSkeleton() {
    return (
        <div className="space-y-3">
            {[1, 2, 3, 4].map(i => (
                <Skeleton key={i} className="h-24 w-full rounded-lg" />
            ))}
        </div>
    );
}

export function WizardSkeleton() {
    return (
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pb-6 lg:flex-row lg:px-6 md:h-[calc(100vh-11rem)]">
            <div className="w-full space-y-3 lg:w-56">
                <Skeleton className="h-12 rounded-lg" />
                {[1, 2, 3, 4].map(i => (
                    <Skeleton key={i} className="h-10 rounded-lg" />
                ))}
            </div>
            <div className="flex min-h-[320px] flex-1 flex-col overflow-hidden rounded-lg border border-border">
                <Skeleton className="h-14 shrink-0" />
                <Skeleton className="flex-1 m-4 rounded-lg" />
                <Skeleton className="h-14 shrink-0" />
            </div>
        </div>
    );
}

export function ExtensionsSkeleton() {
    return (
        <div className="space-y-3">
            {[1, 2].map(i => (
                <Skeleton key={i} className="h-24 w-full rounded-lg" />
            ))}
        </div>
    );
}
