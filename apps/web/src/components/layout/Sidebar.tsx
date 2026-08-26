import { useState, useEffect, useCallback, useRef } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useAuthStore } from '../../stores/authStore';
import { ROLE_NAVIGATION, ROUTES, getRoleNavColors, getActiveNavColorIndex } from '../../utils/constants';
import { useActiveRole, useSetActiveDashboard } from '../../hooks/useActiveDashboard';
import { useApiMutation } from '../../hooks/api/useApiQuery';
import { apiClient } from '../../utils/api';
import { ShellBackdrop } from './ShellBackdrop';
import { useNavItemPositions, type NavItemPosition } from '../../contexts/NavItemPositionsContext';
import { cn } from '../../utils/cn';
import { useInstituteInfo } from '../../pages/legal/useInstituteInfo';
import { TOUCH_TARGET_CLASS } from '../ui/responsive';
import { ThemeToggle } from '../ui/ThemeToggle';
import { withAlpha } from '../../utils/color';
import {
  HomeIcon,
  FileTextIcon,
  FolderOpenIcon,
  UploadIcon,
  AwardIcon,
  UserIcon,
  UsersIcon,
  BookOpenIcon,
  BarChart3Icon,
  SettingsIcon,
  CheckCircleIcon,
  CalendarIcon,
  CalendarRangeIcon,
  XIcon,
  ShieldIcon,
  MessageSquareIcon,
  UserCheckIcon,
  BellIcon,
  Building2Icon,
  PercentIcon,
} from '../ui/Icons';
import { CreditCard, ArrowLeftRight, Loader2, UserCog } from 'lucide-react';

// Icon components for navigation
const IconComponents = {
  Home: HomeIcon,
  FileText: FileTextIcon,
  FolderOpen: FolderOpenIcon,
  Upload: UploadIcon,
  Award: AwardIcon,
  User: UserIcon,
  Users: UsersIcon,
  BookOpen: BookOpenIcon,
  BarChart3: BarChart3Icon,
  Settings: SettingsIcon,
  CheckCircle: CheckCircleIcon,
  Calendar: CalendarIcon,
  CalendarRange: CalendarRangeIcon,
  Shield: ShieldIcon,
  MessageSquare: MessageSquareIcon,
  UserCheck: UserCheckIcon,
  Bell: BellIcon,
  Building2: Building2Icon,
  Percent: PercentIcon,
};

const GlassSurface = ({
  top,
  height,
  width,
  left,
  color
}: {
  top: number;
  height: number;
  width: number;
  left: number;
  color: string;
}) => {
  return (
    <motion.div
      className="absolute z-0 rounded-lg pointer-events-none"
      initial={false}
      animate={{
        top,
        height,
        width,
        left
      }}
      transition={{
        type: "spring",
        stiffness: 400,
        damping: 30
      }}
      style={{
        backdropFilter: "blur(8px)",
        backgroundColor: withAlpha(color, 0.12),
      }}
    />
  );
};

