import type { ReactNode } from 'react';
import { Skeleton } from '../../components/ui/skeleton';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';

/** Calm, vertically centred loading shells — mirrors student Pass 4 contract. */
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

export function FacultyProjectsPageSkeleton() {
  return (
    <CenteredSkeletonShell>
      <div className="flex flex-col items-center gap-8">
        <Skeleton className="h-7 w-40 rounded-lg" />
        <div className="grid w-full gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-44 rounded-lg" />
          <Skeleton className="h-44 rounded-lg" />
          <Skeleton className="h-44 rounded-lg sm:col-span-2 lg:col-span-1" />
        </div>
      </div>
    </CenteredSkeletonShell>
  );
}

export function FacultyApplicationsPageSkeleton() {
  return (
    <CenteredSkeletonShell>
      <div className="flex flex-col items-center gap-8">
        <Skeleton className="h-7 w-36 rounded-lg" />
        <Skeleton className="h-10 w-64 max-w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </div>
    </CenteredSkeletonShell>
  );
}

export function FacultyAssessmentPageSkeleton() {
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

export function FacultyMeetingsPageSkeleton() {
  return (
    <CenteredSkeletonShell>
      <div className="flex flex-col items-center gap-8">
        <Skeleton className="h-7 w-32 rounded-lg" />
        <Skeleton className="h-36 w-full rounded-lg" />
      </div>
    </CenteredSkeletonShell>
  );
}

export function FacultyPanelDutiesPageSkeleton() {
  return (
    <CenteredSkeletonShell>
      <div className="flex flex-col items-center gap-8">
        <Skeleton className="h-7 w-36 rounded-lg" />
        <Skeleton className="h-28 w-full rounded-lg" />
      </div>
    </CenteredSkeletonShell>
  );
}
