import type Lenis from 'lenis';

/**
 * Programmatic anchor scrolling for public pages.
 *
 * When Lenis is driving the route (registered by ScrollProvider), anchor
 * jumps ride its animation so easing matches free scrolling. Without it
 * (reduced motion, or any route where Lenis isn't running) a small rAF
 * tween takes over — native `behavior: 'smooth'` cannot be relied on:
 * Chrome silently disables scripted smooth scrolling under several
 * OS/browser settings (Windows "Animation effects" off, chrome://flags,
 * automation profiles), degrading a nav click into an instant teleport or
 * a complete no-op (observed live during V2 verification).
 *
 * Reduced-motion and hidden-document cases jump instantly (Chrome suspends
 * rAF — Lenis's and ours — in background tabs; a tween started there would
 * freeze until refocus).
 */

let activeLenis: Lenis | null = null;
let cancelActive: (() => void) | null = null;

/** ScrollProvider registers its live instance here; null on teardown. */
export function registerLenis(lenis: Lenis | null) {
  activeLenis = lenis;
}

export function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;

  // scrollIntoView would honor scroll-mt-* on its own; manual scrolling has
  // to read it explicitly so sections keep owning their nav offset.
  const marginTop = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const doc = document.documentElement;
  const maxY = doc.scrollHeight - doc.clientHeight;
  const targetY = Math.max(0, Math.min(el.getBoundingClientRect().top + window.scrollY - marginTop, maxY));

  if (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.visibilityState === 'hidden'
  ) {
    if (activeLenis) {
      activeLenis.scrollTo(targetY, { immediate: true });
    } else {
      window.scrollTo(0, targetY);
    }
    return;
  }

  if (activeLenis) {
    activeLenis.scrollTo(targetY, { duration: 1.05 });
    return;
  }
  animateScrollTo(targetY);
}

function animateScrollTo(targetY: number) {
  cancelActive?.();

  const startY = window.scrollY;
  const distance = targetY - startY;
  if (Math.abs(distance) < 1) return;

  // Distance-scaled duration, clamped so short hops feel instant and long
  // jumps never drag past ~0.7s.
  const duration = Math.min(700, Math.max(350, Math.abs(distance) * 0.3));
  const start = performance.now();
  const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);

  let raf = 0;
  const cancel = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('wheel', cancel);
    window.removeEventListener('touchstart', cancel);
    cancelActive = null;
  };
  cancelActive = cancel;
  // Any real scroll input takes over instantly — the tween never fights the user.
  window.addEventListener('wheel', cancel, { passive: true });
  window.addEventListener('touchstart', cancel, { passive: true });

  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    window.scrollTo(0, startY + distance * easeOutQuint(t));
    if (t < 1) {
      raf = requestAnimationFrame(step);
    } else {
      cancel();
    }
  };
  raf = requestAnimationFrame(step);
}
