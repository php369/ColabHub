import { create } from 'zustand';
import { User, LoginCredentials } from '../types';
import { apiClient } from '../utils/api';
import { sessionAuthority } from '../lib/sessionAuthority';
import { clearThemeStorage } from '../utils/theme-reset';
import { ROUTES } from '../utils/constants';

/** Paths that paint authenticated chrome — a bfcache restore of these with
 *  no session is the VD8 "flash of cached dashboard after logout" bug. */
function isSessionGatedPath(pathname: string): boolean {
  return pathname.startsWith('/dashboard')
    || pathname === '/billing'
    || pathname.startsWith('/billing/');
}

/**
 * P9A.2 (O3) rewrite. This store no longer persists anything itself — it is
 * reactive in-memory state only, rehydrated from the single `sessionAuthority`
 * on `checkAuth()` (called once at app boot in App.tsx). Previously a zustand
 * `persist` middleware wrote {user, token, refreshToken} to localStorage
 * *unconditionally* (ignoring the user's "keep me signed in" choice) — a
 * third, uncoordinated writer alongside the now-retired session.ts/
 * persistent-auth.ts pair. See sessionAuthority.ts's file header for the full
 * root-cause writeup.
 *
 * The other half of O3: `refreshUserData` (and every other auth-consuming
 * call site) used to hard-logout on any 401 without attempting a silent
 * refresh first. That 401-then-refresh-then-retry logic now lives in exactly
 * one place — utils/api.ts's request pipeline — so nothing here needs to
 * special-case it; a thrown error means a refresh was already tried and
 * failed (see `error.refreshFailed`).
 */

interface AuthStore {
  // State
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isCheckingAuth: boolean; // Virtual state for initial app-start verification
  /** A background refresh definitively failed (refresh token itself invalid/
   *  expired) while the user was active on a page. Render an in-place
   *  re-auth overlay instead of yanking them to /login (item 7 / O3). */
  sessionExpired: boolean;
  /** A user-initiated hard logout is in flight: the store has been cleared
   *  and a full-document navigation to the landing page is already queued.
   *  Route guards must render nothing (not bounce to /login) for the frame
   *  or two before the browser tears the SPA down — otherwise the login
   *  page flashes on the way out (VD8 follow-up). */
  isLoggingOut: boolean;

  // Actions
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: (options?: { redirect?: boolean }) => void;
  refreshAuthToken: () => Promise<boolean>;
  updateUser: (user: Partial<User>) => void;
  refreshUserData: () => Promise<boolean>;
  checkAuth: () => Promise<void>;
  setLoading: (loading: boolean) => void;
  markSessionExpired: () => void;
  dismissSessionExpired: () => void;
}

function syncFromSession(set: (partial: Partial<AuthStore>) => void, extra: Partial<AuthStore> = {}) {
  const session = sessionAuthority.restore();
  set({
    user: (session?.user as unknown as User) ?? null,
    token: session?.token ?? null,
    refreshToken: session?.refreshToken ?? null,
    isAuthenticated: !!session,
    ...extra,
  });
}

