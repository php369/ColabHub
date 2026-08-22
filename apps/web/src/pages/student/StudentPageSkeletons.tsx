import { Skeleton } from '../../components/ui/skeleton';
import { StudentPageContent } from '../../components/layout/PageEmptyRegion';

/** Calm submission loading — title + short rail + one panel. */
export function SubmissionPageSkeleton() {
  return (
    <StudentPageContent className="space-y-6 animate-in fade-in duration-500 motion-reduce:animate-none">
      <Skeleton className="h-8 w-40 rounded-lg" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,220px)_1fr]">
        <div className="space-y-2">
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
        <Skeleton className="h-56 w-full rounded-lg" />
      </div>
    </StudentPageContent>
  );
}

/** Calm meetings loading — title + one list block. */
export function MeetingsPageSkeleton() {
  return (
    <StudentPageContent className="space-y-6 animate-in fade-in duration-500 motion-reduce:animate-none">
      <Skeleton className="h-8 w-36 rounded-lg" />
      <Skeleton className="h-10 w-64 max-w-full rounded-lg" />
      <Skeleton className="h-28 w-full rounded-lg" />
      <Skeleton className="h-28 w-full rounded-lg" />
    </StudentPageContent>
  );
}

/** Calm assessment loading — title + two dossier rows. */
export function AssessmentPageSkeleton() {
  return (
    <StudentPageContent className="space-y-6 animate-in fade-in duration-500 motion-reduce:animate-none">
      <Skeleton className="h-8 w-40 rounded-lg" />
      <Skeleton className="h-24 w-full max-w-4xl mx-auto rounded-lg" />
      <div className="mx-auto max-w-4xl space-y-3">
        <Skeleton className="h-20 w-full rounded-lg" />
        <Skeleton className="h-20 w-full rounded-lg" />
      </div>
    </StudentPageContent>
  );
}
