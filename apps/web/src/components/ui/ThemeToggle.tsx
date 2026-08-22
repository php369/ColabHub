import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../../hooks/ui/useTheme';
import { cn } from '../../utils/cn';

interface ThemeToggleProps {
  className?: string;
}

/**
 * Shared theme toggle — same instant flip as `PublicNav` (no confirm dialog,
 * no reload). `ThemeContext` applies the class + persists to the correct
 * zone key (`STORAGE_KEYS.THEME` in-app, `STORAGE_KEYS.PUBLIC_THEME` on
 * public routes via `PublicRouteThemeGuard`).
 */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      aria-pressed={isDark}
      className={cn(
        'flex h-9 w-9 items-center justify-center rounded-full text-textSecondary transition-colors hover:bg-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
        className
      )}
    >
      {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );
}
