import { useEffect } from 'react';
import { useTheme } from '../contexts/ThemeContext';

/**
 * Forces light mode for as long as the calling component is mounted (R21 —
 * public/unauthenticated surfaces and the onboarding modal are strict
 * light-mode only). Restores the user's real theme preference on unmount.
 * Never touches `mode`/localStorage, only the DOM class applied meanwhile.
 */
export function useForceLightMode(active = true) {
  const { setForceLight } = useTheme();

  useEffect(() => {
    if (!active) return;
    setForceLight(true);
    return () => setForceLight(false);
  }, [active, setForceLight]);
}
