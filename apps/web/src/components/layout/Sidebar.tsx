import { useState, useEffect, useCallback, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../../contexts/AuthContext';
import { useAuthStore } from '../../stores/authStore';
import { ROLE_NAVIGATION, ROUTES } from '../../utils/constants';
import { cn } from '../../utils/cn';
import { useInstituteInfo } from '../../pages/legal/useInstituteInfo';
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
  BellIcon
} from '../ui/Icons';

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
};

const GlassSurface = ({
  top,
  height,
  width,
  left
}: {
  top: number;
  height: number;
  width: number;
  left: number;
}) => {
  return (
    <motion.div
      className="absolute z-0 rounded-lg border border-white/20 shadow-sm pointer-events-none"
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
        backgroundColor: "rgba(0, 0, 0, 0.05)", // Darker/05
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
  const navigationItems = user ? ROLE_NAVIGATION[user.role] || [] : [];
  const logout = useAuthStore(state => state.logout);

  // Ref for nav items to measure position
  const navItemRefs = useRef<{ [key: string]: HTMLAnchorElement | null }>({});
  const [glassState, setGlassState] = useState({ top: 0, height: 0, width: 0, left: 0, opacity: 0 });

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
          opacity: 1
        });
      }
    } else {
      // If no active item found (shouldn't happen on valid routes), maybe hide it or keep last
      // keeping last is safer to avoid jumping, or opacity 0
      setGlassState(prev => ({ ...prev, opacity: 0 }));
    }
  }, [location.pathname, navigationItems]);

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



  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 fixed inset-y-0 left-0 z-40 bg-[#f7f7f7]">
        {/* Logo and Brand */}
        <div className="px-6 pt-6 pb-6">
          <div className="flex items-center space-x-2.5">
             <img
              src="/branding/ColabHub-Logo.svg"
              alt="ColabHub"
              className="w-6 h-6 object-contain flex-shrink-0"
            />
            <span className="font-geist font-bold text-xl tracking-tight text-slate-900 leading-none">
              ColabHub
            </span>
          </div>
        </div>

        {/* Institution Info */}
        <div className="px-7 pb-5 flex flex-col space-y-1.5">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Institution
          </div>
          {isLoading ? (
            <div className="h-5 w-32 bg-slate-200/80 animate-pulse rounded-md" />
          ) : (
            <div className="text-sm font-bold text-slate-600 tracking-tight truncate">
              {instituteName}
            </div>
          )}
        </div>

        <div className="border-b border-slate-200/40 mx-6" />

        {/* Navigation */}
        <nav className="flex-1 px-4 space-y-1 overflow-y-auto pt-5 pb-4 relative">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-3 mb-2">Navigation</div>

          {/* Glass Surface Active Indicator */}
          {glassState.opacity > 0 && (
            <GlassSurface
              top={glassState.top}
              height={glassState.height}
              width={glassState.width}
              left={glassState.left}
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
                      : 'text-slate-600 hover:text-slate-900 hover:bg-[#eeedeb]'
                  );
                }}
                style={() => {
                  const currentPath = location.pathname;
                  const isCurrentPage = currentPath === item.path ||
                    (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));

                  if (isCurrentPage) {
                    return { color: (item as any).color || '#2563EB' };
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
                  const itemColor = (item as any).color || '#64748B';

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
                className="absolute bottom-full left-4 right-4 mb-2 p-1 bg-white rounded-xl shadow-lg border border-slate-200 z-50"
              >
                <div className="px-3 py-2 border-b border-slate-100">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {user?.name ? user.name.split(' ').slice(0, 2).join(' ') : 'Unknown'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                </div>
                <button
                  onClick={() => logout()}
                  className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <XIcon className="w-4 h-4" />
                  Sign Out
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            className="w-full flex items-center p-2 rounded-xl transition-all duration-200 text-left hover:bg-[#eeedeb]"
          >
            <div className="flex-shrink-0">
              <div className="w-9 h-9 bg-[#e2e2e2] rounded-lg flex items-center justify-center">
                <UserIcon className="w-5 h-5 text-slate-700" />
              </div>
            </div>
            <div className="ml-3 flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {user?.name ? user.name.split(' ').slice(0, 2).join(' ') : 'Loading...'}
              </p>
              <div className="flex items-center">
                <span className="text-xs text-slate-500 capitalize">
                  {user?.role || 'user'}
                </span>
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      <div className="lg:hidden">


        {/* Mobile sidebar overlay */}
        <div
          className={cn(
            'fixed inset-0 z-50 lg:hidden transition-all duration-300',
            isMobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          )}
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 transition-opacity duration-300"
            onClick={closeMobileSidebar}
          />

          {/* Glass Drawer */}
          <div
            ref={undefined}
            className={cn(
              'absolute inset-y-4 left-4 w-[85vw] sm:w-80 transform transition-all duration-500 cubic-bezier(0.32, 0.72, 0, 1)',
              isMobileOpen ? 'translate-x-0' : '-translate-x-[110%]'
            )}
          >
            <div className="h-full bg-surface border border-border shadow-2xl rounded-3xl overflow-hidden flex flex-col">
              {/* Close button area */}
              <div className="absolute top-4 right-4 z-20">
                <button
                  onClick={closeMobileSidebar}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-textSecondary hover:text-text hover:bg-white/10 rounded-xl transition-all duration-200"
                  aria-label="Close navigation menu"
                >
                  <XIcon className="w-6 h-6" />
                </button>
              </div>

              {/* Reuse existing sidebar content logic but wrapped in our new container */}
              <div
                className={cn(
                  'flex flex-col h-full',
                  'w-full' // Override specific widths from desktop logic
                )}
              >
                {/* Logo and Brand */}
                <div className="px-6 pt-6 pb-6">
                  <div className="flex items-center space-x-2.5">
                     <img
                      src="/branding/ColabHub-Logo.svg"
                      alt="ColabHub"
                      className="w-8 h-8 object-contain shadow-sm rounded-lg flex-shrink-0"
                    />
                    <span className="font-geist font-bold text-2xl tracking-tight text-text leading-none">
                      ColabHub
                    </span>
                  </div>
                </div>

                {/* Institution Info */}
                <div className="px-7 pb-5 flex flex-col space-y-1.5">
                  <div className="text-xs font-semibold text-textSecondary uppercase tracking-wider">
                    Institution
                  </div>
                  {isLoading ? (
                    <div className="h-6 w-36 bg-slate-200/60 dark:bg-white/10 animate-pulse rounded-md" />
                  ) : (
                    <div className="text-base font-bold text-textSecondary dark:text-slate-300 tracking-tight truncate">
                      {instituteName}
                    </div>
                  )}
                </div>

                <div className="border-b border-border/10 mx-6" />

                {/* Navigation */}
                <nav className="flex-1 px-4 pt-5 pb-6 space-y-2 overflow-y-auto">
                  {navigationItems.map(item => {
                    const IconComponent =
                      IconComponents[item.icon as keyof typeof IconComponents];
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        className={() => {
                          const currentPath = location.pathname;
                          const isCurrentPage = currentPath === item.path ||
                            (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));

                          return cn(
                            'group flex items-center px-4 py-3.5 text-base font-medium rounded-2xl transition-all duration-300 relative overflow-hidden',
                            isCurrentPage
                              ? 'bg-primary/10 shadow-sm ring-1 ring-primary/20' // Keeping bg-primary/10 as highlight, but we need to override text color
                              : 'text-textSecondary hover:bg-surface/50 hover:text-text'
                          );
                        }}
                        style={() => {
                          const currentPath = location.pathname;
                          const isCurrentPage = currentPath === item.path ||
                            (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));
                          if (isCurrentPage) {
                            return { color: (item as any).color || '#2563EB' };
                          }
                          return {};
                        }}
                      >
                        {() => {
                          const currentPath = location.pathname;
                          const isCurrentPage = currentPath === item.path ||
                            (item.path !== ROUTES.DASHBOARD && currentPath.startsWith(item.path));

                          const itemColor = (item as any).color || '#64748B';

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

                {/* User Info Footnote */}
                <div className="p-4 mt-auto border-t border-border/10 bg-surface/50">
                  <div className="flex items-center p-3 rounded-2xl bg-surface border border-border/30 shadow-sm mb-3">
                    <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center shadow-inner">
                      <span className="text-white text-sm font-bold">
                        {user?.name?.charAt(0).toUpperCase() || '?'}
                      </span>
                    </div>
                    <div className="ml-3 min-w-0">
                      <p className="text-sm font-bold text-text truncate">
                        {user?.name ? user.name.split(' ').slice(0, 2).join(' ') : 'Loading...'}
                      </p>
                      <p className="text-xs text-textSecondary uppercase tracking-wider font-semibold">
                        {user?.role || 'user'}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => logout()}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-50 text-red-600 font-medium rounded-xl hover:bg-red-100 transition-colors"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
