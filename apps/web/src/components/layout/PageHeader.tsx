import { ReactNode } from 'react';
import { Breadcrumb } from '../ui/Breadcrumb';
import { cn } from '../../utils/cn';

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  breadcrumbItems?: { label: string; path?: string }[];
  actions?: ReactNode;
  className?: string;
}

/**
 * Shared page-title/breadcrumb block (D7.0 primitive — R23/R26). Pages stop
 * hand-rolling their own `<h1>`/breadcrumb markup and their own outer
 * `min-h-screen p-* max-w-* mx-auto` wrapper (AppLayout already owns
 * padding/width/scroll — that redundant per-page wrapping, with different
 * one-off values per author, is R15's actual source, not a page-by-page
 * styling gap). Sticky within AppLayout's scroll container so the title
 * stays pinned while page content scrolls beneath it; `-mx-8 px-8` cancels
 * and reapplies AppLayout's own `p-8` so the sticky header still reaches
 * full width (covering the padding gutters) instead of leaving scrolled
 * content visible in strips on either side.
 *
 * Type scale (R26, also documented in SIGNAL_DESIGN_SYSTEM.md): this is the
 * page-title level (`text-3xl font-bold`) — every section/card heading
 * beneath it must use a smaller level (`text-lg font-semibold` or below),
 * never larger.
 */
export function PageHeader({ title, description, icon, breadcrumbItems, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('sticky top-0 z-10 -mx-8 px-8 pb-6 pt-1 bg-surface', className)}>
      {breadcrumbItems && breadcrumbItems.length > 1 && (
        <Breadcrumb items={breadcrumbItems} className="mb-4" />
      )}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {icon && (
            <div className="p-3 bg-primary rounded-2xl shadow-lg shadow-primary/20 text-primary-foreground flex-shrink-0">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-3xl font-bold text-text tracking-tight truncate">{title}</h1>
            {description && <p className="text-textSecondary text-sm mt-1">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
      </div>
    </div>
  );
}
