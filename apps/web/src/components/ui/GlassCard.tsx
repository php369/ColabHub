import { CSSProperties, ReactNode, forwardRef } from 'react';
import { cn } from '../../utils/cn';

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  variant?: 'default' | 'elevated' | 'subtle';
  hoverEffect?: boolean;
  onClick?: () => void;
  style?: CSSProperties;
}

export const GlassCard = forwardRef<HTMLDivElement, GlassCardProps>(
  ({ children, className, variant = 'default', hoverEffect = true, onClick, style }, ref) => {
    const baseClasses = 'bg-white rounded-xl transition-colors duration-200 ease-out border border-slate-200/80';

    // Modern solid variants suitable for clean UI
    const variantClasses = {
      default: 'shadow-sm',
      elevated: 'shadow-md shadow-slate-200/50',
      subtle: 'bg-slate-50 border-slate-200 shadow-none',
    };

    return (
      <div
        ref={ref}
        style={style}
        className={cn(
          baseClasses,
          variantClasses[variant],
          // Static hover only — a border/background shift, never motion (no
          // translate/scale "lift"); onClick implies the whole card is a target.
          hoverEffect && (onClick ? 'hover:border-slate-300 hover:bg-slate-50/60' : 'hover:border-slate-300'),
          onClick && 'cursor-pointer',
          className
        )}
        onClick={onClick}
      >
        {children}
      </div>
    );
  }
);

GlassCard.displayName = 'GlassCard';
