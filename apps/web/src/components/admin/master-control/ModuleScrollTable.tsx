import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState, EmptyStateVariant } from '@/components/ui/EmptyState';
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
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain px-1 pb-1 pt-0.5 md:[scrollbar-gutter:stable]">
        {showDashed ? (
          <div className="flex h-full min-h-[280px] flex-col items-center justify-center px-4 py-10">
            <EmptyState
              variant={state === 'error' ? 'error' : emptyVariant}
              size="sm"
              title={state === 'loading' ? 'Loading…' : emptyTitle}
              description={state === 'loading' ? 'Fetching the latest records.' : emptyDescription}
              action={
                state === 'error' && onRetry ? (
                  <Button size="sm" onClick={onRetry}>Retry</Button>
                ) : state === 'loading' ? (
                  <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden />
                ) : undefined
              }
            />
          </div>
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
