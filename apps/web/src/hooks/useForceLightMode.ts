import { useEffect } from 'react';
import { useTheme } from '../contexts/ThemeContext';

/**
 * Forces light mode for as long as the calling component is mounted.
 * 2026-08-11: the general public-surfaces case moved to the isolated public
 * theme zone (see ThemeContext.tsx / PublicRouteThemeGuard.tsx) — this hook
 * is now used only by the onboarding modal and the token-based institute-
 * onboarding flow (R21), both of which are genuinely strict light-mode only
 * (unbranded/first-contact surfaces outside the public theme zone). Restores
 * whichever preference was active on unmount. Never touches localStorage,
 * only the DOM class applied meanwhile.
 */
export function useForceLightMode(active = true) {
  const { setForceLight } = useTheme();

  useEffect(() => {
    if (!active) return;
    setForceLight(true);
    return () => setForceLight(false);
  }, [active, setForceLight]);
}
