import { Skeleton } from '../../components/ui/skeleton';
import { RAIL } from '../../utils/publicLayout';

/**
 * Mirrors LegalPageLayout's real structure (nav bar, eyebrow + title +
 * right-aligned "Updated" meta, left TOC rail, divided sections) so the
 * loading→loaded swap doesn't visibly change the page's shape.
 */
export function LegalPageSkeleton() {
  return (
    <div className="min-h-screen bg-background text-text">
      {/* Nav placeholder — same height/border as the real elevated PublicNav. */}
      <div className="border-b border-border">
        <div className={`${RAIL} flex h-20 items-center justify-between`}>
          <Skeleton className="h-7 w-32 rounded-md" />
          <Skeleton className="hidden h-9 w-64 rounded-full md:block" />
        </div>
      </div>

      <div className={`${RAIL} py-10 sm:py-14`}>
        {/* Document header */}
        <div className="border-b border-border pb-10">
          <Skeleton className="h-4 w-40 rounded-md" />
          <div className="mt-3 flex items-baseline justify-between gap-6">
            <Skeleton className="h-11 w-3/4 max-w-md rounded-md sm:h-12" />
            <Skeleton className="hidden h-4 w-28 rounded-md sm:block" />
          </div>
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
