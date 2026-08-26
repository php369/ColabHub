import { Skeleton } from '../../../components/ui/skeleton';
import { CompactCardSkeleton } from './CompactCardSkeleton';
import { TrackCardSkeleton } from './TrackCardSkeleton';

export function AdminHomeSkeleton() {
    return (
        <div className="space-y-8 animate-in fade-in duration-500 motion-reduce:animate-none">
            <div className="flex flex-wrap gap-2 sm:gap-3">
                {[1, 2, 3].map(i => (
                    <CompactCardSkeleton key={i} className="min-w-[140px] flex-1 sm:flex-none sm:min-w-[180px]" />
                ))}
            </div>

            <div className="space-y-3">
                <Skeleton className="h-5 w-36 rounded-lg" />
                <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
                    {[1, 2, 3, 4].map(i => (
                        <div key={i} className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <Skeleton className="h-3.5 w-24 rounded" />
                                <Skeleton className="h-3.5 w-8 rounded" />
                            </div>
                            <Skeleton className="h-2 w-full rounded-full" />
                        </div>
                    ))}
                </div>
            </div>

            <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Skeleton className="h-5 w-32 rounded-lg" />
                    <Skeleton className="h-9 w-[200px] rounded-lg" />
                </div>
                <div className="flex flex-wrap gap-2">
                    {[1, 2, 3].map(i => (
                        <CompactCardSkeleton key={i} className="min-w-[100px] flex-1 sm:flex-none sm:min-w-[120px]" />
                    ))}
                </div>
                <TrackCardSkeleton />
            </div>
        </div>
    );
}
