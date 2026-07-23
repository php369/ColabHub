import { ReactNode, useEffect, useState, Suspense, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { UserOnboardingModal } from '../modals/UserOnboardingModal';
import { useAuth } from '../../contexts/AuthContext';
import { useInstituteInfo } from '../../pages/legal/useInstituteInfo';
import Lenis from 'lenis';

import { useUserRefresh } from '../../hooks/useUserRefresh';
import { MenuIcon } from '../ui/Icons';
import { PageLoader } from '../common/PageLoader';
import { FeedbackWidget } from '../feedback/FeedbackWidget';
import { NotificationBell } from '../notifications/NotificationBell';
import { TOUCH_TARGET_CLASS } from '../ui/responsive';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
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
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);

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
      className="flex h-screen overflow-hidden bg-[#f7f7f7]"
    >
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
          <div className="sticky top-0 z-30 flex items-center justify-between px-4 h-16 bg-white/80 backdrop-blur-md border-b border-slate-200/60 shadow-sm transition-all duration-200">
            <div className="flex items-center gap-2.5">
              <img src="/branding/ColabHub-Logo.svg" alt="ColabHub Logo" className="w-8 h-8 object-contain" />
              <div className="flex flex-col">
                <span className="text-sm font-geist font-bold text-slate-900 leading-tight">ColabHub</span>
                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider truncate max-w-[150px]">
                  {instituteName || 'University'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {showNotificationBell && <NotificationBell />}
              <button
                onClick={() => document.dispatchEvent(new CustomEvent('open-mobile-sidebar'))}
                className={`flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded-full transition-colors ${TOUCH_TARGET_CLASS}`}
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
          <div className={`w-full flex-1 flex flex-col overflow-hidden ${isMobile
            ? ''
            : 'bg-white rounded-2xl shadow-sm border border-slate-200/60'
            }`}>
            <div
              ref={scrollContainerRef}
              className="flex-1 overflow-y-auto"
            >
              <div className={`max-w-7xl mx-auto min-h-full flex flex-col ${isMobile ? 'px-4 py-6 pb-24' : 'p-8'}`}>
                <Suspense fallback={<PageLoader />}>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={location.pathname}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                      className="flex-1"
                    >
                      {children}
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

