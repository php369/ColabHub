import { ReactNode, useEffect, useState, Suspense, useRef } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { ShellBackdrop } from './ShellBackdrop';
import { UserOnboardingModal } from '../modals/UserOnboardingModal';
import { InstituteFrozenDnsModal } from '../modals/InstituteFrozenDnsModal';
import { InstituteBillingLockout } from '../modals/InstituteBillingLockout';
import { useAuth } from '../../contexts/AuthContext';
import { useAuthStore } from '../../stores/authStore';
import { useInstituteInfo } from '../../pages/legal/useInstituteInfo';
import { XIcon } from '../ui/Icons';
import Lenis from 'lenis';

import { useUserRefresh } from '../../hooks/useUserRefresh';
import { MenuIcon } from '../ui/Icons';
import { PageLoader } from '../common/PageLoader';
import { FeedbackWidget } from '../feedback/FeedbackWidget';
import { NotificationBell } from '../notifications/NotificationBell';
import { ThemeToggle } from '../ui/ThemeToggle';
import { TOUCH_TARGET_CLASS } from '../ui/responsive';
import { ROUTES, getRoleNavColors, getActiveNavColorIndex } from '../../utils/constants';
import { cn } from '../../utils/cn';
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
  const logout = useAuthStore(state => state.logout);
  // View-only accounts (Deans/HODs) go through the same onboarding wizard as
  // everyone else — profile self-write is allowed for onboarding data
  // collection even though the role is otherwise zero-write (D11).
  // The global (cross-institute) admin is the one exception: the wizard collects
  // nothing relevant to it (registration/employee number, department, designation,
  // Google Calendar, mobile OTP) and it belongs to no institute (GD8). Its display
  // name is set server-side on first login / by seed-global-admin instead.
  const needsOnboarding = !!user && !user.name && user.role !== 'admin';
  // M2/MD2 (revised M3.2): the plan's original "visually present but inert" design left the
  // Sidebar's profile popover mounted underneath a full-viewport modal, which visually and
  // interactively blocked it — meaning Sign Out was not actually reachable while frozen. The
  // dashboard shell now replaces itself with a minimal frozen shell instead (mirroring how
  // `needsOnboarding` below replaces the shell for onboarding), so Sign Out can be an explicit,
  // always-reachable affordance rather than trusting an overlay's stacking order. Never gates
  // admin (accessState is never set for a cross-institute admin, GD8).
  const isFrozenPendingDns = user?.accessState === 'frozen-pending-dns';
  const isBillingLocked = user?.accessState === 'suspended-non-payment' || user?.accessState === 'cancelled';
  const isInstituteAdmin = user?.role === 'institute-admin';
  const billingDeskOpen = isInstituteAdmin && isBillingLocked && !!user?.billingDeskOpen;
  const exportGrantActive = isBillingLocked && !!user?.exportGrantActive;
  const showOverdueBanner = isInstituteAdmin && user?.accessState === 'overdue';
  const showCycleEndBanner = !!user?.cancelAtCycleEnd
    && user?.accessState !== 'cancelled'
    && user?.accessState !== 'suspended-non-payment';
  // View-only accounts (D11) never connect Calendar or receive notifications
  // — both are personal productivity features, not institute-wide read
  // access, so the bell that drives both is simply not shown to them.
  const showNotificationBell = user?.role !== 'view-only';
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const isFillHeightRoute =
    location.pathname === ROUTES.MASTER_CONTROL
    || location.pathname === ROUTES.VIEW_ONLY_REGISTRY;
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
    if (prefersReducedMotion || !scrollContainerRef.current || isFillHeightRoute) {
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
  }, [isMobile, isFillHeightRoute]);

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

      {!needsOnboarding && isFrozenPendingDns && (
        // M3.2: everything is frozen except Sign Out and the DNS challenge itself — no Sidebar,
        // no page content mounted at all, just this shell + the non-dismissable modal.
        <div className="relative flex-1">
          <button
            type="button"
            onClick={() => logout()}
            className="fixed right-6 top-6 z-[110] flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-destructive shadow-sm transition-colors hover:bg-destructive/10"
          >
            <XIcon className="w-4 h-4" />
            Sign Out
          </button>
          <InstituteFrozenDnsModal isOpen={true} />
        </div>
      )}

      {!needsOnboarding && !isFrozenPendingDns && isBillingLocked && (() => {
        const onBilling = location.pathname === '/billing' || location.pathname.startsWith('/billing/');
        const onExports = location.pathname.includes('/control/exports');
        const signOut = (
          <button
            type="button"
            onClick={() => logout()}
            className="fixed right-6 top-6 z-[110] flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-destructive shadow-sm transition-colors hover:bg-destructive/10"
          >
            <XIcon className="w-4 h-4" />
            Sign Out
          </button>
        );
        if (billingDeskOpen && onBilling) {
          return (
            <div className="relative flex-1 overflow-y-auto">
              {signOut}
              {children}
            </div>
          );
        }
        if (exportGrantActive && onExports) {
          return (
            <div className="relative flex-1 overflow-y-auto">
              {signOut}
              {children}
            </div>
          );
        }
        if (billingDeskOpen) return <Navigate to="/billing" replace />;
        if (exportGrantActive) return <Navigate to="/dashboard/admin/control/exports" replace />;
        return (
          <div className="relative flex-1">
            {signOut}
            <InstituteBillingLockout />
          </div>
        );
      })()}

      {!needsOnboarding && !isFrozenPendingDns && !isBillingLocked && (
        <>
          {/* Sidebar */}
      <Sidebar />

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${isMobile ? 'pl-0' : 'lg:pl-64'
        }`}>
        {/* Mobile Header */}
        {isMobile && (
          <div className="sticky top-0 z-30 flex items-center justify-between px-4 h-16 bg-surface/80 backdrop-blur-md border-b border-border shadow-sm transition-all duration-200">
            {/* VD8: same clickable-wordmark-to-landing behavior as the
                desktop Sidebar. */}
            <Link
              to={ROUTES.HOME}
              className="flex items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <img src="/branding/ColabHub-Logo.svg" alt="" className="w-7 h-7 object-contain" />
              {/* Admin is the platform administrator, not scoped to one
                  institution the way a student/faculty/coordinator account
                  is — same reasoning as Sidebar's desktop "Institution"
                  block, kept consistent here. */}
              {user?.role === 'admin' ? (
                <span className="text-xl font-brand font-bold text-text leading-tight">ColabHub</span>
              ) : (
                <div className="flex flex-col">
                  <span className="text-xl font-brand font-bold text-text leading-tight">ColabHub</span>
                  <span className="text-[10px] font-semibold text-textSecondary uppercase tracking-wider truncate max-w-[150px]">
                    {instituteName || 'University'}
                  </span>
                </div>
              )}
            </Link>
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
              className={cn(
                'flex-1',
                isFillHeightRoute ? 'overflow-hidden' : 'overflow-y-auto'
              )}
            >
              {/* D9 fix (round 4): dropped the special mobile `pb-*` override
                  entirely — even the trimmed pb-20 (80px, previous round)
                  still read as clearly asymmetric next to px-4 (16px) and
                  py-6's own top value (24px), and the user flagged it twice.
                  `py-6` alone now applies its 24px uniformly to top AND
                  bottom, matching every other edge's proportions. The
                  floating FeedbackWidget button (bottom-6 + 48px) can now
                  overlap the very last bit of scrolled-to-bottom content —
                  a deliberate tradeoff, not an oversight: this is the same
                  behavior floating action buttons have in most apps (Material
                  Design's FAB spec explicitly overlaps content by design),
                  and symmetric margins were the more visible, repeatedly-
                  reported problem. */}
              <div className={cn(
                'relative mx-auto flex w-full max-w-7xl flex-col',
                isMobile ? 'px-4 py-6' : 'p-8',
                isFillHeightRoute ? 'h-full min-h-0' : 'min-h-full'
              )}>
                {showOverdueBanner && (
                  <div className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-chart-3/30 bg-chart-3/10 px-4 py-3 text-sm text-text">
                    <p>
                      A payment failed. Full access continues for a short grace period. Pay from billing
                      to avoid a lockout.
                    </p>
                    <Link
                      to="/billing"
                      className="shrink-0 font-medium text-primary underline-offset-2 hover:underline"
                    >
                      Open billing
                    </Link>
                  </div>
                )}
                {showCycleEndBanner && (
                  <div className="mb-6 rounded-lg border border-chart-3/30 bg-chart-3/10 px-4 py-3 text-sm text-text">
                    This institute&apos;s subscription is set to end on{' '}
                    {user?.nextBillingDate
                      ? new Date(user.nextBillingDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                      : 'the current cycle end'}
                    . You keep full access until then.
                  </div>
                )}
                <Suspense fallback={<PageLoader />}>
                  {/* No exit animation, deliberately — this replaces an
                      AnimatePresence(mode="popLayout") crossfade that went
                      through nine-plus rounds of bugs across D1/D7.0/D7.1, all
                      sharing one root cause: an *animated* exit means the old
                      page instance stays mounted, still rendering, for as long
                      as its exit takes to finish — and "finish" depends on an
                      animation-completion callback that has repeatedly proven
                      unreliable here (a backgrounded/throttled tab freezes it
                      outright; StrictMode double-invoke and slow renders delay
                      it; Framer Motion's popLayout position:absolute injection
                      is applied after mount via a ref callback, not
                      synchronously). Every symptom this produced — the D7.0
                      duplicate breadcrumb/content bug, its extra-scroll-height
                      follow-up, an orphaned near-zero-opacity node that never
                      actually got removed, and D7.1's sticky-header-still-
                      pinned-while-exiting overlap — was a different visible
                      shape of the same thing: two page instances both still in
                      the DOM at once, for longer than intended, because
                      "intended" was gated behind a callback.
                      Removing the `exit` prop removes the premise: a
                      `motion.div` without `exit` is not held back by
                      AnimatePresence at all (there's no AnimatePresence here
                      any more either — it exists specifically to delay
                      unmounting for exit animations, so it has nothing to do
                      once there isn't one), so React unmounts the previous
                      key's subtree the instant a navigation changes
                      `location.pathname`, in the same commit that mounts the
                      new one — a normal, synchronous unmount, not an
                      animation-gated one. There is structurally never a
                      moment where two page instances are both mounted, so
                      none of the above bug shapes can recur regardless of
                      tab focus, timing, or how reliably any animation
                      library's completion callback fires. The incoming page
                      still gets a plain fade-in (`initial`/`animate` on mount
                      needs no AnimatePresence), so navigation doesn't feel
                      like a hard cut — it just isn't crossfaded against
                      content that's supposed to already be gone. */}
                  <motion.div
                    key={location.pathname}
                    initial={reduceMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    className="flex min-h-0 min-w-0 flex-1 flex-col"
                  >
                    <RouteTransitionProvider location={location}>
                      {children}
                    </RouteTransitionProvider>
                  </motion.div>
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

