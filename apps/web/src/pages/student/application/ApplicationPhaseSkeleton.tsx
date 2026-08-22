import { Skeleton } from '../../../components/ui/skeleton';
import { PageEmptyRegion, StudentPageRoot } from '../../../components/layout/PageEmptyRegion';

/**
 * Application loading — calm centred shell (no real "Applications" PageHeader).
 * Two spaced path cards only; vertically centred in the app card.
 */
export function ApplicationPhaseSkeleton() {
  return (
    <StudentPageRoot>
      <PageEmptyRegion>
        <div className="mx-auto w-full max-w-2xl animate-in fade-in duration-500 motion-reduce:animate-none">
          <div className="flex flex-col items-center gap-8">
            <div className="flex w-full max-w-sm flex-col items-center gap-3">
              <Skeleton className="h-6 w-48 rounded-lg" />
              <Skeleton className="h-4 w-64 max-w-full rounded-lg" />
            </div>
            <div className="grid w-full gap-5 sm:grid-cols-2">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="flex flex-col gap-4 rounded-lg border border-border bg-surface/40 p-6"
                >
                  <Skeleton className="h-6 w-6 rounded-md" />
                  <Skeleton className="h-5 w-28 rounded-lg" />
                  <Skeleton className="h-4 w-full rounded-lg" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </PageEmptyRegion>
    </StudentPageRoot>
  );
}
