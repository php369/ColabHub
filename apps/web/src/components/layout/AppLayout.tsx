import { ReactNode, useEffect, useState, Suspense, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { ShellBackdrop } from './ShellBackdrop';
import { UserOnboardingModal } from '../modals/UserOnboardingModal';
import { useAuth } from '../../contexts/AuthContext';
import { useInstituteInfo } from '../../pages/legal/useInstituteInfo';
import Lenis from 'lenis';

import { useUserRefresh } from '../../hooks/useUserRefresh';
import { MenuIcon } from '../ui/Icons';
import { PageLoader } from '../common/PageLoader';
import { FeedbackWidget } from '../feedback/FeedbackWidget';
import { NotificationBell } from '../notifications/NotificationBell';
import { ThemeToggle } from '../ui/ThemeToggle';
import { TOUCH_TARGET_CLASS } from '../ui/responsive';
import { getRoleNavColors, getActiveNavColorIndex } from '../../utils/constants';
import { RouteTransitionProvider } from '../../contexts/RouteTransitionContext';
import { NavItemPositionsProvider, useNavItemPositions } from '../../contexts/NavItemPositionsContext';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout(props: AppLayoutProps) {
  return (
    <NavItemPositionsProvider>
      <AppLayoutInner {...props} />
    </NavItemPositionsProvider>
  );
}

function AppLayoutInner({ children }: AppLayoutProps) {
  const [isMobile, setIsMobile] = useState(false);
  const { instituteName } = useInstituteInfo();
  const { user } = useAuth();
  // View-only accounts (Deans/HODs) go through the same onboarding wizard as
  // everyone else — profile self-write is allowed for onboarding data
  // collection even though the role is otherwise zero-write (D11).
  const needsOnboarding = !!user && !user.name;
  // View-only accounts (D11) never connect Calendar or receive notifications
  // — both are personal productivity features, not institute-wide read
  // access, so the bell that drives both is simply not shown to them.
  const showNotificationBell = user?.role !== 'view-only';
  const location = useLocation();
  // Google's OAuth redirect lands here even mid-onboarding (Calendar connection
  // is now a mandatory onboarding step, before user.name is set) — this one
  // route must still mount so it can finish the token exchange and hand back
  // to /dashboard, where the onboarding modal reopens on the calendar step.
  const isCalendarCallbackRoute = location.pathname === '/dashboard/meetings/settings/calendar/callback';
  const navColors = getRoleNavColors(user?.role);
  const activeColorIndex = getActiveNavColorIndex(user?.role, location.pathname);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const { positions: navItemPositions } = useNavItemPositions();

  // Refresh user data every 5 minutes to catch role changes
  useUserRefresh(5 * 60 * 1000);

  // Track mobile state
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Initialize Lenis for smooth scrolling on the container
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || !scrollContainerRef.current) {
      return;
    }

    const lenis = new Lenis({
      wrapper: scrollContainerRef.current,
      // content: scrollContainerRef.current.firstElementChild as HTMLElement || undefined, // Let Lenis detect content
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // easeOutExpo
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 2,
    });

    lenisRef.current = lenis;

    function raf(time: number) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }

    const rafId = requestAnimationFrame(raf);

    // Connect ResizeObserver to handle dynamic content height changes
    const content = scrollContainerRef.current?.firstElementChild;
    let resizeObserver: ResizeObserver | null = null;

    if (content) {
      resizeObserver = new ResizeObserver(() => {
        lenis.resize();
      });
      resizeObserver.observe(content);
    }

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
      resizeObserver?.disconnect();
    };
  }, [isMobile]);

  return (
    <div
      className="relative flex h-screen overflow-hidden"
    >
      <ShellBackdrop colors={navColors} activeIndex={activeColorIndex} itemPositions={navItemPositions} />
      {/* User Onboarding Modal - user name check */}
      <UserOnboardingModal isOpen={needsOnboarding && !isCalendarCallbackRoute} />

      {needsOnboarding && isCalendarCallbackRoute && (
        <div className="flex-1">{children}</div>
      )}

      {!needsOnboarding && (
        <>
          {/* Sidebar */}
      <Sidebar />

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${isMobile ? 'pl-0' : 'lg:pl-64'
        }`}>
        {/* Mobile Header */}
        {isMobile && (
          <div className="sticky top-0 z-30 flex items-center justify-between px-4 h-16 bg-surface/80 backdrop-blur-md border-b border-border shadow-sm transition-all duration-200">
            <div className="flex items-center gap-2.5">
              <img src="/branding/ColabHub-Logo.svg" alt="ColabHub Logo" className="w-8 h-8 object-contain" />
              <div className="flex flex-col">
                <span className="text-sm font-heading font-bold text-text leading-tight">ColabHub</span>
                <span className="text-[10px] font-semibold text-textSecondary uppercase tracking-wider truncate max-w-[150px]">
                  {instituteName || 'University'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <ThemeToggle />
              {showNotificationBell && <NotificationBell />}
              <button
                onClick={() => document.dispatchEvent(new CustomEvent('open-mobile-sidebar'))}
                className={`flex items-center justify-center text-textSecondary hover:text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-colors ${TOUCH_TARGET_CLASS}`}
                aria-label="Open navigation menu"
              >
                <MenuIcon className="w-6 h-6" />
              </button>
            </div>
          </div>
        )}

        {/* Desktop notification bell — floats top-right of the viewport */}
        {!isMobile && showNotificationBell && (
          <div className="fixed top-6 right-6 z-40">
            <NotificationBell />
          </div>
        )}

        {/* Framed Canvas */}
        <main className={`flex-1 relative flex flex-col min-h-0 ${isMobile ? 'p-0' : 'p-3'
          }`}>
          <div
            className={`w-full flex-1 flex flex-col overflow-hidden bg-surface ${isMobile ? '' : 'rounded-lg border border-border'
              }`}
            style={isMobile ? undefined : { boxShadow: '0 8px 24px oklch(0% 0 0 / 0.08)' }}
          >
            <div
              ref={scrollContainerRef}
              className="flex-1 overflow-y-auto"
            >
              <div className={`relative max-w-7xl mx-auto min-h-full grid ${isMobile ? 'px-4 py-6 pb-24' : 'p-8'}`}>
                <Suspense fallback={<PageLoader />}>
                  {/* popLayout (not "wait"): the exiting page pops out of flow and
                      fades out while the new page fades in immediately — "wait"
                      left a ~300ms blank gap between every navigation (page content
                      fully gone before the next one started), which read as a
                      flicker on every single route change regardless of data
                      speed (verified live via dev-login, R9). Pure opacity only
                      (no y-transform): the previous +8/-8 offset had the exiting
                      page sliding up while the entering page slid down, both
                      overlapping in the same spot for ~200ms — that opposite-
                      direction motion read as an in-place vibration rather than a
                      clean crossfade.

                      [grid-area:1/1] on the motion.div (and `grid` on this
                      wrapper, replacing the old flex column): popLayout's exit
                      handling normally takes the exiting node out of flow itself
                      (injects position:absolute), but that's a best-effort applied
                      after mount via a ref callback — if it's ever delayed or
                      doesn't apply in time (slow render, a background/inactive tab
                      throttling rAF, StrictMode double-invoke, etc.), the exiting
                      node stays position:static and its full height stacks below
                      the entering page for as long as it lingers, which is exactly
                      the reported "extra scrollable white space below page
                      content" bug. Placing both the entering and exiting instance
                      in the same single grid cell makes this structurally
                      impossible regardless of whether the position:absolute
                      injection lands in time — the container's height always
                      tracks the live page only, never sums with a leftover one. */}
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div
                      key={location.pathname}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                      className="[grid-area:1/1] min-w-0"
                    >
                      {/* Pins `location` to whatever route this specific keyed
                          instance was created for (see RouteTransitionContext) —
                          without this, a page still mounted mid exit-animation
                          re-renders against the *new* live location and ends up
                          showing the incoming page's own content a second time. */}
                      <RouteTransitionProvider location={location}>
                        {children}
                      </RouteTransitionProvider>
                    </motion.div>
                  </AnimatePresence>
                </Suspense>
              </div>
            </div>
          </div>
        </main>
      </div>

          <FeedbackWidget />
        </>
      )}
    </div >
  );
}

