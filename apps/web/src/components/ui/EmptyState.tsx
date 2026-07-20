import { ReactNode } from 'react';
import { Inbox, AlertTriangle, Clock, FilterX, LucideIcon } from 'lucide-react';
import { cn } from '../../utils/cn';

/**
 * The reason a surface is empty — forces callers to pick one instead of
 * defaulting to a generic "No X yet" (O2: loading / error / truly-empty must
 * be three distinct states). `empty` must only be rendered once a fetch has
 * actually settled with zero results — never while loading or after a failed
 * fetch (use `error` for that, with a retry `action`).
 */
export type EmptyStateVariant = 'empty' | 'error' | 'not-yet-open' | 'filtered-out';

export type EmptyStateTheme =
  | 'slate' | 'amber' | 'emerald' | 'indigo' | 'cyan' | 'violet' | 'orange' | 'teal' | 'blue' | 'rose';

export type EmptyStateSize = 'sm' | 'md' | 'lg';

interface EmptyStateProps {
  variant: EmptyStateVariant;
  title: string;
  description: string;
  subDescription?: string;
  icon?: LucideIcon;
  theme?: EmptyStateTheme;
  subtitle?: string;
  action?: ReactNode;
  /** `sm` = compact inline (lists, panels); `md`/`lg` = the full treatment. */
  size?: EmptyStateSize;
  className?: string;
}

const VARIANT_DEFAULTS: Record<EmptyStateVariant, { icon: LucideIcon; theme: EmptyStateTheme }> = {
  empty: { icon: Inbox, theme: 'slate' },
  error: { icon: AlertTriangle, theme: 'rose' },
  'not-yet-open': { icon: Clock, theme: 'amber' },
  'filtered-out': { icon: FilterX, theme: 'slate' },
};

const THEME_ICON_COLOR: Record<EmptyStateTheme, string> = {
  slate: 'text-slate-400 dark:text-slate-500',
  amber: 'text-amber-500 dark:text-amber-400',
  emerald: 'text-emerald-500 dark:text-emerald-400',
  indigo: 'text-indigo-500 dark:text-indigo-400',
  cyan: 'text-cyan-500 dark:text-cyan-400',
  violet: 'text-violet-500 dark:text-violet-400',
  orange: 'text-orange-500 dark:text-orange-400',
  teal: 'text-teal-500 dark:text-teal-400',
  blue: 'text-blue-500 dark:text-blue-400',
  rose: 'text-rose-500 dark:text-rose-400',
};

export function EmptyState({
  variant,
  title,
  description,
  subDescription,
  icon,
  theme,
  action,
  size = 'md',
  className,
}: EmptyStateProps) {
  const defaults = VARIANT_DEFAULTS[variant];
  const Icon = icon ?? defaults.icon;
  const iconColor = THEME_ICON_COLOR[theme ?? defaults.theme];

  if (size === 'sm') {
    return (
      <div className={cn('flex flex-col items-center justify-center text-center py-10 px-6 gap-3', className)}>
        <div className={cn('p-3 rounded-xl bg-slate-100 dark:bg-slate-800', iconColor)}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <p className="font-medium text-slate-700 dark:text-slate-200">{title}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm">{description}</p>
          {subDescription && (
            <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm">{subDescription}</p>
          )}
        </div>
        {action && <div className="mt-1">{action}</div>}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'w-full max-w-lg mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40',
        size === 'lg' ? 'p-10' : 'p-8',
        className
      )}
    >
      <div className="flex flex-col items-center text-center gap-4">
        <div className={cn('p-4 rounded-2xl bg-slate-100 dark:bg-slate-800', iconColor)}>
          <Icon className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h2>
          <p className="text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            {description}
          </p>
          {subDescription && (
            <p className="text-slate-400 dark:text-slate-500 text-sm max-w-md mx-auto">
              {subDescription}
            </p>
          )}
        </div>
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  );
}
