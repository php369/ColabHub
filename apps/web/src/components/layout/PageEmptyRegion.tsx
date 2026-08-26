import { ReactNode } from 'react';
import { cn } from '../../utils/cn';

interface PageEmptyRegionProps {
  children: ReactNode;
  /**
   * `full` — no PageHeader above; fill and centre in the main app content card.
   * `belowHeader` — PageHeader already rendered; centre in remaining pane.
   */
  variant?: 'full' | 'belowHeader';
  className?: string;
}

/**
 * Centres EmptyState / calm skeletons in the framed app content card (not the
 * full viewport including sidebar). Parent must be StudentPageRoot (or another
 * flex-1 column) inside AppLayout's min-h-full flex column so flex-1 resolves.
 */
export function PageEmptyRegion({ children, variant = 'full', className }: PageEmptyRegionProps) {
  return (
    <div
      className={cn(
        'flex w-full flex-1 flex-col items-center justify-center',
        variant === 'full' ? 'lg:px-6 lg:pb-6' : 'py-8',
        className
      )}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-center px-0">
        {children}
      </div>
    </div>
  );
}

/** Standard student page content rail below PageHeader. */
export function StudentPageContent({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('lg:px-6 lg:pb-6', className)}>
      <div className="mx-auto max-w-6xl">{children}</div>
    </div>
  );
}

/**
 * Page root that fills the app card height so PageEmptyRegion / skeletons can
 * centre vertically. Relies on AppLayout's content wrapper being
 * `flex min-h-full flex-col`.
 */
export function StudentPageRoot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-0 flex-1 flex-col', className)}>
      {children}
    </div>
  );
}

/** Standard admin / ops content rail below PageHeader (56px horizontal alignment). */
export function AdminPageContent({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('lg:px-6 lg:pb-6', className)}>
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </div>
  );
}

/**
 * Fill-height page root — table modules scroll internally; the app card must not.
 * Pair with PageHeader `fillHeight` and AppLayout fill-height route detection.
 */
export function FillHeightPageRoot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-0 flex-1 flex-col overflow-hidden', className)}>
      {children}
    </div>
  );
}
