import { ReactNode, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import { registerLenis } from '../../utils/smoothScroll';

/**
 * Public-route scroll owner.
 *
 * History note (important — do not relitigate blindly): Lenis was removed
 * here on 2026-08-10 because wheel-hijacked RAF scrolling stacked on the
 * landing page's old full-viewport rasters (150vh eager-decoded hero image +
 * mask-image composited bottom image) produced unfixable scroll jank. The
 * rework deleted those images entirely — public pages now paint only
 * token-colored DOM and CSS gradients — and with the paint cost gone the
 * user chose to reinstate Lenis for its eased top/bottom edges and soft
 * wheel feel (2026-08-11). The lesson that stands: smooth-scroll libraries
 * are only acceptable on paint-light pages; if a page grows heavy layers
 * again, fix the layers — never ship both.
 *
 * The instance is registered with utils/smoothScroll so anchor jumps ride
 * Lenis's own animation (native `behavior:'smooth'` is unreliable — see
 * that file). Dashboard routes are skipped (AppLayout owns its internal
 * scroll container with its own Lenis); reduced-motion users get fully
 * native scrolling.
 *
 * Route-change scroll restoration also lives here: React Router never
 * resets scroll on client-side navigation, so without this a page inherits
 * the previous page's scroll position. Skipped when the URL carries a hash
 * so deep links keep their native anchor jump.
 */
export function ScrollProvider({ children }: { children: ReactNode }) {
    const { pathname } = useLocation();

    useEffect(() => {
        const isDashboardRoute = pathname.startsWith('/dashboard');

        if (!isDashboardRoute && !window.location.hash) {
            window.scrollTo(0, 0);
        }

        if (isDashboardRoute) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const lenis = new Lenis({
            duration: 1.1,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // easeOutExpo
            orientation: 'vertical',
            gestureOrientation: 'vertical',
            smoothWheel: true,
            wheelMultiplier: 1,
            touchMultiplier: 2,
        });
        registerLenis(lenis);

        let rafId = requestAnimationFrame(function raf(time: number) {
            lenis.raf(time);
            rafId = requestAnimationFrame(raf);
        });

        return () => {
            cancelAnimationFrame(rafId);
            registerLenis(null);
            lenis.destroy();
        };
    }, [pathname]);

    return <>{children}</>;
}
