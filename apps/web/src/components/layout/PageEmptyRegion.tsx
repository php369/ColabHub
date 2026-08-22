import { ReactNode } from 'react';
import { cn } from '../../utils/cn';

interface PageEmptyRegionProps {
  children: ReactNode;
  /**
   * `full` — no PageHeader above; centre in the main app content column.
   * `belowHeader` — PageHeader already rendered; centre in remaining pane.
   */
  variant?: 'full' | 'belowHeader';
  className?: string;
}

/** Centres EmptyState in the app content card, not the full viewport including sidebar. */
export function PageEmptyRegion({ children, variant = 'full', className }: PageEmptyRegionProps) {
  return (
    <div
      className={cn(
        'flex w-full flex-col items-center justify-center',
        variant === 'full'
          ? 'min-h-[min(520px,calc(100dvh-11rem))] lg:px-6 lg:pb-6'
          : 'min-h-[min(440px,calc(100dvh-15rem))] py-8',
        className
      )}
    >
      <div className="w-full max-w-6xl mx-auto flex flex-col items-center justify-center px-0">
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
