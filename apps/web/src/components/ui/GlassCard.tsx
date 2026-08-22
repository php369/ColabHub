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
    const baseClasses = 'bg-surface rounded-lg transition-[transform,border-color,box-shadow] duration-200 ease-out border border-border';

    // Modern solid variants suitable for clean UI
    const variantClasses = {
      default: 'shadow-sm',
      elevated: 'shadow-md',
      subtle: 'bg-surfaceAlt border-border shadow-none',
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
          hoverEffect && (onClick ? 'hover:border-primary/30 hover:-translate-y-0.5 hover:shadow-[0_16px_48px_-32px_rgba(0,0,0,0.35)] dark:hover:shadow-[0_16px_48px_-32px_rgba(0,0,0,0.6)]' : 'hover:border-primary/30 hover:-translate-y-0.5 hover:shadow-[0_16px_48px_-32px_rgba(0,0,0,0.35)] dark:hover:shadow-[0_16px_48px_-32px_rgba(0,0,0,0.6)]'),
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
