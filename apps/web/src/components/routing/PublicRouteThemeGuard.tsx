import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTheme } from '../../contexts/ThemeContext';

// Must stay in sync with index.html's FOUC script. 2026-08-11: every public
// marketing/auth surface — landing, login, the auth callback, legal, verify —
// is now in one isolated "public theme" zone (default dark, own storage key,
// own toggle) instead of mirroring the dashboard's preference or being
// forced light. The token-based institute-onboarding flow is deliberately
// NOT in this zone — it forces light itself via useForceLightMode(true) in
// InstituteOnboardingPage, a separate, older R21 mechanism this guard
// doesn't touch.
const PUBLIC_THEME_PATHS = new Set(['/', '/login', '/auth/callback', '/privacy', '/terms', '/cancellation', '/refund', '/contact']);

function isPublicThemePath(pathname: string): boolean {
  return PUBLIC_THEME_PATHS.has(pathname) || pathname.startsWith('/verify/');
}

/**
 * Renders nothing — keeps ThemeContext's `publicRouteActive` flag in sync
 * with the current route so the public zone reads/writes its own isolated
 * theme preference (see ThemeContext.tsx) instead of the dashboard's.
 */
export function PublicRouteThemeGuard() {
  const location = useLocation();
  const { setPublicThemeActive } = useTheme();

  useEffect(() => {
    const active = isPublicThemePath(location.pathname);
    setPublicThemeActive(active);
    return () => setPublicThemeActive(false);
  }, [location.pathname, setPublicThemeActive]);

  return null;
}
