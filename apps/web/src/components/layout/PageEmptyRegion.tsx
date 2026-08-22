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
 * Centres EmptyState in the framed app content card (not the full viewport
 * including sidebar). Parent page root should be `flex min-h-full flex-col`
 * so `flex-1` can consume remaining card height.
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
      <div className="flex w-full max-w-6xl flex-col items-center justify-center px-0 mx-auto">
        {children}
      </div>
    </div>
  );
}

/** Standard student page content rail below PageHeader. */
export function StudentPageContent({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('lg:px-6 lg:pb-6', className)}>
      <div className="max-w-6xl mx-auto">{children}</div>
    </div>
  );
}

/** Page root that lets PageEmptyRegion fill the app card height. */
export function StudentPageRoot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-full flex-col', className)}>
      {children}
    </div>
  );
}
