import { ReactNode } from 'react';
import { cn } from '../../utils/cn';

/** WCAG 2.1 AA minimum hit-target size — apply to icon buttons / nav toggles on touch surfaces. */
export const TOUCH_TARGET_CLASS = 'min-h-[44px] min-w-[44px]';

interface WideTableWrapperProps {
  children: ReactNode;
  className?: string;
}

/**
 * Standard wrapper for tables wider than the mobile viewport: scrolls
 * horizontally in its own container instead of pushing the page (D22 — no
 * horizontal page scroll). Full per-table card-collapse variants are a
 * per-surface decision made in the sweep phases (9A.6/9A.7), not here.
 */
export function WideTableWrapper({ children, className }: WideTableWrapperProps) {
  return (
    <div className={cn('w-full overflow-x-auto rounded-xl border border-slate-200', className)}>
      {children}
    </div>
  );
}
