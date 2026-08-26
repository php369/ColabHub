import { Skeleton } from '../../../components/ui/skeleton';
import { TrackCardSkeleton } from './TrackCardSkeleton';

export function AdminHomeSkeleton() {
    return (
        <div className="space-y-8 animate-in fade-in duration-500 motion-reduce:animate-none">
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-start">
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {[1, 2, 3].map(i => (
                            <div key={i} className="rounded-xl border border-border bg-surface p-4 sm:p-5">
                                <Skeleton className="h-10 w-10 rounded-xl" />
                                <Skeleton className="mt-4 h-8 w-24 rounded-lg" />
                                <Skeleton className="mt-2 h-4 w-32 rounded" />
                                <Skeleton className="mt-1 h-3 w-40 rounded" />
                            </div>
                        ))}
                    </div>
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
                        <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 lg:col-span-3 space-y-3">
                            <Skeleton className="h-5 w-36 rounded" />
                            {[1, 2, 3].map(i => (
                                <Skeleton key={i} className="h-16 w-full rounded-lg" />
                            ))}
                        </div>
                        <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 lg:col-span-2 space-y-3">
                            <Skeleton className="h-5 w-32 rounded" />
                            {[1, 2].map(i => (
                                <Skeleton key={i} className="h-14 w-full rounded-lg" />
                            ))}
                        </div>
                    </div>
                </div>
                <div className="w-full rounded-xl border border-border bg-surface p-4 sm:p-5 lg:max-w-[280px] xl:max-w-[300px] space-y-3">
                    <Skeleton className="h-5 w-36 rounded" />
                    {[1, 2, 3, 4, 5].map(i => (
                        <div key={i} className="flex gap-3">
                            <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
                            <div className="flex-1 space-y-2">
                                <Skeleton className="h-3.5 w-24 rounded" />
                                <Skeleton className="h-2.5 w-16 rounded" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Skeleton className="h-6 w-36 rounded-lg" />
                    <Skeleton className="h-9 w-[220px] rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {[1, 2, 3, 4, 5, 6].map(i => (
                        <div key={i} className="rounded-xl border border-border bg-surface p-4 sm:p-5">
                            <Skeleton className="h-9 w-9 rounded-lg" />
                            <Skeleton className="mt-3 h-7 w-12 rounded-lg" />
                            <Skeleton className="mt-2 h-4 w-20 rounded" />
                        </div>
                    ))}
                </div>
                <TrackCardSkeleton />
            </div>
        </div>
    );
}