export const useAuthStore = create<AuthStore>()((set, get) => {
  if (typeof window !== 'undefined') {
    // Explicit cross-tab logout (another tab cleared the session) — a real
    // hard logout, redirect included.
    window.addEventListener('srm-session:cleared-elsewhere', () => {
      get().logout({ redirect: true });
    });

    // VD8: Back after logout can restore a painted dashboard from bfcache
    // (SPA history still holds earlier /dashboard entries; location.replace
    // only drops the last one). pageshow+persisted re-checks storage — if
    // the session is gone, bounce to landing before the frozen chrome stays.
    window.addEventListener('pageshow', (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      if (sessionAuthority.restore()) return;
      if (isSessionGatedPath(window.location.pathname)) {
        window.location.replace(ROUTES.HOME);
      }
    });

    // Proactive/visibility-triggered silent refresh. On failure, surface the
    // soft overlay — never a hard redirect from a background event (O3).
    window.addEventListener('srm-session:refresh-needed', async () => {
      if (!get().isAuthenticated) return;
      const refreshed = await get().refreshAuthToken();
      if (!refreshed && get().isAuthenticated) {
        get().markSessionExpired();
      }
    });

    // Universal fallback: utils/api.ts dispatches this whenever ANY request
    // (not just the two paths above) hits a definitively-failed refresh —
    // e.g. a user-initiated mutation whose token happened to expire. Same
    // soft overlay, not a logout.
    window.addEventListener('srm-session:refresh-failed', () => {
      if (get().isAuthenticated) get().markSessionExpired();
    });
  }

  return {
    // Initial state
    user: null,
    token: null,
    refreshToken: null,
    isAuthenticated: false,
    isLoading: false,
    isCheckingAuth: true, // Only true on initial app mount
    sessionExpired: false,
    isLoggingOut: false,

    login: async (credentials: LoginCredentials) => {
      set({ isLoading: true });

      // The Google authorization code is single-use, so once a request for it
      // reaches our server, it must never be resent (apiClient's own 5xx
      // auto-retry is disabled below via retries: 0) — a resend after Google's
      // token endpoint already consumed the code fails with invalid_grant,
      // surfacing as a misleading "OAuth configuration error" instead of the
      // original failure. A pure network failure is different: the request
      // never left the browser (classic right-after-wake-from-sleep DNS not
      // resolved yet — net::ERR_NAME_NOT_RESOLVED), so the code is still
      // unused and a couple of short retries here are safe.
      const isNetworkFailure = (error: any) =>
        typeof error?.message === 'string' &&
        (error.message.includes('Failed to fetch') || error.message.includes('NetworkError') || error.message.includes('network'));

      let response;
      let attempt = 0;
      // eslint-disable-next-line no-constant-condition
      while (true) {
        try {
          response = await apiClient.post('/auth/google', credentials, undefined, 0);
          break;
        } catch (error: any) {
          if (attempt < 2 && isNetworkFailure(error)) {
            attempt += 1;
            await new Promise((resolve) => setTimeout(resolve, 1500));
            continue;
          }
          set({ isLoading: false });
          if (error?.response?.data) {
            throw new Error(JSON.stringify(error.response.data));
          }
          throw error;
        }
      }

      try {
        if (response.success && response.data) {
          const { token, refreshToken, user } = response.data as any;

          // 'remember_me' is stashed in sessionStorage by LoginPage right
          // before the (same-tab) redirect to Google — survives the redirect.
          const rememberMe = sessionStorage.getItem('remember_me') !== 'false';
          sessionStorage.removeItem('remember_me');

          sessionAuthority.save(token, refreshToken, user, rememberMe);
          sessionAuthority.startMonitoring();

          set({
            user,
            token,
            refreshToken,
            isAuthenticated: true,
            isLoading: false,
            sessionExpired: false,
          });
        } else {
          throw new Error(response.error?.message || 'Login failed');
        }
      } catch (error: any) {
        set({ isLoading: false });

        if (error?.response?.data) {
          throw new Error(JSON.stringify(error.response.data));
        }
        throw error;
      }
    },

    logout: ({ redirect = true }: { redirect?: boolean } = {}) => {
      sessionAuthority.clear();
      sessionAuthority.stopMonitoring();

      set({
        user: null,
        token: null,
        refreshToken: null,
        isAuthenticated: false,
        isLoading: false,
        sessionExpired: false,
        // Only the redirecting (user-initiated) path suppresses the guard's
        // bounce-to-/login; a background clear (redirect:false) still wants
        // the normal unauthenticated routing.
        isLoggingOut: redirect,
      });

      clearThemeStorage();

      if (redirect) {
        // VD8: landing, not login. replace() (not href assignment) so this
        // history entry is dropped — Back from landing cannot replay it as
        // a fresh SPA navigation to a still-mounted dashboard.
        window.location.replace(ROUTES.HOME);
      }
    },

    refreshAuthToken: async () => {
      const ok = await sessionAuthority.refreshTokens();
      if (ok) {
        syncFromSession(set as any);
      }
      return ok;
    },

    updateUser: (userData: Partial<User>) => {
      const { user } = get();
      if (!user) return;
      const updatedUser = { ...user, ...userData };
      sessionAuthority.updateUser(updatedUser as any);
      set({ user: updatedUser });
    },

    refreshUserData: async () => {
      try {
        const response = await apiClient.get<{ user: User } | User>('/auth/me');
        if (response.success && response.data) {
          const user = ('user' in (response.data as any) ? (response.data as any).user : response.data) as User;
          sessionAuthority.updateUser(user as any);
          set({ user });
          return true;
        }
        return false;
      } catch (error: any) {
        // utils/api.ts already attempted exactly one silent refresh before
        // this ever throws. `refreshFailed` means that refresh definitively
        // failed — a background poll (useUserRefresh) must never hard-logout
        // on this; show the in-place overlay instead (O3's core fix).
        if (error?.refreshFailed) {
          get().markSessionExpired();
        } else if (error?.code === 'USER_NOT_FOUND') {
          // The account itself is gone/revoked — no session to salvage.
          get().logout();
        }
        return false;
      }
    },

    checkAuth: async () => {
      set({ isLoading: true });

      const session = sessionAuthority.restore();
      if (!session) {
        set({ isLoading: false, isCheckingAuth: false });
        return;
      }

      try {
        // A same-origin call: if the access token is already expired,
        // utils/api.ts transparently refreshes and retries once before this
        // ever resolves or rejects — no manual pre-check needed here.
        const response = await apiClient.get<{ user: User } | User>('/auth/me');

        if (response.success && response.data) {
          const user = ('user' in (response.data as any) ? (response.data as any).user : response.data) as User;
          sessionAuthority.updateUser(user as any);
          syncFromSession(set as any, { isLoading: false, isCheckingAuth: false });
          sessionAuthority.startMonitoring();
        } else {
          sessionAuthority.clear();
          set({ user: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false, isCheckingAuth: false });
        }
      } catch (error: any) {
        const message = (error?.message || '').toLowerCase();
        const isNetworkish = message.includes('failed to fetch') || message.includes('network') || message.includes('timeout');

        if (isNetworkish) {
          // Don't punish a network blip at boot — proceed with the cached
          // session; monitoring + the next real request will reconcile.
          set({
            user: session.user as unknown as User,
            token: session.token,
            refreshToken: session.refreshToken,
            isAuthenticated: true,
            isLoading: false,
            isCheckingAuth: false,
          });
          sessionAuthority.startMonitoring();
        } else {
          // A definitive auth failure (refresh already retried and failed,
          // or the account is gone) — no session to restore.
          sessionAuthority.clear();
          set({ user: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false, isCheckingAuth: false });
        }
      }
    },

    setLoading: (loading: boolean) => {
      set({ isLoading: loading });
    },

    markSessionExpired: () => {
      set({ sessionExpired: true });
    },

    dismissSessionExpired: () => {
      set({ sessionExpired: false });
    },
  };
});

// Selectors for easier access
export const useUser = () => useAuthStore((state) => state.user);
export const useIsAuthenticated = () => useAuthStore((state) => state.isAuthenticated);
export const useAuthLoading = () => useAuthStore((state) => state.isLoading);
export const useUserRole = () => useAuthStore((state) => state.user?.role);
export const useSessionExpired = () => useAuthStore((state) => state.sessionExpired);

// Auth actions
export const useAuthActions = () => {
  const { login, logout, refreshAuthToken, updateUser, checkAuth, setLoading } = useAuthStore();
  return { login, logout, refreshAuthToken, updateUser, checkAuth, setLoading };
};
