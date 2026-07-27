import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Lenis from 'lenis';

const LenisContext = createContext<Lenis | null>(null);

/**
 * The active Lenis instance, or null on routes where Lenis isn't running
 * (dashboard routes, reduced-motion). Consumers MUST use this instance's own
 * `scrollTo()` for any programmatic scroll instead of `window.scrollTo` —
 * Lenis's RAF loop resets scrollTop to its own internal target every frame,
 * so a native scrollTo gets silently fought/reverted while Lenis is active.
 */
export function useLenis(): Lenis | null {
    return useContext(LenisContext);
}

interface ScrollProviderProps {
    children: ReactNode;
}

export function ScrollProvider({ children }: ScrollProviderProps) {
    const lenisRef = useRef<Lenis | null>(null);
    const [lenisInstance, setLenisInstance] = useState<Lenis | null>(null);
    const location = useLocation();

    useEffect(() => {
        // Check for reduced motion preference
        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (prefersReducedMotion) {
            setLenisInstance(null);
            return; // DONT init Lenis if reduced motion is enabled
        }

        // Skip Lenis for dashboard routes - they use fixed layout with internal scrolling
        const isDashboardRoute = location.pathname.startsWith('/dashboard');
        if (isDashboardRoute) {
            setLenisInstance(null);
            return; // Use native scroll for dashboard
        }

        // Initialize Lenis with premium configuration for public pages (landing, login)
        const lenis = new Lenis({
            duration: 1.2,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // easeOutExpo
            orientation: 'vertical',
            gestureOrientation: 'vertical',
            smoothWheel: true,
            wheelMultiplier: 1,
            touchMultiplier: 2,
        });

        lenisRef.current = lenis;
        setLenisInstance(lenis);

        // RAF loop
        function raf(time: number) {
            lenis.raf(time);
            requestAnimationFrame(raf);
        }

        const rafId = requestAnimationFrame(raf);

        return () => {
            cancelAnimationFrame(rafId);
            lenis.destroy();
            lenisRef.current = null;
            setLenisInstance(null);
        };
    }, [location.pathname]);

    return (
        <LenisContext.Provider value={lenisInstance}>
            <div className="w-full min-h-screen">
                {children}
            </div>
        </LenisContext.Provider>
    );
}
