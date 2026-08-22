import type { ReactNode } from 'react';
import { Inbox, type LucideIcon } from 'lucide-react';
import { EmptyState, type EmptyStateVariant } from './EmptyState';
import { cn } from '../../utils/cn';

interface DashedEmptyRegionProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  action?: ReactNode;
  variant?: EmptyStateVariant;
  className?: string;
  /** Taller region for primary tab empties. */
  size?: 'md' | 'lg';
}

/**
 * Full-bleed dashed subsection empty — matches student Home Recent applications.
 * Content is optically centred inside the dashed boundary.
 */
export function DashedEmptyRegion({
  title,
  description,
  icon,
  action,
  variant = 'empty',
  className,
  size = 'md',
}: DashedEmptyRegionProps) {
  return (
    <div
      className={cn(
        'flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 px-6 py-10',
        size === 'lg' ? 'min-h-[280px] sm:min-h-[320px]' : 'min-h-[220px] sm:min-h-[260px]',
        className
      )}
    >
      <EmptyState
        variant={variant}
        size="sm"
        icon={icon ?? Inbox}
        title={title}
        description={description}
        action={action}
      />
    </div>
  );
}
