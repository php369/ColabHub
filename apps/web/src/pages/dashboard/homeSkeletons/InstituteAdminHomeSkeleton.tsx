import { CompactCardSkeleton } from './CompactCardSkeleton';
import { TrackCardSkeleton } from './TrackCardSkeleton';

export function InstituteAdminHomeSkeleton() {
    return (
        <div className="space-y-6 animate-in fade-in duration-500 motion-reduce:animate-none">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                <CompactCardSkeleton />
                <CompactCardSkeleton />
            </div>
            <TrackCardSkeleton />
        </div>
    );
}
