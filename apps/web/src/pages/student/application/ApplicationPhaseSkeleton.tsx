import { Skeleton } from '../../../components/ui/skeleton';

/** Application phase loading — mirrors PathChoice header + option cards. */
export function ApplicationPhaseSkeleton() {
  return (
    <div className="space-y-6 animate-in fade-in duration-500 motion-reduce:animate-none">
      <div className="flex flex-col gap-3 border-b border-border pb-4">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-4 w-72 rounded-lg" />
      </div>
      <div className="space-y-4">
        <Skeleton className="h-3 w-24 rounded-lg mx-auto" />
        <Skeleton className="h-8 w-80 max-w-full rounded-lg mx-auto" />
        <Skeleton className="h-4 w-96 max-w-full rounded-lg mx-auto" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {[1, 2].map((i) => (
          <div key={i} className="rounded-lg border border-border bg-surface p-6 space-y-3">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-5 w-32 rounded-lg" />
            <Skeleton className="h-4 w-full rounded-lg" />
            <Skeleton className="h-4 w-4/5 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
