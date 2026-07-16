import { ReactNode, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Inbox, AlertTriangle, Clock, FilterX, LucideIcon } from 'lucide-react';
import { GradientBorderBox } from './GradientBorderBox';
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
  /** `sm` = compact inline (lists, panels); `md`/`lg` = the full hero treatment. */
  size?: EmptyStateSize;
  className?: string;
}

const VARIANT_DEFAULTS: Record<EmptyStateVariant, { icon: LucideIcon; theme: EmptyStateTheme; subtitle: string }> = {
  empty: { icon: Inbox, theme: 'slate', subtitle: 'NOTHING HERE YET' },
  error: { icon: AlertTriangle, theme: 'rose', subtitle: 'SOMETHING WENT WRONG' },
  'not-yet-open': { icon: Clock, theme: 'amber', subtitle: 'NOT OPEN YET' },
  'filtered-out': { icon: FilterX, theme: 'slate', subtitle: 'NO MATCHES' },
};

const THEME_COLORS: Record<EmptyStateTheme, {
  bg: string; text: string; iconBg: string; iconRing: string; sparkleBg: string; line: string; dot: string;
}> = {
  slate: {
    bg: 'bg-slate-500/10 dark:bg-slate-600/10', text: 'text-slate-600 dark:text-slate-400',
    iconBg: 'bg-slate-100 dark:bg-slate-800/60', iconRing: 'ring-slate-400/20', sparkleBg: 'bg-slate-400/30',
    line: 'bg-slate-300 dark:bg-slate-700', dot: 'bg-slate-400',
  },
  amber: {
    bg: 'bg-amber-500/10 dark:bg-amber-600/10', text: 'text-amber-600 dark:text-amber-400',
    iconBg: 'bg-amber-100 dark:bg-amber-900/30', iconRing: 'ring-amber-500/20', sparkleBg: 'bg-amber-400/30',
    line: 'bg-amber-300 dark:bg-amber-800', dot: 'bg-amber-500',
  },
  emerald: {
    bg: 'bg-emerald-500/10 dark:bg-emerald-600/10', text: 'text-emerald-600 dark:text-emerald-400',
    iconBg: 'bg-emerald-100 dark:bg-emerald-900/30', iconRing: 'ring-emerald-500/20', sparkleBg: 'bg-emerald-400/30',
    line: 'bg-emerald-300 dark:bg-emerald-800', dot: 'bg-emerald-500',
  },
  indigo: {
    bg: 'bg-indigo-500/10 dark:bg-indigo-600/10', text: 'text-indigo-600 dark:text-indigo-400',
    iconBg: 'bg-indigo-100 dark:bg-indigo-900/30', iconRing: 'ring-indigo-500/20', sparkleBg: 'bg-indigo-400/30',
    line: 'bg-indigo-300 dark:bg-indigo-800', dot: 'bg-indigo-500',
  },
  cyan: {
    bg: 'bg-cyan-500/10 dark:bg-cyan-600/10', text: 'text-cyan-600 dark:text-cyan-400',
    iconBg: 'bg-cyan-100 dark:bg-cyan-900/30', iconRing: 'ring-cyan-500/20', sparkleBg: 'bg-cyan-400/30',
    line: 'bg-cyan-300 dark:bg-cyan-800', dot: 'bg-cyan-500',
  },
  violet: {
    bg: 'bg-violet-500/10 dark:bg-violet-600/10', text: 'text-violet-600 dark:text-violet-400',
    iconBg: 'bg-violet-100 dark:bg-violet-900/30', iconRing: 'ring-violet-500/20', sparkleBg: 'bg-violet-400/30',
    line: 'bg-violet-300 dark:bg-violet-800', dot: 'bg-violet-500',
  },
  orange: {
    bg: 'bg-orange-500/10 dark:bg-orange-600/10', text: 'text-orange-600 dark:text-orange-400',
    iconBg: 'bg-orange-100 dark:bg-orange-900/30', iconRing: 'ring-orange-500/20', sparkleBg: 'bg-orange-400/30',
    line: 'bg-orange-300 dark:bg-orange-800', dot: 'bg-orange-500',
  },
  teal: {
    bg: 'bg-teal-500/10 dark:bg-teal-600/10', text: 'text-teal-600 dark:text-teal-400',
    iconBg: 'bg-teal-100 dark:bg-teal-900/30', iconRing: 'ring-teal-500/20', sparkleBg: 'bg-teal-400/30',
    line: 'bg-teal-300 dark:bg-teal-800', dot: 'bg-teal-500',
  },
  blue: {
    bg: 'bg-blue-500/10 dark:bg-blue-600/10', text: 'text-blue-600 dark:text-blue-400',
    iconBg: 'bg-blue-100 dark:bg-blue-900/30', iconRing: 'ring-blue-500/20', sparkleBg: 'bg-blue-400/30',
    line: 'bg-blue-300 dark:bg-blue-800', dot: 'bg-blue-500',
  },
  rose: {
    bg: 'bg-rose-500/10 dark:bg-rose-600/10', text: 'text-rose-600 dark:text-rose-400',
    iconBg: 'bg-rose-100 dark:bg-rose-900/30', iconRing: 'ring-rose-500/20', sparkleBg: 'bg-rose-400/30',
    line: 'bg-rose-300 dark:bg-rose-800', dot: 'bg-rose-500',
  },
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
  const colors = THEME_COLORS[theme ?? defaults.theme];
  const resolvedSubtitle = subtitle ?? defaults.subtitle;

  // Stable per-mount blob layout (not re-randomized on every render).
  const blobs = useMemo(
    () => Array.from({ length: size === 'sm' ? 0 : 6 }, () => ({
      width: Math.random() * 300 + 200,
      height: Math.random() * 300 + 200,
      left: `${Math.random() * 100}%`,
      top: `${Math.random() * 100}%`,
      dx: Math.random() * 200 - 100,
      dy: Math.random() * 200 - 100,
      duration: Math.random() * 15 + 15,
    })),
    [size]
  );

  if (size === 'sm') {
    return (
      <div className={cn('flex flex-col items-center justify-center text-center py-10 px-6 gap-3', className)}>
        <div className={cn('p-3 rounded-2xl ring-1', colors.iconBg, colors.text, colors.iconRing)}>
          <Icon className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <p className="font-semibold text-slate-700 dark:text-slate-200">{title}</p>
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
        'relative w-full max-w-2xl mx-auto overflow-hidden rounded-[2.5rem] border bg-white/5 dark:bg-slate-900/5 backdrop-blur-sm shadow-xl border-slate-200 dark:border-slate-800',
        size === 'lg' ? 'p-8 md:p-12' : 'p-8',
        className
      )}
    >
      <div className="absolute inset-0 z-0 opacity-50">
        {blobs.map((b, i) => (
          <motion.div
            key={i}
            className={cn('absolute rounded-full blur-[80px]', colors.bg)}
            style={{ width: b.width, height: b.height, left: b.left, top: b.top }}
            animate={{ x: [0, b.dx, 0], y: [0, b.dy, 0], scale: [1, 1.2, 1] }}
            transition={{ duration: b.duration, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="relative z-10 w-full flex flex-col items-center text-center"
      >
        <GradientBorderBox
          gradient="accent"
          glow
          rounded="3xl"
          padding="md"
          className="bg-white/90 dark:bg-slate-900/95 backdrop-blur-xl border-none shadow-2xl w-full max-w-lg"
        >
          <div className="flex flex-col items-center gap-8 py-4">
            <div className="relative">
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 60, repeat: Infinity, ease: 'linear' }}
                className={cn('absolute -inset-8 rounded-full blur-2xl opacity-20', colors.sparkleBg)}
              />
              <div className={cn('relative p-6 rounded-3xl ring-1', colors.iconBg, colors.text, colors.iconRing)}>
                <Icon className="w-12 h-12" />
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {title}
              </h2>
              <div className="flex items-center justify-center gap-2">
                <span className={cn('h-px w-8', colors.line)} />
                <span className={cn('font-bold uppercase tracking-widest text-xs', colors.text)}>{resolvedSubtitle}</span>
                <span className={cn('h-px w-8', colors.line)} />
              </div>
              <p className="text-slate-600 dark:text-slate-400 text-lg leading-relaxed max-w-sm mx-auto font-medium">
                {description}
              </p>
              {subDescription && (
                <p className="text-slate-500 dark:text-slate-500 text-sm max-w-md mx-auto">
                  {subDescription}
                </p>
              )}
              {action && <div className="mt-4">{action}</div>}
            </div>

            <div className="pt-4">
              <div className="flex gap-1 justify-center">
                {[0, 1, 2].map((i) => (
                  <motion.div
                    key={i}
                    animate={{ scale: [1, 1.5, 1], opacity: [0.3, 0.6, 0.3] }}
                    transition={{ duration: 2, repeat: Infinity, delay: i * 0.4 }}
                    className={cn('w-1.5 h-1.5 rounded-full', colors.dot)}
                  />
                ))}
              </div>
            </div>
          </div>
        </GradientBorderBox>
      </motion.div>
    </div>
  );
}
