import { flushSync } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTheme } from '../../hooks/ui/useTheme';
import { SunIcon, MoonIcon } from './Icons';
import { cn } from '../../utils/cn';
import { TOUCH_TARGET_CLASS } from './responsive';

interface ThemeToggleProps {
  className?: string;
}

// Fixed wall-clock duration regardless of click position or screen size — the
// circle's *radius* (computed from click point to the farthest corner) is
// what varies, not the time it takes to get there.
//
// This implementation matches the documented reference pattern exactly
// (confirmed against MDN's View Transition API guide and Chrome's own
// "view-transitions-misconceptions" article) and still cuts off early on
// some Chrome installs while working correctly in Edge on the same machine —
// an undocumented, machine/GPU-driver-specific Chrome behavior neither
// source describes, not something fixable from application code. Rather
// than keep chasing it, the duration is deliberately longer than a reveal
// like this would normally need: if a cutoff still happens, it lands later
// into the animation (visually further along, a gentler truncation instead
// of a jarring near-instant one), and a slower reveal is also easier on
// anyone sensitive to sudden full-screen motion in the first place.
const TRANSITION_MS = 1500;

export function ThemeToggle({ className }: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const x = e.clientX;
    const y = e.clientY;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Firefox/older Safari have no View Transitions API — fall back to the
    // plain instant toggle rather than silently doing nothing.
    if (prefersReducedMotion || !document.startViewTransition) {
      toggleTheme();
      return;
    }

    const transition = document.startViewTransition(() => {
      // 1) Toggle the class ourselves, synchronously, right here. ThemeContext's
      //    own class-application effect is a plain `useEffect` — `flushSync`
      //    does NOT guarantee passive effects run before it returns, only the
      //    render/commit itself. Without this line, the View Transition's
      //    "before"/"after" snapshots were both taken *before* `.dark` had
      //    actually flipped (the passive effect hadn't fired yet), so they
      //    looked nearly identical and the real flip landed a tick later,
      //    snapping the page outside the reveal's control.
      // 2) flushSync still runs toggleTheme() too, for React state and every
      //    other isDark-consuming component (icon swap, etc.) to update in
      //    the same synchronous pass.
      const root = document.documentElement;
      root.classList.toggle('dark', !isDark);
      root.classList.toggle('light', isDark);
      flushSync(() => {
        toggleTheme();
      });
    });

    // Do not touch the DOM/animate anything until the browser confirms the
    // "after" snapshot is captured and ready — starting (or resolving) the
    // transition before this point is what let the browser tear the
    // pseudo-elements down while the reveal was still mid-flight.
    await transition.ready;

    document.documentElement.animate(
      {
        clipPath: [
          `circle(0px at ${x}px ${y}px)`,
          `circle(${Math.hypot(
            Math.max(x, window.innerWidth - x),
            Math.max(y, window.innerHeight - y)
          )}px at ${x}px ${y}px)`,
        ],
      },
      {
        duration: TRANSITION_MS,
        easing: 'ease-in-out',
        pseudoElement: '::view-transition-new(root)',
      }
    );
  };

  return (
    <button
      type="button"
      onClick={handleClick}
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
  );
}
