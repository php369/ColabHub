import { Skeleton } from '../../../components/ui/skeleton';

/** Application loading — mirrors PathChoice header + option cards. */
export function ApplicationPhaseSkeleton() {
  return (
    <div className="space-y-6 animate-in fade-in duration-500 motion-reduce:animate-none">
      <div className="mx-auto max-w-md space-y-3 text-center">
        <Skeleton className="mx-auto h-6 w-56 rounded-lg" />
        <Skeleton className="mx-auto h-4 w-72 max-w-full rounded-lg" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {[1, 2].map((i) => (
          <div key={i} className="space-y-3 rounded-lg border border-border bg-surface p-6">
            <Skeleton className="h-6 w-6 rounded-md" />
            <Skeleton className="h-5 w-28 rounded-lg" />
            <Skeleton className="h-4 w-full rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
