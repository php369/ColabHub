import { Skeleton } from '../ui/skeleton';

export function DashboardPageSkeleton() {
  return (
    <div className="space-y-8 p-6 w-full animate-in fade-in duration-500">
      {/* Header Skeleton */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 py-4 border-b border-border">
        <div className="space-y-4 w-full md:w-1/2">
          <Skeleton className="h-10 w-2/3 md:w-3/4 max-w-sm rounded-lg" />
          <Skeleton className="h-4 w-1/2 md:w-1/3 rounded-lg" />
        </div>
        <div className="w-full md:w-auto mt-4 md:mt-0 flex justify-end">
          <Skeleton className="h-12 w-32 rounded-xl" />
        </div>
      </div>

      {/* Stats/Summary Grid Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-surface rounded-xl border border-border p-6">
            <div className="flex justify-between items-start mb-4">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
            <Skeleton className="h-8 w-1/2 mb-2 rounded-lg" />
            <Skeleton className="h-4 w-3/4 rounded-lg" />
          </div>
        ))}
      </div>

      {/* Main Content Area Skeleton - Two Columns Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Column */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-surface rounded-xl border border-border p-6 min-h-[300px]">
             <div className="flex justify-between items-center mb-6">
               <Skeleton className="h-6 w-1/3 rounded-lg" />
               <Skeleton className="h-8 w-24 rounded-lg" />
             </div>
             <div className="space-y-4">
               {[1, 2, 3, 4].map((j) => (
                 <Skeleton key={j} className="h-16 w-full rounded-lg" />
               ))}
             </div>
          </div>
        </div>

        {/* Side Column */}
        <div className="space-y-6">
          <div className="bg-surface rounded-xl border border-border p-6 min-h-[300px]">
             <Skeleton className="h-6 w-1/2 rounded-lg mb-6" />
             <div className="space-y-4">
               <Skeleton className="h-12 w-full rounded-lg" />
               <Skeleton className="h-12 w-full rounded-lg" />
               <Skeleton className="h-12 w-full rounded-lg" />
             </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Student home loading skeleton — mirrors header, metrics, and track workspace. */
export function StudentDashboardSkeleton() {
  return (
    <div className="space-y-8 p-6 w-full animate-in fade-in duration-500 motion-reduce:animate-none">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 py-4 border-b border-border">
        <div className="space-y-3 w-full md:w-1/2">
          <Skeleton className="h-9 w-48 rounded-lg" />
          <Skeleton className="h-4 w-32 rounded-lg" />
        </div>
        <Skeleton className="h-12 w-40 rounded-lg" />
      </div>

      <Skeleton className="h-24 w-full rounded-lg" />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-lg border border-border bg-surface p-4">
            <Skeleton className="h-9 w-9 rounded-lg mb-3" />
            <Skeleton className="h-7 w-12 rounded-lg mb-2" />
            <Skeleton className="h-3 w-20 rounded-lg" />
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="border-b border-border p-5 sm:p-6 space-y-4">
          <Skeleton className="h-4 w-16 rounded-lg" />
          <Skeleton className="h-7 w-56 rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
        <div className="grid grid-cols-1 gap-4 p-5 sm:p-6 md:grid-cols-2">
          <div className="rounded-lg border border-border p-5 space-y-3">
            <Skeleton className="h-5 w-40 rounded-lg" />
            <Skeleton className="h-4 w-full rounded-lg" />
            <Skeleton className="h-9 w-36 rounded-lg" />
          </div>
          <div className="rounded-lg border border-border p-5 space-y-3">
            <Skeleton className="h-5 w-36 rounded-lg" />
            <Skeleton className="h-2.5 w-full rounded-full" />
            {[1, 2, 3].map((j) => (
              <Skeleton key={j} className="h-10 w-full rounded-md" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
