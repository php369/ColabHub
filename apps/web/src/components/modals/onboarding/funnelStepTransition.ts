import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion, type Transition, type Variants } from 'framer-motion';
import { cn } from '../../../lib/utils';

/** Covers AnimatePresence mode="wait" exit + enter with margin. */
export const FUNNEL_STEP_TRANSITION_MS = 480;

const SLIDE_PX = 16;

/** Ease-out curve — no spring overshoot (avoids scrollbar/layout vibration). */
export const funnelStepMotionTransition = {
  x: { type: 'tween' as const, duration: 0.3, ease: [0.32, 0.72, 0, 1] as const },
  opacity: { duration: 0.2, ease: [0.25, 0.1, 0.25, 1] as const },
} satisfies Record<string, Transition>;

export function funnelStepVariants(
  direction: number,
  mode: 'fade' | 'slide',
  reduceMotion: boolean | null,
): Variants {
  if (reduceMotion) {
    return {
      enter: { opacity: 0 },
      center: { opacity: 1 },
      exit: { opacity: 0 },
    };
  }

  const offset = mode === 'slide' ? SLIDE_PX : 0;
  return {
    enter: (d: number) => ({
      opacity: 0,
      x: d > 0 ? offset : -offset,
    }),
    center: {
      opacity: 1,
      x: 0,
    },
    exit: (d: number) => ({
      opacity: 0,
      x: d > 0 ? -offset : offset,
    }),
  };
}

export function funnelStepTransitionFor(reduceMotion: boolean | null): Transition {
  return reduceMotion
    ? { opacity: { duration: 0.12 } }
    : funnelStepMotionTransition;
}

export function useFunnelStepTransition() {
  const reduceMotion = useReducedMotion();
  const [direction, setDirection] = useState(1);
  const [motionMode, setMotionMode] = useState<'fade' | 'slide'>('fade');
  const [isStepTransitioning, setIsStepTransitioning] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const beginTransition = useCallback(
    (dir: number, fromStep: string, toStep: string, onStepChange: () => void) => {
      const crossesWelcome = fromStep === 'welcome' || toStep === 'welcome';
      setDirection(dir);
      setMotionMode(crossesWelcome ? 'fade' : 'slide');
      setIsStepTransitioning(true);
      clearTimeout(timerRef.current);
      onStepChange();
      timerRef.current = setTimeout(
        () => setIsStepTransitioning(false),
        reduceMotion ? 120 : FUNNEL_STEP_TRANSITION_MS,
      );
    },
    [reduceMotion],
  );

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const scrollZoneClassName = cn(
    'min-h-0 flex-1 overscroll-contain px-5 py-2 sm:px-8 lg:px-0',
    '[scrollbar-color:#D8D2C6_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin]',
    isStepTransitioning ? 'overflow-hidden' : 'overflow-x-hidden overflow-y-auto',
  );

  const stepPanelClassName = 'flex min-h-0 flex-1 flex-col';

  return {
    direction,
    motionMode,
    isStepTransitioning,
    reduceMotion,
    beginTransition,
    scrollZoneClassName,
    stepPanelClassName,
    stepVariants: funnelStepVariants(direction, motionMode, reduceMotion),
    stepTransition: funnelStepTransitionFor(reduceMotion),
  };
}
