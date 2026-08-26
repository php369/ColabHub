import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DashedEmptyRegion } from '@/components/ui/DashedEmptyRegion';
import { EmptyStateVariant } from '@/components/ui/EmptyState';
import { Table, TableBody, TableHeader } from '@/components/ui/table';
import { cn } from '@/lib/utils';

export type ModuleTableState = 'loading' | 'error' | 'empty' | 'ready';

interface ModuleScrollTableProps {
  state: ModuleTableState;
  header: ReactNode;
  children: ReactNode;
  emptyVariant?: EmptyStateVariant;
  emptyTitle: string;
  emptyDescription: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * Fill-height module table: outer flex child scrolls, thead stays frozen.
 * Uses Table noScrollContainer so sticky header binds to this scroll box,
 * not a nested overflow wrapper.
 */
export function ModuleScrollTable({
  state,
  header,
  children,
  emptyVariant = 'empty',
  emptyTitle,
  emptyDescription,
  onRetry,
  className,
}: ModuleScrollTableProps) {
  const showDashed = state !== 'ready';

  return (
    <div
      className={cn(
        'hidden min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface md:flex',
        className
      )}
    >
      <div
        className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]"
        style={{ scrollbarGutter: 'stable' }}
      >
        {showDashed ? (
          <DashedEmptyRegion
            variant={state === 'error' ? 'error' : emptyVariant}
            title={state === 'loading' ? 'Loading…' : emptyTitle}
            description={state === 'loading' ? 'Fetching the latest records.' : emptyDescription}
            size="lg"
            className="h-full min-h-[280px] rounded-none border-0 bg-transparent"
            action={
              state === 'error' && onRetry ? (
                <Button size="sm" onClick={onRetry}>Retry</Button>
              ) : state === 'loading' ? (
                <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden />
              ) : undefined
            }
          />
        ) : (
          <Table noScrollContainer className="w-full">
            <TableHeader className="sticky top-0 z-10 bg-surface shadow-[inset_0_-1px_0_0_var(--border)]">
              {header}
            </TableHeader>
            <TableBody>{children}</TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
