import { Skeleton } from '../../../components/ui/skeleton';
import { cn } from '../../../utils/cn';

/** Inline card placeholder — billing, activity, institute stats. */
export function CompactCardSkeleton({ className }: { className?: string }) {
    return (
        <div className={cn('flex items-center gap-3 rounded-lg border border-border bg-surface p-4', className)}>
            <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4 max-w-[180px] rounded-lg" />
                <Skeleton className="h-3 w-1/2 max-w-[120px] rounded-lg" />
            </div>
            <Skeleton className="hidden h-5 w-14 shrink-0 rounded-full sm:block" />
        </div>
    );
}