export function Sidebar() {
  const { user } = useAuth();
  const { instituteName, isLoading } = useInstituteInfo();
  const location = useLocation();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  // MD14: a dual-role institute-admin+coordinator's nav/dashboard follows
  // their active-dashboard preference, not their (always 'institute-admin')
  // base role — see hooks/useActiveDashboard.ts.
  const activeRole = useActiveRole();
  const setActiveDashboard = useSetActiveDashboard();
  const navigationItems = activeRole ? ROLE_NAVIGATION[activeRole] || [] : [];
  const logout = useAuthStore(state => state.logout);
  const navColors = getRoleNavColors(activeRole);
  const activeColorIndex = getActiveNavColorIndex(activeRole, location.pathname);

  // MD14: institute-admin's own self-service coordinator-flag *grant* only —
  // always self-targeted (no user id in the request). Revoking it is a
  // Master Control action instead (uncheck the box on their own row there),
  // not duplicated here. A self-role change hard-reloads on success (same
  // reasoning as the institute-admin transfer flow) so every bit of state
  // derived from the old role/flag — nav, capabilities, this very menu —
  // re-derives from scratch instead of being patched piecemeal client-side.
  const coordinatorFlagMutation = useApiMutation<unknown, boolean>(
    (nextIsCoordinator) => apiClient.patch('/institutes/me/coordinator-flag', { isCoordinator: nextIsCoordinator }),
    {
      onSuccess: () => {
        window.location.reload();
      },
    }
  );

  // Ref for nav items to measure position
  const navItemRefs = useRef<{ [key: string]: HTMLAnchorElement | null }>({});
  const [glassState, setGlassState] = useState({ top: 0, height: 0, width: 0, left: 0, opacity: 0, color: 'oklch(51% 0.19 262)' });
  const { setPositions: setNavItemPositions } = useNavItemPositions();

  // Mobile drawer's own ShellBackdrop is a sibling of the desktop one (not
  // sharing navItemRefs — a separately-rendered nav list), so it measures
  // its own items directly rather than going through the shared context.
  const mobileNavItemRefs = useRef<{ [key: string]: HTMLAnchorElement | null }>({});
  const [mobileNavItemPositions, setMobileNavItemPositions] = useState<Record<string, NavItemPosition>>({});

  // Update position when location changes
  useEffect(() => {
    // Find the active item path
    // We need to match the logic used in the render loop
    const currentPath = location.pathname;

    // Check if we have a match
    const activeItem = navigationItems.find(item =>
      currentPath === item.path || (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path))
    );

    if (activeItem && navItemRefs.current[activeItem.path]) {
      const el = navItemRefs.current[activeItem.path];
      if (el) {
        setGlassState({
          top: el.offsetTop - 4,
          height: el.offsetHeight,
          width: el.offsetWidth,
          left: el.offsetLeft,
          opacity: 1,
          color: (activeItem as any).color || 'oklch(51% 0.19 262)'
        });
      }
    } else {
      // If no active item found (shouldn't happen on valid routes), maybe hide it or keep last
      // keeping last is safer to avoid jumping, or opacity 0
      setGlassState(prev => ({ ...prev, opacity: 0 }));
    }
  }, [location.pathname, navigationItems]);

  // Publish every desktop nav item's real viewport position, keyed by its
  // own accent color, so <ShellBackdrop> (AppLayout's sibling of Sidebar,
  // not a descendant — can't read navItemRefs directly) can anchor each
  // sphere to its actual row instead of a hardcoded slot (D7.0 item 8).
  // getBoundingClientRect (viewport-relative), not offsetTop, since
  // ShellBackdrop's positioning ancestor is AppLayout's own root, a
  // different element than this <aside> — see NavItemPositionsContext.
  useEffect(() => {
    const measure = () => {
      const next: Record<string, NavItemPosition> = {};
      for (const item of navigationItems) {
        const el = navItemRefs.current[item.path];
        const color = (item as any).color;
        if (el && color) {
          const rect = el.getBoundingClientRect();
          next[color] = { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
        }
      }
      setNavItemPositions(next);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [location.pathname, navigationItems, setNavItemPositions]);

  // Same measurement, for the mobile drawer's own nav items — only mounted
  // while the drawer is open, so re-measure on open too (its <ShellBackdrop>
  // needs positions the first time it renders, not just on later updates).
  useEffect(() => {
    if (!isMobileOpen) return;
    const measure = () => {
      const next: Record<string, NavItemPosition> = {};
      for (const item of navigationItems) {
        const el = mobileNavItemRefs.current[item.path];
        const color = (item as any).color;
        if (el && color) {
          const rect = el.getBoundingClientRect();
          next[color] = { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
        }
      }
      setMobileNavItemPositions(next);
    };
    // Wait a frame so the drawer's slide-in transform has applied before measuring.
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [isMobileOpen, location.pathname, navigationItems]);

  // Handle click outside for profile menu
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Handle mobile sidebar open/close
  const openMobileSidebar = useCallback(() => {
    if (window.innerWidth < 1024) {
      setIsMobileOpen(true);
    }
  }, []);

  const closeMobileSidebar = useCallback(() => {
    if (window.innerWidth < 1024) {
      setIsMobileOpen(false);
    }
  }, []);



  // Close mobile sidebar on route change
  useEffect(() => {
    closeMobileSidebar();
  }, [location.pathname, closeMobileSidebar]);

  // Handle escape key and custom events for mobile sidebar
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMobileSidebar();
      }
    };

    const handleOpenSidebar = () => openMobileSidebar();
    const handleCloseSidebar = () => closeMobileSidebar();

    if (isMobileOpen) {
      document.addEventListener('keydown', handleEscape);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    // Listen for custom events from AppLayout
    document.addEventListener('open-mobile-sidebar', handleOpenSidebar);
    document.addEventListener('close-mobile-sidebar', handleCloseSidebar);

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.removeEventListener('open-mobile-sidebar', handleOpenSidebar);
      document.removeEventListener('close-mobile-sidebar', handleCloseSidebar);
      document.body.style.overflow = 'unset';
    };
  }, [isMobileOpen, openMobileSidebar, closeMobileSidebar]);

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setIsMobileOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // MD14: institute-admin's own dual-role affordances, rendered identically
  // in both the desktop and mobile profile menus below. A pure JSX variable
  // (not a nested component) so it doesn't remount on every Sidebar render.
  // Revoking the flag is deliberately NOT offered here — that's a Master
  // Control action (uncheck the box on their own row there) — this menu only
  // ever grants it, or switches dashboards once it's already granted.
  const coordinatorMenuItems = user?.role === 'institute-admin' ? (
    <>
      {user.isCoordinator && (
        <button
          onClick={() => {
            setActiveDashboard(activeRole === 'coordinator' ? 'institute-admin' : 'coordinator');
            // Hard reload, same reasoning as the coordinator-flag grant below —
            // nav/dashboard/this menu's own labels all re-derive from scratch.
            window.location.reload();
          }}
          className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors"
        >
          <ArrowLeftRight className="w-4 h-4" />
          {activeRole === 'coordinator' ? 'Switch to Admin' : 'Switch to Coordinator'}
        </button>
      )}
      {!user.isCoordinator && (
        <button
          onClick={() => coordinatorFlagMutation.mutate(true)}
          disabled={coordinatorFlagMutation.isPending}
          className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {coordinatorFlagMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <UserCog className="w-4 h-4" />
          )}
          Become a Coordinator
        </button>
      )}
    </>
  ) : null;

  return (
    <>
      {/* Desktop Sidebar — no background of its own: nav items sit directly on
          the shared ShellBackdrop behind AppLayout (Signal's two-layer depth
          model, docs/design/SIGNAL_DESIGN_SYSTEM.md). */}
      <aside className="hidden lg:flex flex-col w-64 fixed inset-y-0 left-0 z-40">
        {/* Logo and Brand */}
        <div className="px-6 pt-6 pb-6">
          <div className="flex items-center justify-between">
            {/* VD8: clicking the wordmark takes an authenticated user back to
                the public landing page (which itself renders a "Go to
                Dashboard" CTA for them, so the trip is reversible). */}
            <Link
              to={ROUTES.HOME}
              className="flex items-center space-x-2.5 min-w-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <img
                src="/branding/ColabHub-Logo.svg"
                alt=""
                className="w-6 h-6 object-contain flex-shrink-0"
              />
              <span className="font-brand font-bold text-2xl tracking-tight text-text leading-none truncate">
                ColabHub
              </span>
            </Link>
            <ThemeToggle className="flex-shrink-0" />
          </div>
        </div>

        {/* Institution Info — admin is the platform/system administrator,
            not a member of the institution the way a student/faculty/
            coordinator account is, so showing "Institution: X" here reads as
            if admin's own access is scoped to that one institution, which is
            misleading. Institution context is shown contextually instead, on
            the admin pages where it's actually the thing being configured
            (Term Plan). */}
        {user?.role !== 'admin' && (
          <div className="px-7 pb-5 flex flex-col space-y-1.5">
            <div className="text-xs font-semibold text-textSecondary uppercase tracking-wider">
              Institution
            </div>
            {isLoading ? (
              <div className="h-5 w-32 bg-black/5 dark:bg-white/10 animate-pulse rounded-md" />
            ) : (
              <div className="text-sm font-bold text-text tracking-tight truncate">
                {instituteName}
              </div>
            )}
          </div>
        )}

        <div className="border-b border-border mx-6" />

        {/* Navigation */}
        <nav className="flex-1 px-4 space-y-1 overflow-y-auto pt-5 pb-4 relative">
          <div className="text-xs font-semibold text-textSecondary uppercase tracking-wider px-3 mb-2">Navigation</div>

          {/* Glass Surface Active Indicator */}
          {glassState.opacity > 0 && (
            <GlassSurface
              top={glassState.top}
              height={glassState.height}
              width={glassState.width}
              left={glassState.left}
              color={glassState.color}
            />
          )}

          {navigationItems.map(item => {
            const IconComponent =
              IconComponents[item.icon as keyof typeof IconComponents];
            return (
              <NavLink
                key={item.path}
                to={item.path}
                ref={(el) => (navItemRefs.current[item.path] = el)}
                onClick={(e) => {
                  const currentPath = location.pathname;

                  // Only prevent default if we are EXACTLY on the item path
                  // This allows clicking the link when on a sub-page to navigate back to the main page
                  if (currentPath === item.path) {
                    e.preventDefault();
                    document.dispatchEvent(new CustomEvent('refresh-active-view'));
                  }
                }}
                className={() => {
                  // Check if current path matches exactly or starts with the item path (for nested routes)
                  const currentPath = location.pathname;
                  const isCurrentPage = currentPath === item.path ||
                    (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));

                  return cn(
                    'group flex items-center px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 relative z-10',
                    isCurrentPage
                      ? '' // Color is handled via style
                      : 'text-textSecondary hover:text-text hover:bg-black/5 dark:text-[oklch(78%_0.012_260)] dark:hover:text-text dark:hover:bg-white/10'
                  );
                }}
                style={() => {
                  const currentPath = location.pathname;
                  const isCurrentPage = currentPath === item.path ||
                    (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));

                  if (isCurrentPage) {
                    return { color: (item as any).color || 'oklch(51% 0.19 262)' };
                  }
                  return {};
                }}
              >
                {() => {
                  const currentPath = location.pathname;
                  const isCurrentPage = currentPath === item.path ||
                    (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));

                  // "Single lamp" effect: only the active item is tinted by its
                  // module color — inactive items stay neutral slate (set via the
                  // NavLink's own className) so the sidebar isn't a wall of color.
                  const itemColor = (item as any).color || 'oklch(48% 0.015 260)';

                  return (
                    <>
                      <div
                        className={cn(
                          "flex-shrink-0 transition-colors duration-200",
                        )}
                        style={isCurrentPage ? { color: itemColor } : undefined}
                      >
                        {IconComponent && <IconComponent className="w-5 h-5" />}
                      </div>
                      <span
                        className={cn(
                          "ml-3 transition-transform duration-200",
                          isCurrentPage ? "font-bold" : ""
                        )}
                        style={isCurrentPage ? { color: itemColor } : undefined}
                      >
                        {item.label}
                      </span>
                    </>
                  );
                }}
              </NavLink>
            );
          })}
        </nav>

        {/* Profile Section */}
        <div className="p-4 relative" ref={profileMenuRef}>
          {/* Profile Menu Popup */}
          <AnimatePresence>
            {isProfileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="absolute bottom-full left-4 right-4 mb-2 p-1 bg-surface rounded-lg shadow-lg border border-border z-50"
              >
                <div className="px-3 py-2 border-b border-border">
                  <p className="text-sm font-semibold text-text truncate">
                    {user?.name ? user.name.split(' ').slice(0, 2).join(' ') : 'Unknown'}
                  </p>
                  <p className="text-xs text-textSecondary truncate">{user?.email}</p>
                </div>
                <Link
                  to={ROUTES.PROFILE}
                  onClick={() => setIsProfileMenuOpen(false)}
                  className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors"
                >
                  <UserIcon className="w-4 h-4" />
                  Profile
                </Link>
                {user?.role === 'institute-admin' && (
                  <Link
                    to="/billing"
                    onClick={() => setIsProfileMenuOpen(false)}
                    className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors"
                  >
                    <CreditCard className="w-4 h-4" />
                    Billing
                  </Link>
                )}
                {coordinatorMenuItems}
                <button
                  onClick={() => logout()}
                  className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                >
                  <XIcon className="w-4 h-4" />
                  Sign Out
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            className="w-full flex items-center p-2 rounded-lg transition-all duration-200 text-left hover:bg-black/5 dark:hover:bg-white/10"
          >
            <div className="flex-shrink-0">
              <div className="w-9 h-9 bg-black/5 dark:bg-white/10 rounded-lg flex items-center justify-center">
                <UserIcon className="w-5 h-5 text-textSecondary" />
              </div>
            </div>
            <div className="ml-3 flex-1 min-w-0">
              <p className="text-sm font-semibold text-text truncate">
                {user?.name ? user.name.split(' ').slice(0, 2).join(' ') : 'Loading...'}
              </p>
              <div className="flex items-center">
                <span className="text-xs text-textSecondary capitalize">
                  {activeRole || 'user'}
                </span>
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      <div className="lg:hidden">
        <AnimatePresence>
          {isMobileOpen && (
            <motion.div
              className="fixed inset-0 z-50 lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              {/* Backdrop */}
              <div
                className="absolute inset-0 bg-black/60"
                onClick={closeMobileSidebar}
              />

              {/* Full-height off-canvas drawer — glued to the left edge (no floating-card
                  gaps), the mobile header above already carries the ColabHub/institution
                  branding so it isn't repeated here. */}
              <motion.div
                className="absolute inset-y-0 left-0 w-[85vw] sm:w-80"
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 380, damping: 38 }}
              >
                <div className="relative h-full border-r border-border shadow-2xl flex flex-col overflow-hidden">
                  {/* Nav sits directly on the shared backdrop here too, matching the
                      desktop sidebar — no separate opaque panel background. */}
                  <ShellBackdrop colors={navColors} activeIndex={activeColorIndex} itemPositions={mobileNavItemPositions} />
                  {/* Header: current section label + close button */}
                  <div className="relative z-10 flex items-center justify-between px-4 h-16 border-b border-border/10 flex-shrink-0">
                    <span className="text-xs font-semibold text-textSecondary uppercase tracking-wider">
                      Navigation
                    </span>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={closeMobileSidebar}
                        className={cn('flex items-center justify-center text-textSecondary hover:text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-all duration-200', TOUCH_TARGET_CLASS)}
                        aria-label="Close navigation menu"
                      >
                        <XIcon className="w-6 h-6" />
                      </button>
                    </div>
                  </div>

                  {/* Reuse existing sidebar content logic but wrapped in our new container.
                      flex-1 (not h-full): the parent already reserves 64px for the header
                      above, so h-full (100% of the parent) overflowed the drawer and got
                      clipped by its overflow-hidden — pushing this footer (profile/settings/
                      sign-out) out of the visible area on real mobile viewports. */}
                  <div
                    className={cn(
                      'relative z-10 flex flex-col flex-1 min-h-0',
                      'w-full' // Override specific widths from desktop logic
                    )}
                  >
                    {/* Navigation */}
                    <nav className="flex-1 min-h-0 px-4 pt-5 pb-6 space-y-2 overflow-y-auto">
                  {navigationItems.map(item => {
                    const IconComponent =
                      IconComponents[item.icon as keyof typeof IconComponents];
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        ref={(el) => (mobileNavItemRefs.current[item.path] = el)}
                        className={() => {
                          const currentPath = location.pathname;
                          const isCurrentPage = currentPath === item.path ||
                            (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));

                          return cn(
                            'group flex items-center px-4 py-3.5 text-base font-medium rounded-2xl transition-all duration-300 relative overflow-hidden',
                            isCurrentPage
                              ? 'shadow-sm'
                              : 'text-textSecondary hover:bg-black/5 hover:text-text dark:text-[oklch(78%_0.012_260)] dark:hover:bg-white/10 dark:hover:text-text'
                          );
                        }}
                        style={() => {
                          const currentPath = location.pathname;
                          const isCurrentPage = currentPath === item.path ||
                            (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));
                          const itemColor = (item as any).color || 'oklch(51% 0.19 262)';
                          if (isCurrentPage) {
                            return { color: itemColor, backgroundColor: withAlpha(itemColor, 0.12), boxShadow: `inset 0 0 0 1px ${withAlpha(itemColor, 0.2)}` };
                          }
                          return {};
                        }}
                      >
                        {() => {
                          const currentPath = location.pathname;
                          const isCurrentPage = currentPath === item.path ||
                            (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));

                          const itemColor = (item as any).color || 'oklch(48% 0.015 260)';

                          return (
                            <>
                              {isCurrentPage && (
                                <div
                                  className="absolute left-0 top-1/2 -translate-y-1/2 h-8 w-1 rounded-r-full"
                                  style={{ backgroundColor: itemColor }}
                                />
                              )}

                              <div
                                className={cn(
                                  "flex-shrink-0 transition-transform duration-300 group-hover:scale-110",
                                )}
                                style={isCurrentPage ? { color: itemColor } : undefined}
                              >
                                {IconComponent && <IconComponent />}
                              </div>
                              <span className="ml-4 tracking-wide" style={isCurrentPage ? { color: itemColor } : undefined}>{item.label}</span>
                            </>
                          );
                        }}
                      </NavLink>
                    );
                  })}
                </nav>
                {/* Profile section — matches the desktop sidebar: clicking the
                    compact row opens the account menu rather than navigating
                    directly to Profile. */}
                <div className="relative p-4 flex-shrink-0" ref={profileMenuRef}>
                  <AnimatePresence>
                    {isProfileMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                        className="absolute bottom-full left-4 right-4 mb-2 p-1 bg-surface rounded-lg shadow-lg border border-border z-50"
                      >
                        <div className="px-3 py-2 border-b border-border">
                          <p className="text-sm font-semibold text-text truncate">
                            {user?.name ? user.name.split(' ').slice(0, 2).join(' ') : 'Unknown'}
                          </p>
                          <p className="text-xs text-textSecondary truncate">{user?.email}</p>
                        </div>
                        <Link
                          to={ROUTES.PROFILE}
                          onClick={() => setIsProfileMenuOpen(false)}
                          className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors"
                        >
                          <UserIcon className="w-4 h-4" />
                          Profile
                        </Link>
                        {user?.role === 'institute-admin' && (
                          <Link
                            to="/billing"
                            onClick={() => setIsProfileMenuOpen(false)}
                            className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors"
                          >
                            <CreditCard className="w-4 h-4" />
                            Billing
                          </Link>
                        )}
                        {coordinatorMenuItems}
                        <button
                          onClick={() => logout()}
                          className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                        >
                          <XIcon className="w-4 h-4" />
                          Sign Out
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <button
                    onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                    className="w-full flex items-center p-2 rounded-lg transition-all duration-200 text-left hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <div className="flex-shrink-0">
                      <div className="w-9 h-9 bg-black/5 dark:bg-white/10 rounded-lg flex items-center justify-center">
                        <UserIcon className="w-5 h-5 text-textSecondary" />
                      </div>
                    </div>
                    <div className="ml-3 flex-1 min-w-0">
                      <p className="text-sm font-semibold text-text truncate">
                        {user?.name ? user.name.split(' ').slice(0, 2).join(' ') : 'Loading...'}
                      </p>
                      <div className="flex items-center">
                        <span className="text-xs text-textSecondary capitalize">
                          {activeRole || 'user'}
                        </span>
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
