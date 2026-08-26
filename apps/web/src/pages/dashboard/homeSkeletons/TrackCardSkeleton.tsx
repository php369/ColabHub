import { Skeleton } from '../../../components/ui/skeleton';

/** Mirrors the shared Track Card shell — header, timeline, two-column body, DOM footer. */
export function TrackCardSkeleton() {
    return (
        <section className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="border-b border-border px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-2">
                        <Skeleton className="h-6 w-40 rounded-lg sm:h-7 sm:w-48" />
                        <Skeleton className="h-3.5 w-28 rounded-lg" />
                    </div>
                    <Skeleton className="h-9 w-[200px] rounded-lg" />
                </div>
                <div className="mt-4 flex gap-3 overflow-hidden">
                    {[1, 2, 3, 4, 5].map(i => (
                        <div key={i} className="flex shrink-0 flex-col items-center gap-1.5">
                            <Skeleton className="h-8 w-8 rounded-full" />
                            <Skeleton className="h-2.5 w-16 rounded" />
                            <Skeleton className="h-3 w-20 rounded" />
                        </div>
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 p-5 sm:p-6 md:grid-cols-2">
                <div className="rounded-lg border border-border p-5 space-y-3">
                    <Skeleton className="h-5 w-32 rounded-lg" />
                    <Skeleton className="h-8 w-16 rounded-lg" />
                    <Skeleton className="h-1.5 w-full rounded-full" />
                </div>
                <div className="rounded-lg border border-border p-5 space-y-3">
                    <Skeleton className="h-5 w-24 rounded-lg" />
                    <Skeleton className="h-8 w-12 rounded-lg" />
                </div>
            </div>

            <div className="border-t border-border p-5 sm:p-6 space-y-3">
                <Skeleton className="h-4 w-36 rounded-lg" />
                <Skeleton className="h-2.5 w-full rounded-full" />
            </div>
        </section>
    );
}
