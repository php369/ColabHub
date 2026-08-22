import type { ReactNode } from 'react';
import { Skeleton } from '../../components/ui/skeleton';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';

/**
 * Calm, vertically centred loading shells — no real PageHeader title, generous
 * gaps, few blocks. Mirrors empty-card placement in the app card.
 */
function CenteredSkeletonShell({ children }: { children: ReactNode }) {
  return (
    <StudentPageRoot>
      <PageEmptyRegion>
        <div className="mx-auto w-full max-w-xl animate-in fade-in duration-500 motion-reduce:animate-none">
          {children}
        </div>
      </PageEmptyRegion>
    </StudentPageRoot>
  );
}

/** Submission — one title bar + one panel. */
export function SubmissionPageSkeleton() {
  return (
    <CenteredSkeletonShell>
      <div className="flex flex-col items-center gap-8">
        <Skeleton className="h-7 w-36 rounded-lg" />
        <Skeleton className="h-44 w-full rounded-lg" />
      </div>
    </CenteredSkeletonShell>
  );
}

/** Meetings — title + one list block. */
export function MeetingsPageSkeleton() {
  return (
    <CenteredSkeletonShell>
      <div className="flex flex-col items-center gap-8">
        <Skeleton className="h-7 w-32 rounded-lg" />
        <Skeleton className="h-36 w-full rounded-lg" />
      </div>
    </CenteredSkeletonShell>
  );
}

/** Assessment — title + two spaced dossier rows. */
export function AssessmentPageSkeleton() {
  return (
    <CenteredSkeletonShell>
      <div className="flex flex-col items-center gap-8">
        <Skeleton className="h-7 w-36 rounded-lg" />
        <div className="flex w-full flex-col gap-5">
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
      </div>
    </CenteredSkeletonShell>
  );
}
