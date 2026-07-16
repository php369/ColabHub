import { Skeleton } from './skeleton';
import { cn } from '@/lib/utils';

/**
 * Composed skeleton primitives (P9A.1) — the shapes the surface sweeps drop in
 * wherever a spinner used to live. All are static-height so the real content
 * replaces them without layout shift (O4/O5): match the primitive to the
 * content's shape, don't center a pulse in an empty div.
 */

/** One dashboard stat card: label line + big number + caption. */
export function SkeletonStatCard({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-2xl border border-slate-200/60 bg-white p-5 space-y-3', className)}>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-8 w-16" />
      <Skeleton className="h-3 w-32" />
    </div>
  );
}

/** A row of stat cards. */
export function SkeletonStatRow({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn('grid gap-4 grid-cols-2 lg:grid-cols-4', className)}>
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonStatCard key={i} />
      ))}
    </div>
  );
}

/** Table placeholder: header row + N body rows of M columns. */
export function SkeletonTable({
  rows = 5,
  cols = 4,
  className,
}: {
  rows?: number;
  cols?: number;
  className?: string;
}) {
  return (
    <div className={cn('rounded-2xl border border-slate-200/60 bg-white overflow-hidden', className)}>
      <div className="flex gap-4 px-5 py-3.5 border-b border-slate-100 bg-slate-50/60">
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4 px-5 py-4 border-b border-slate-50 last:border-b-0">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cn('h-4 flex-1', c === 0 && 'max-w-[40%]')} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** One list card: title + two meta lines (matches notification/application rows). */
export function SkeletonListCard({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-xl border border-slate-200/60 bg-white p-4 space-y-2', className)}>
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-24" />
    </div>
  );
}

/** A stack of list cards. */
export function SkeletonList({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn('space-y-3', className)}>
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonListCard key={i} />
      ))}
    </div>
  );
}

/** Form placeholder: N label+field pairs plus a submit-button block. */
export function SkeletonFormBlock({
  fields = 3,
  className,
}: {
  fields?: number;
  className?: string;
}) {
  return (
    <div className={cn('rounded-2xl border border-slate-200/60 bg-white p-6 space-y-5', className)}>
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      ))}
      <Skeleton className="h-10 w-32 rounded-lg" />
    </div>
  );
}

/** Page header placeholder: title + subtitle line. */
export function SkeletonPageHeader({ className }: { className?: string }) {
  return (
    <div className={cn('space-y-2 py-2', className)}>
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
    </div>
  );
}
