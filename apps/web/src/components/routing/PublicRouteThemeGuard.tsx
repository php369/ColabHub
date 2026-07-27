import { useLocation } from 'react-router-dom';
import { useForceLightMode } from '../../hooks/useForceLightMode';

// Must stay in sync with index.html's FOUC script and R21 (public/
// unauthenticated surfaces are strict light-mode only, unconditionally).
const FORCED_LIGHT_PATHS = new Set(['/', '/login', '/auth/callback', '/privacy', '/terms']);

function isForcedLightPath(pathname: string): boolean {
  return FORCED_LIGHT_PATHS.has(pathname) || pathname.startsWith('/verify/');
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
