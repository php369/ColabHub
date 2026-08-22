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
  slate: 'text-muted-foreground',
  amber: 'text-warning',
  emerald: 'text-success',
  indigo: 'text-primary',
  cyan: 'text-info',
  violet: 'text-primary',
  orange: 'text-warning',
  teal: 'text-secondary',
  blue: 'text-primary',
  rose: 'text-error',
};

export function EmptyState({
  variant,
  title,
  description,
  subDescription,
  icon,
  theme,
  subtitle,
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
        <Icon className={cn('h-5 w-5', iconColor)} />
        <div className="space-y-1">
          {subtitle && (
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{subtitle}</p>
          )}
          <p className="font-medium text-text">{title}</p>
          <p className="text-sm text-textSecondary max-w-sm">{description}</p>
          {subDescription && (
            <p className="text-xs text-muted-foreground max-w-sm">{subDescription}</p>
          )}
        </div>
        {action && <div className="mt-1">{action}</div>}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'w-full max-w-lg mx-auto rounded-lg border border-dashed border-border bg-surface/40',
        size === 'lg' ? 'p-10 sm:p-12' : 'p-8',
        className
      )}
    >
      <div className="flex flex-col items-center text-center gap-4">
        <Icon className={cn(size === 'lg' ? 'h-9 w-9' : 'h-8 w-8', iconColor)} strokeWidth={1.5} />
        <div className="space-y-2">
          {subtitle && (
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{subtitle}</p>
          )}
          <h2 className="text-xl font-semibold text-text font-heading [text-wrap:pretty]">
            {title}
          </h2>
          <p className="text-textSecondary max-w-sm mx-auto">
            {description}
          </p>
          {subDescription && (
            <p className="text-muted-foreground text-sm max-w-md mx-auto">
              {subDescription}
            </p>
          )}
        </div>
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  );
}
