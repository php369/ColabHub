import { Skeleton } from '../../../components/ui/skeleton';
import { TrackCardSkeleton } from './TrackCardSkeleton';

function FeaturedMetricTileSkeleton() {
    return (
        <div className="relative overflow-hidden rounded-xl border border-border bg-surface p-4 ring-1 ring-inset ring-border/60 sm:p-5">
            <div className="flex items-start justify-between gap-3">
                <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
                <Skeleton className="h-5 w-14 rounded-full" />
            </div>
            <Skeleton className="mt-4 h-8 w-24 rounded-lg sm:h-9" />
            <Skeleton className="mt-2 h-4 w-32 rounded" />
            <Skeleton className="mt-1 h-3 w-40 rounded" />
        </div>
    );
}

function OverviewCardHeaderSkeleton({ titleWidth }: { titleWidth: string }) {
    return (
        <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
                <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                <div className="space-y-1.5">
                    <Skeleton className={`h-4 ${titleWidth} rounded`} />
                    <Skeleton className="h-3 w-28 rounded" />
                </div>
            </div>
            <Skeleton className="h-8 w-20 shrink-0 rounded-md" />
        </div>
    );
}

function FeedbackOverviewCardSkeleton() {
    return (
        <div className="flex h-full w-full flex-col rounded-xl border border-border bg-surface p-4 sm:p-5">
            <OverviewCardHeaderSkeleton titleWidth="w-36" />
            <div className="min-h-0 flex-1 space-y-2">
                {[1, 2, 3].map(i => (
                    <div key={i} className="flex gap-3 rounded-lg border border-border/60 bg-surfaceAlt/30 p-3">
                        <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                        <div className="min-w-0 flex-1 space-y-2">
                            <Skeleton className="h-4 w-3/4 rounded" />
                            <Skeleton className="h-3 w-1/2 rounded" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

function PromoOverviewCardSkeleton() {
    return (
        <div className="flex h-full w-full flex-col rounded-xl border border-border bg-surface p-4 sm:p-5">
            <OverviewCardHeaderSkeleton titleWidth="w-32" />
            <div className="min-h-0 flex-1 space-y-2">
                {[1, 2].map(i => (
                    <Skeleton key={i} className="h-[52px] w-full rounded-lg" />
                ))}
            </div>
        </div>
    );
}

function OnboardingPipelineSkeleton() {
    return (
        <aside className="flex h-full min-h-0 w-full flex-col rounded-xl border border-border bg-surface p-4 sm:p-5 lg:max-w-[280px] lg:justify-self-end xl:max-w-[300px]">
            <Skeleton className="mb-1 h-4 w-36 rounded" />
            <Skeleton className="mb-4 h-3 w-44 rounded" />
            <ol className="flex min-h-0 flex-1 flex-col justify-between">
                {[1, 2, 3, 4, 5].map(i => (
                    <li key={i} className="relative flex gap-2.5 sm:gap-3">
                        {i < 5 && (
                            <div
                                className="absolute left-[13px] top-7 bottom-0 w-px bg-border"
                                aria-hidden
                            />
                        )}
                        <Skeleton className="relative z-[1] h-7 w-7 shrink-0 rounded-full" />
                        <div className="min-w-0 flex-1 space-y-1.5 pb-0">
                            <Skeleton className="h-3.5 w-24 rounded" />
                            <Skeleton className="h-2.5 w-16 rounded" />
                        </div>
                    </li>
                ))}
            </ol>
        </aside>
    );
}

/** Institute detail block skeleton — reusable while fleet stats load. */
export function AdminInstituteDetailSkeleton({ includeHeader = true }: { includeHeader?: boolean }) {
    return (
        <div className="space-y-4">
            {includeHeader && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Skeleton className="h-7 w-36 rounded-lg" />
                    <Skeleton className="h-9 w-[min(100%,240px)] rounded-lg" />
                </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[1, 2, 3, 4, 5, 6].map(i => (
                    <div
                        key={i}
                        className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-surface px-4 py-4 sm:px-5 sm:py-5"
                    >
                        <Skeleton className="mb-3 h-9 w-9 rounded-lg" />
                        <div>
                            <Skeleton className="h-7 w-12 rounded-lg sm:h-8" />
                            <Skeleton className="mt-2 h-4 w-20 rounded" />
                        </div>
                    </div>
                ))}
            </div>
            <TrackCardSkeleton />
        </div>
    );
}

/** Full global-admin home skeleton — mirrors AdminPlatformHero + institute detail. */
export function AdminHomeSkeleton() {
    return (
        <div className="space-y-8 animate-in fade-in duration-500 motion-reduce:animate-none">
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-stretch">
                <div className="flex min-h-0 flex-col gap-4 xl:h-full">
                    <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
                        {[1, 2, 3].map(i => (
                            <FeaturedMetricTileSkeleton key={i} />
                        ))}
                    </div>
                    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-5 lg:items-stretch">
                        <div className="flex lg:col-span-3">
                            <FeedbackOverviewCardSkeleton />
                        </div>
                        <div className="flex lg:col-span-2">
                            <PromoOverviewCardSkeleton />
                        </div>
                    </div>
                </div>
                <OnboardingPipelineSkeleton />
            </div>

            <section>
                <AdminInstituteDetailSkeleton />
            </section>
        </div>
    );
}
