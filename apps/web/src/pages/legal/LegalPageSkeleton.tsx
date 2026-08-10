import { Skeleton } from '../../components/ui/skeleton';

/**
 * Mirrors LegalPageLayout's real structure (top action pills, hairline-
 * separated document header, left TOC rail, divided sections) so the
 * loading→loaded swap doesn't visibly change the page's shape.
 */
export function LegalPageSkeleton() {
  return (
    <div className="min-h-screen bg-background text-text">
      <div className="mx-auto w-full max-w-5xl px-6 py-8 sm:py-12">
        {/* Top actions */}
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-32 rounded-full" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-20 rounded-full" />
            <Skeleton className="h-8 w-20 rounded-full" />
          </div>
        </div>

        {/* Document header */}
        <div className="mt-10 border-b border-border pb-10 sm:mt-14">
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="h-6 w-40 rounded-full" />
          </div>
          <Skeleton className="mt-5 h-11 w-3/4 max-w-md rounded-md sm:h-12" />
          <div className="mt-4 space-y-2">
            <Skeleton className="h-4 w-full max-w-xl rounded-md" />
            <Skeleton className="h-4 w-2/3 max-w-md rounded-md" />
          </div>
        </div>

        {/* TOC + sections */}
        <div className="grid grid-cols-1 gap-10 pt-10 lg:grid-cols-12">
          <div className="hidden lg:col-span-4 lg:block">
            <Skeleton className="h-4 w-24 rounded-md" />
            <div className="mt-4 space-y-2.5 border-l border-border pl-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-4 rounded-md" style={{ width: `${85 - (i % 3) * 15}%` }} />
              ))}
            </div>
          </div>

          <div className="lg:col-span-8">
            <div className="divide-y divide-border">
              {Array.from({ length: 4 }).map((_, secIdx) => (
                <div key={secIdx} className="py-8 first:pt-0">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="h-[18px] w-[18px] rounded-sm shrink-0" />
                    <Skeleton className="h-6 w-56 rounded-md" />
                  </div>
                  <div className="mt-4 space-y-2.5">
                    <Skeleton className="h-4 w-full rounded-md" />
                    <Skeleton className="h-4 w-[94%] rounded-md" />
                    <Skeleton className="h-4 w-[82%] rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
