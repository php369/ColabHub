import { CheckCircle2, Circle } from 'lucide-react';
import { cn } from '../../../utils/cn';
import type { PhaseState } from './types';

interface ApplicationProgressStripProps {
  state: PhaseState;
  isAccepted: boolean;
}

const STEPS = [
  { key: 'path', label: 'Path' },
  { key: 'group', label: 'Group' },
  { key: 'apply', label: 'Apply' },
  { key: 'decision', label: 'Decision' },
] as const;

export function ApplicationProgressStrip({ state, isAccepted }: ApplicationProgressStripProps) {
  const path = state.enrollment.applicationPath;
  const needsGroup = path === 'group';
  const hasGroup = !!state.group;
  const hasApplications = state.applications.length > 0;

  const completed = {
    path: !!path,
    group: !needsGroup || hasGroup || isAccepted,
    apply: hasApplications || isAccepted,
    decision: isAccepted,
  };

  const activeKey = isAccepted
    ? 'decision'
    : hasApplications
      ? 'apply'
      : needsGroup && !hasGroup
        ? 'group'
        : path
          ? 'apply'
          : 'path';

  return (
    <nav aria-label="Application progress" className="rounded-lg border border-border bg-surface px-4 py-3 sm:px-5">
      <ol className="flex flex-wrap items-center gap-2 sm:gap-0 sm:justify-between">
        {STEPS.map((step, i) => {
          const done = completed[step.key];
          const active = step.key === activeKey;
          const hidden = step.key === 'group' && !needsGroup;
          if (hidden) return null;

          return (
            <li key={step.key} className="flex items-center gap-2 sm:flex-1 sm:justify-center">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 text-xs font-medium sm:text-sm',
                  done ? 'text-primary' : active ? 'text-text' : 'text-textSecondary',
                )}
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                ) : (
                  <Circle className={cn('h-4 w-4 shrink-0', active && 'text-primary')} aria-hidden />
                )}
                {step.label}
              </span>
              {i < STEPS.length - 1 && step.key !== 'decision' && !(step.key === 'group' && !needsGroup) && (
                <span className="hidden sm:block h-px flex-1 max-w-8 bg-border mx-2 last:hidden" aria-hidden />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
