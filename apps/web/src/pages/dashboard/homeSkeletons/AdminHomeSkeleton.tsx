import { Skeleton } from '../../../components/ui/skeleton';
import { CompactCardSkeleton } from './CompactCardSkeleton';
import { TrackCardSkeleton } from './TrackCardSkeleton';

export function AdminHomeSkeleton() {
    return (
        <div className="space-y-8 animate-in fade-in duration-500 motion-reduce:animate-none">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-stretch lg:gap-5">
                <div className="flex flex-col gap-2">
                    {[1, 2, 3].map(i => (
                        <CompactCardSkeleton key={i} className="flex-1" />
                    ))}
                </div>
                <div className="rounded-lg border border-border bg-surface p-4 sm:p-5 space-y-4">
                    <Skeleton className="h-5 w-40 rounded-lg" />
                    {[1, 2, 3, 4].map(i => (
                        <div key={i} className="flex gap-3">
                            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
                            <div className="flex-1 space-y-2 pb-2">
                                <Skeleton className="h-3.5 w-28 rounded" />
                                <Skeleton className="h-2.5 w-20 rounded" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Skeleton className="h-5 w-32 rounded-lg" />
                    <Skeleton className="h-9 w-[200px] rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {[1, 2, 3, 4, 5, 6].map(i => (
                        <CompactCardSkeleton key={i} />
                    ))}
                </div>
                <TrackCardSkeleton />
            </div>
        </div>
    );
}
