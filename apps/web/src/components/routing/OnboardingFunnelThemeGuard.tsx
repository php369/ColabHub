import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTheme } from '../../contexts/ThemeContext';

/** Must stay in sync with index.html FOUC script and App.tsx hosted billing / onboarding routes. */
export function isOnboardingFunnelPath(pathname: string): boolean {
  return pathname === '/enroll'
    || pathname.startsWith('/institute-onboarding/')
    || pathname === '/billing'
    || pathname.startsWith('/billing/')
    || pathname.startsWith('/resume/');
}

/**
 * Forces light mode for the self-serve enrollment funnel before lazy routes
 * mount — useLayoutEffect so the first Suspense fallback paints light, not
 * the dashboard/landing dark preference left on <html>.
 */
export function OnboardingFunnelThemeGuard() {
  const { pathname } = useLocation();
  const { setForceLight } = useTheme();
  const active = isOnboardingFunnelPath(pathname);

  useLayoutEffect(() => {
    setForceLight(active);
  }, [active, setForceLight]);

  return null;
}
