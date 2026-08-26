import { Skeleton } from '../../../components/ui/skeleton';
import { TrackCardSkeleton } from './TrackCardSkeleton';

export function FacultyHomeSkeleton() {
    return (
        <div className="space-y-8 pb-4 animate-in fade-in duration-500 motion-reduce:animate-none">
            <TrackCardSkeleton />
            <div className="space-y-4">
                {[1, 2, 3, 4].map(i => (
                    <div key={i} className="rounded-lg border border-dashed border-border bg-surface/40 px-6 py-10">
                        <div className="mx-auto flex max-w-sm flex-col items-center gap-3">
                            <Skeleton className="h-9 w-9 rounded-lg" />
                            <Skeleton className="h-4 w-36 rounded-lg" />
                            <Skeleton className="h-3 w-48 rounded-lg" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
