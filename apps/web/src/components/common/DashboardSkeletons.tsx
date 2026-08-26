import { Skeleton } from '../ui/skeleton';

export function DashboardPageSkeleton() {
  return (
    <div className="space-y-8 w-full animate-in fade-in duration-500 motion-reduce:animate-none">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-lg border border-border bg-surface p-4">
            <Skeleton className="h-8 w-8 rounded-md mb-3" />
            <Skeleton className="h-6 w-12 rounded-lg mb-2" />
            <Skeleton className="h-3 w-24 rounded-lg" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="border-b border-border p-5 sm:p-6 space-y-4">
          <Skeleton className="h-7 w-48 rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
        <div className="grid grid-cols-1 gap-4 p-5 sm:p-6 md:grid-cols-2">
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

/** Student home loading skeleton — priority action, panel card, track workspace. */
export function StudentDashboardSkeleton() {
  return (
    <div className="space-y-8 pb-4 w-full animate-in fade-in duration-500 motion-reduce:animate-none">
      <Skeleton className="h-20 w-full rounded-lg" />

      <div className="rounded-lg border border-border bg-surface p-5 space-y-3">
        <Skeleton className="h-5 w-32 rounded-lg" />
        <Skeleton className="h-4 w-full max-w-md rounded-lg" />
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="border-b border-border px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <Skeleton className="h-6 w-40 rounded-lg sm:h-7 sm:w-48" />
            <Skeleton className="h-9 w-[200px] rounded-lg" />
          </div>
          <div className="mt-4 flex gap-3 overflow-hidden">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="flex shrink-0 flex-col items-center gap-1.5">
                <Skeleton className="h-8 w-8 rounded-full" />
                <Skeleton className="h-2.5 w-16 rounded" />
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 p-5 sm:p-6 md:grid-cols-2">
          <Skeleton className="h-36 rounded-lg" />
          <Skeleton className="h-36 rounded-lg" />
        </div>
      </div>

      <div className="rounded-lg border border-dashed border-border bg-surface/40 px-6 py-10">
        <div className="mx-auto flex max-w-sm flex-col items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <Skeleton className="h-4 w-40 rounded-lg" />
          <Skeleton className="h-3 w-56 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
