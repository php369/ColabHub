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

// Theme provider component
export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  defaultTheme = 'light'
}) => {
  const [mode, setMode] = useState<ThemeMode>(defaultTheme);
  const [isLoading, setIsLoading] = useState(true);
  const [forceLight, setForceLight] = useState(false);

  // Get current theme configuration
  const theme = mode === 'light' ? LIGHT_THEME : DARK_THEME;

  // Load theme from localStorage on mount. The inline script in index.html
  // already applied the correct class before first paint (FOUC prevention) —
  // this just brings React's own state in sync with what's already on <html>,
  // it must NOT override that class again on mount (that was the previous
  // bug: this effect unconditionally forced `.light`, snapping any
  // system-dark-mode user back to light a moment after first paint).
  useEffect(() => {
    const loadThemeFromStorage = () => {
      try {
        const storedTheme = localStorage.getItem(STORAGE_KEYS.THEME);
        if (storedTheme) {
          const parsedTheme = JSON.parse(storedTheme);
          if (parsedTheme.mode === 'light' || parsedTheme.mode === 'dark') {
            setMode(parsedTheme.mode);
            return;
          }
        }
        // No stored preference — read what the FOUC script already applied.
        setMode(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
      } catch (error) {
        console.warn('Failed to load theme from localStorage:', error);
        setMode(defaultTheme);
      } finally {
        setIsLoading(false);
      }
    };

    loadThemeFromStorage();
  }, [defaultTheme]);

  // Apply theme to DOM when theme (or the R21 force-light override) changes.
  // Colors themselves live entirely in index.css's :root/.dark blocks — this
  // only ever toggles the class/attr. `forceLight` never touches `mode` or
  // its persistence, so the user's real preference is intact the instant
  // they leave a forced-light surface.
  useEffect(() => {
    if (isLoading) return;

    const effectiveMode: ThemeMode = forceLight ? 'light' : mode;
    const root = document.documentElement;
    root.setAttribute('data-theme', effectiveMode);
    root.classList.toggle('dark', effectiveMode === 'dark');
    root.classList.toggle('light', effectiveMode === 'light');
  }, [mode, isLoading, forceLight]);

  // Persist to localStorage when it changes
  useEffect(() => {
    if (isLoading) return;
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify({ mode }));
    } catch (error) {
      console.warn('Failed to persist theme to localStorage:', error);
    }
  }, [mode, isLoading]);

  // Keep in sync across tabs
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEYS.THEME || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue);
        if (parsed.mode === 'light' || parsed.mode === 'dark') {
          setMode(parsed.mode);
        }
      } catch {
        // ignore malformed cross-tab payloads
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const toggleTheme = () => {
    setMode(prev => (prev === 'light' ? 'dark' : 'light'));
  };

  const setTheme = (newMode: ThemeMode) => {
    setMode(newMode);
  };

  // Context value
  const contextValue: ThemeContextType = {
    theme,
    mode,
    toggleTheme,
    setTheme,
    isLoading,
    forceLight,
    setForceLight,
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