import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { ThemeContextType, ThemeMode, ThemeConfig } from '../types';
import { MODERN_PALETTE, STORAGE_KEYS } from '../utils/constants';

// Colors below are legacy/unused metadata on ThemeConfig — actual theming is
// driven entirely by CSS (index.css's :root/.dark blocks, Signal design
// system) toggled via the `.dark` class. Nothing reads `.colors` today (grep
// confirmed zero consumers of useTheme().colors) — kept only so the
// ThemeConfig/ColorScheme type shape doesn't need a wider change in D0.
const LIGHT_THEME: ThemeConfig = {
  mode: 'light',
  colors: {
    bg: MODERN_PALETTE.SLATE_50,
    surface: MODERN_PALETTE.WHITE,
    textPrimary: MODERN_PALETTE.SLATE_900,
    textSecondary: MODERN_PALETTE.SLATE_600,
    accent: MODERN_PALETTE.INDIGO_50,
    highlight: MODERN_PALETTE.BLUE_500,
    border: MODERN_PALETTE.SLATE_200,
    success: MODERN_PALETTE.EMERALD_600,
    warning: MODERN_PALETTE.AMBER_500,
    error: MODERN_PALETTE.RED_500,
    info: MODERN_PALETTE.BLUE_500,
    hover: 'rgba(79, 70, 229, 0.1)',
    active: 'rgba(79, 70, 229, 0.2)',
    focus: MODERN_PALETTE.INDIGO_50,
    glass: 'rgba(255, 255, 255, 0.9)',
    glassBorder: MODERN_PALETTE.SLATE_200,
  },
};

const DARK_THEME: ThemeConfig = { ...LIGHT_THEME, mode: 'dark' };

// Create the theme context
const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

// Theme provider props
interface ThemeProviderProps {
  children: ReactNode;
  defaultTheme?: ThemeMode;
}

/**
 * Two isolated theme preferences live here, never sharing state or storage:
 *
 * - `appMode` — the dashboard's own preference (STORAGE_KEYS.THEME),
 *   defaults to system preference, exactly as before.
 * - `publicMode` — landing/login/legal/verify's preference
 *   (STORAGE_KEYS.PUBLIC_THEME), **defaults to dark** regardless of system
 *   preference or whatever the user has the dashboard set to (2026-08-11
 *   product decision — the public surfaces are a distinct, dark-first brand
 *   moment, not a mirror of the logged-in app).
 *
 * `PublicRouteThemeGuard` flips `publicRouteActive` per route; while active,
 * every consumer of `mode`/`toggleTheme`/`setTheme`/`isDark` (via `useTheme`
 * in `hooks/ui/useTheme.ts`) transparently reads/writes `publicMode` instead
 * of `appMode` — existing call sites (Sidebar's theme toggle, LandingPage's
 * theme toggle) don't need to know which zone they're in.
 */
export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  defaultTheme = 'light'
}) => {
  const [appMode, setAppMode] = useState<ThemeMode>(defaultTheme);
  const [publicMode, setPublicMode] = useState<ThemeMode>('dark');
  const [isLoading, setIsLoading] = useState(true);
  const [forceLight, setForceLight] = useState(false);
  const [publicRouteActive, setPublicRouteActive] = useState(false);

  const mode: ThemeMode = publicRouteActive ? publicMode : appMode;
  const theme = mode === 'light' ? LIGHT_THEME : DARK_THEME;

  // Load both preferences from localStorage on mount. The inline script in
  // index.html already applied the correct class before first paint (FOUC
  // prevention) for whichever zone the current route is in — this just
  // brings React's own state in sync, and must NOT override that class
  // again on mount (that was a previous bug: forcing `.light` unconditionally
  // snapped a system-dark-mode user back to light a moment after first paint).
  useEffect(() => {
    try {
      const storedApp = localStorage.getItem(STORAGE_KEYS.THEME);
      if (storedApp) {
        const parsed = JSON.parse(storedApp);
        if (parsed.mode === 'light' || parsed.mode === 'dark') {
          setAppMode(parsed.mode);
        }
      } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        // No stored app preference — mirror index.html's FOUC script exactly
        // (system preference). Deliberately NOT reading
        // `documentElement.classList` here: on a mount that starts in the
        // public zone, that class reflects the public zone's own dark-by-
        // default resolution, not system preference — and `publicRouteActive`
        // is still false in THIS effect's closure regardless of route (it
        // can only flip true via a state update that resolves in a later
        // render), so branching on it here can never work. Reading
        // matchMedia directly sidesteps the race entirely.
        setAppMode('dark');
      }
    } catch (error) {
      console.warn('Failed to load app theme from localStorage:', error);
      setAppMode(defaultTheme);
    }

    try {
      const storedPublic = localStorage.getItem(STORAGE_KEYS.PUBLIC_THEME);
      if (storedPublic === 'light' || storedPublic === 'dark') {
        setPublicMode(storedPublic);
      }
      // No stored value — publicMode already starts at its 'dark' default.
    } catch (error) {
      console.warn('Failed to load public theme from localStorage:', error);
    }

    setIsLoading(false);
    // Intentionally mount-only: publicRouteActive's initial value at mount
    // time is what determines the app-zone fallback source above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Apply theme to DOM when the effective mode (or the forceLight override)
  // changes. Colors themselves live entirely in index.css's :root/.dark
  // blocks — this only ever toggles the class/attr.
  useEffect(() => {
    if (isLoading) return;

    const effectiveMode: ThemeMode = forceLight ? 'light' : mode;
    const root = document.documentElement;
    root.setAttribute('data-theme', effectiveMode);
    root.classList.toggle('dark', effectiveMode === 'dark');
    root.classList.toggle('light', effectiveMode === 'light');
  }, [mode, isLoading, forceLight]);

  // Persist each preference to its own key when it changes.
  useEffect(() => {
    if (isLoading) return;
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify({ mode: appMode }));
    } catch (error) {
      console.warn('Failed to persist app theme to localStorage:', error);
    }
  }, [appMode, isLoading]);

  useEffect(() => {
    if (isLoading) return;
    try {
      localStorage.setItem(STORAGE_KEYS.PUBLIC_THEME, publicMode);
    } catch (error) {
      console.warn('Failed to persist public theme to localStorage:', error);
    }
  }, [publicMode, isLoading]);

  // Keep each preference in sync across tabs, independently.
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.THEME && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed.mode === 'light' || parsed.mode === 'dark') setAppMode(parsed.mode);
        } catch {
          // ignore malformed cross-tab payload
        }
      } else if (e.key === STORAGE_KEYS.PUBLIC_THEME && (e.newValue === 'light' || e.newValue === 'dark')) {
        setPublicMode(e.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const toggleTheme = () => {
    if (publicRouteActive) {
      setPublicMode(prev => (prev === 'light' ? 'dark' : 'light'));
    } else {
      setAppMode(prev => (prev === 'light' ? 'dark' : 'light'));
    }
  };

  const setTheme = (newMode: ThemeMode) => {
    if (publicRouteActive) {
      setPublicMode(newMode);
    } else {
      setAppMode(newMode);
    }
  };

  const contextValue: ThemeContextType = {
    theme,
    mode,
    toggleTheme,
    setTheme,
    isLoading,
    forceLight,
    setForceLight,
    setPublicThemeActive: setPublicRouteActive,
  };

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};

// Custom hook to use theme context
export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

// Export theme configurations for external use
export { LIGHT_THEME, DARK_THEME };
