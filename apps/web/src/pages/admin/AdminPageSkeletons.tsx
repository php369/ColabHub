import { Skeleton } from '@/components/ui/skeleton';
import { FillHeightPageRoot } from '@/components/layout/PageEmptyRegion';

/** Content rail — matches PageHeader + lg:px-6 lg:pb-6 + max-w-6xl. */
function AdminContentRail({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:px-6 lg:pb-6">
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </div>
  );
}

function AdminHeaderSkeleton({ withAction = false }: { withAction?: boolean }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-9 rounded-lg" />
        <Skeleton className="h-8 w-48 rounded-lg sm:h-9" />
      </div>
      {withAction && <Skeleton className="h-10 w-full rounded-lg sm:w-[220px]" />}
    </div>
  );
}

function TablePanelSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-6 w-36 rounded" />
        <div className="flex gap-2">
          <Skeleton className="h-10 w-full rounded-lg sm:w-56" />
          <Skeleton className="h-10 w-28 rounded-lg" />
        </div>
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-40 rounded" />
              <Skeleton className="h-3 w-56 max-w-full rounded" />
            </div>
            <Skeleton className="h-6 w-20 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EligibilityUploadSkeleton() {
  return (
    <>
      <AdminHeaderSkeleton withAction />
      <AdminContentRail>
        <div className="space-y-6">
          <div className="flex gap-2">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-8 w-24 rounded-full" />
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-40 w-full rounded-lg border border-dashed border-border" />
        </div>
      </AdminContentRail>
    </>
  );
}

export function FeedbackPageSkeleton() {
  return (
    <>
      <AdminHeaderSkeleton />
      <AdminContentRail>
        <TablePanelSkeleton rows={6} />
      </AdminContentRail>
    </>
  );
}

export function PromoCodesPageSkeleton() {
  return (
    <>
      <AdminHeaderSkeleton withAction />
      <AdminContentRail>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-lg" />
          ))}
        </div>
      </AdminContentRail>
    </>
  );
}

export function InstituteEnrolmentsSkeleton() {
  return (
    <>
      <AdminHeaderSkeleton />
      <AdminContentRail>
        <div className="space-y-3">
          <Skeleton className="h-10 w-72 max-w-full rounded-lg" />
          <Skeleton className="h-28 w-full rounded-lg" />
          <Skeleton className="h-28 w-full rounded-lg" />
        </div>
      </AdminContentRail>
    </>
  );
}

/** Frozen institute-admin DNS verification page — progress stepper + record cards. */
export function VerifyDomainPageSkeleton() {
  return (
    <AdminContentRail>
      <div className="space-y-10">
        <Skeleton className="h-16 w-full rounded-lg" />
        <div className="space-y-3">
          <Skeleton className="h-5 w-24 rounded" />
          <Skeleton className="h-8 w-64 max-w-full rounded" />
          <Skeleton className="h-4 w-96 max-w-full rounded" />
          <Skeleton className="mt-5 h-24 w-full rounded-lg" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-5 w-28 rounded" />
          <Skeleton className="h-8 w-72 max-w-full rounded" />
          <Skeleton className="h-4 w-full max-w-lg rounded" />
          <Skeleton className="mt-5 h-48 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
      </div>
    </AdminContentRail>
  );
}

export function NotificationChannelsSkeleton() {
  return (
    <>
      <AdminHeaderSkeleton withAction />
      <AdminContentRail>
        <div className="space-y-4">
          <Skeleton className="h-10 w-full max-w-md rounded-lg" />
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      </AdminContentRail>
    </>
  );
}

export function TermPlanListSkeleton() {
  return (
    <>
      <AdminHeaderSkeleton withAction />
      <AdminContentRail>
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
      </AdminContentRail>
    </>
  );
}

/** Master Control / Institute Registry — tabs + toolbar + table inside content rail. */
export function MasterControlPageSkeleton() {
  return (
    <FillHeightPageRoot>
      <AdminHeaderSkeleton withAction />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:px-6 lg:pb-6">
        <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col">
          <div className="mb-3 flex gap-2 overflow-hidden">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-9 w-28 shrink-0 rounded-lg" />
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-surface">
            <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
              <Skeleton className="h-6 w-32 rounded" />
              <div className="flex gap-2">
                <Skeleton className="h-10 w-56 rounded-lg" />
                <Skeleton className="h-10 w-28 rounded-lg" />
              </div>
            </div>
            <div className="divide-y divide-border p-0">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="flex items-center gap-4 px-4 py-3">
                  <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                  <Skeleton className="h-4 flex-1 max-w-xs rounded" />
                  <Skeleton className="h-6 w-16 rounded-md" />
                  <Skeleton className="h-4 w-20 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </FillHeightPageRoot>
  );
}
