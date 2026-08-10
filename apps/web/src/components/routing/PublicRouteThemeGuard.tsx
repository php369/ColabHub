import { useLocation } from 'react-router-dom';
import { useForceLightMode } from '../../hooks/useForceLightMode';

// Must stay in sync with index.html's FOUC script. R21's original "all
// public surfaces are strict light" was narrowed 2026-08-11 (premium-UX
// rework): landing/legal/verify are token-driven with a full dark palette
// and follow the user/system preference (toggle lives in the landing nav);
// only the auth flow stays strict-light (photo split + Google button are
// tuned for it).
const FORCED_LIGHT_PATHS = new Set(['/login', '/auth/callback']);

function isForcedLightPath(pathname: string): boolean {
  return FORCED_LIGHT_PATHS.has(pathname);
}

/**
 * Renders nothing — keeps ThemeContext's `forceLight` flag in sync with the
 * current route so public/unauthenticated pages never render dark mode,
 * regardless of the signed-in user's saved preference or system setting.
 */
export function PublicRouteThemeGuard() {
  const location = useLocation();
  useForceLightMode(isForcedLightPath(location.pathname));
  return null;
}
