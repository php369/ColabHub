import { Skeleton } from '../../components/ui/skeleton';
import { StudentPageContent } from '../../components/layout/PageEmptyRegion';

/** Submission portal loading — matches app content rail. */
export function SubmissionPageSkeleton() {
  return (
    <StudentPageContent className="space-y-8 animate-in fade-in duration-500 motion-reduce:animate-none">
      <div className="space-y-4">
        <Skeleton className="h-8 w-48 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,280px)_1fr]">
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-[400px] w-full rounded-lg border border-border" />
      </div>
    </StudentPageContent>
  );
}

/** Meetings tabs loading — matches app content rail. */
export function MeetingsPageSkeleton() {
  return (
    <>
      <div className="sticky top-0 z-20 -mx-4 lg:-mx-8 px-4 lg:px-14 -mt-6 lg:-mt-8 pt-6 lg:pt-14 pb-6 bg-surface">
        <div className="max-w-6xl mx-auto">
          <Skeleton className="h-9 w-40 rounded-lg" />
        </div>
      </div>
      <StudentPageContent className="space-y-6 animate-in fade-in duration-500 motion-reduce:animate-none">
        <Skeleton className="h-10 w-full max-w-xs rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </StudentPageContent>
    </>
  );
}
