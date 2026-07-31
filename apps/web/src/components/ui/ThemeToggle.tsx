import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTheme } from '../../hooks/ui/useTheme';
import { SunIcon, MoonIcon } from './Icons';
import { cn } from '../../utils/cn';
import { TOUCH_TARGET_CLASS } from './responsive';
import { ConfirmDialog } from './ConfirmDialog';
import { STORAGE_KEYS } from '../../utils/constants';

interface ThemeToggleProps {
  className?: string;
}

/**
 * D7.0 item 9 — replaces the custom View Transitions circular-reveal
 * animation (D1 rounds 1-9: ultimately an unfixable Chrome-specific
 * mid-animation cutoff, never resolved despite nine iterations). A
 * confirm-then-reload flow is predictable and motion-safe by construction —
 * no browser-specific timing to chase. The toggle's own icon does not flip
 * until the user confirms; declining leaves the current theme untouched.
 *
 * Live-testing follow-up: the first version called toggleTheme() before
 * reload, which flipped React state -> DOM class -> CSS variables while the
 * confirm dialog was still on screen, so the background snapped to the new
 * theme underneath the still-old-themed dialog for a frame before the reload
 * actually landed — a jarring double-transition. Writing the new mode
 * straight to localStorage (without touching React/DOM state here at all)
 * and then reloading means the *only* visible theme change is the one the
 * fresh page load itself renders — index.html's inline FOUC script reads
 * this same key synchronously before first paint, so the reloaded page comes
 * up already in the target theme with no flash and no intermediate frame.
 */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const { isDark } = useTheme();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleConfirm = () => {
    const newMode = isDark ? 'light' : 'dark';
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify({ mode: newMode }));
    } catch {
      // best-effort — if storage is unavailable the reload just keeps the current theme
    }
    window.location.reload();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        aria-pressed={isDark}
        className={cn(
          'relative flex items-center justify-center overflow-hidden rounded-full',
          'text-textSecondary hover:text-text hover:bg-black/5 dark:hover:bg-white/10',
          'transition-colors duration-200',
          TOUCH_TARGET_CLASS,
          className
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={isDark ? 'moon' : 'sun'}
            initial={{ opacity: 0, rotate: -90, scale: 0.5 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 90, scale: 0.5 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center justify-center"
          >
            {isDark ? <MoonIcon className="w-[18px] h-[18px]" /> : <SunIcon className="w-[18px] h-[18px]" />}
          </motion.span>
        </AnimatePresence>
      </button>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Apply new appearance?"
        description={`Switch to ${isDark ? 'light' : 'dark'} mode? This will refresh the page.`}
        confirmText="Apply"
        onConfirm={handleConfirm}
      />
    </>
  );
}
