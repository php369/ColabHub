import { API_BASE_URL, STORAGE_KEYS } from '../utils/constants';
import { tokenRefreshQueue } from '../utils/tokenRefreshQueue';

/**
 * Single session authority (P9A.2 — collapses three previously-independent,
 * uncoordinated auth-persistence systems into one):
 *   1. utils/session.ts's SessionManager — always wrote to localStorage.
 *   2. utils/persistent-auth.ts's PersistentAuth — localStorage OR sessionStorage
 *      by `rememberMe`, plus its own 30d/28d courtesy timers.
 *   3. authStore's zustand `persist` middleware — unconditionally wrote
 *      {user, token, refreshToken} to localStorage regardless of rememberMe.
 *
 * Root cause of the "keep me signed in" bug (O3) was NOT primarily the storage
 * split (that was a real, separate correctness bug — see migrateLegacy below)
 * but `authStore.refreshUserData()` hard-logging-out on any 401 from
 * `/auth/me` without ever attempting a silent refresh first, combined with
 * `useUserRefresh`'s 5-minute poll: a backgrounded tab throttles the old
 * proactive setTimeout refresh, the 15-minute access token then genuinely
 * expires, and the next 5-minute poll's 401 nuked a session that had a
 * perfectly valid 30-day refresh token sitting right there. Fixed by moving
 * 401-handling into one place (utils/api.ts's request pipeline) that always
 * attempts exactly one silent refresh before ever surfacing an auth failure.
 *
 * This module owns: the one storage-location decision (rememberMe), the one
 * refresh scheduler, and the one refresh HTTP call. It intentionally has no
 * dependency on authStore or apiClient (raw `fetch` for the refresh call) to
 * avoid a circular import — both authStore and utils/api.ts depend on this
 * module, never the other way around.
 */

export interface SessionUser {
  id: string;
  email: string;
  name?: string;
  role: string;
  [key: string]: unknown;
}

export interface Session {
  token: string;
  refreshToken: string;
  user: SessionUser;
  rememberMe: boolean;
  lastActivity: number;
}

const META_KEY = 'srm_portal_session';
// 28 days: a client-side courtesy trim of long-idle local sessions. The real
// lifetime authority is the backend's 30-day refresh-token expiry, enforced
// server-side on every /auth/refresh call — this is not a security boundary.
const INACTIVITY_LIMIT_MS = 28 * 24 * 60 * 60 * 1000;
// Proactively refresh 5 minutes before the access token's own `exp` claim.
const PROACTIVE_REFRESH_LEAD_MS = 5 * 60 * 1000;

const LEGACY_KEYS = {
  authSession: 'auth_session',
  authBackup: 'auth_backup',
  zustandStore: 'auth-store',
};

function parseJwt(token: string): { exp?: number; [key: string]: unknown } | null {
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string): boolean {
  const payload = parseJwt(token);
  if (!payload?.exp) return true;
  return payload.exp < Math.floor(Date.now() / 1000);
}

export function getTokenExpirationTime(token: string): number | null {
  const payload = parseJwt(token);
  return payload?.exp ? payload.exp * 1000 : null;
}

class SessionAuthority {
  private static instance: SessionAuthority;
  private refreshTimer: number | null = null;
  private legacyMigrated = false;
  private monitoring = false;

  static getInstance(): SessionAuthority {
    if (!SessionAuthority.instance) {
      SessionAuthority.instance = new SessionAuthority();
    }
    return SessionAuthority.instance;
  }

  private storageFor(rememberMe: boolean): Storage {
    return rememberMe ? localStorage : sessionStorage;
  }

  private readFrom(storage: Storage): Session | null {
    try {
      const raw = storage.getItem(META_KEY);
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  }

  /**
   * One-time adoption of the three retired storage systems, then scrubs every
   * legacy key from both storages so nothing keeps writing behind this
   * module's back. Idempotent: safe to call on every `restore()`.
   */
  migrateLegacy(): void {
    if (this.legacyMigrated || typeof window === 'undefined') return;
    this.legacyMigrated = true;

    const alreadyOnNewScheme = this.readFrom(localStorage) || this.readFrom(sessionStorage);

    if (!alreadyOnNewScheme) {
      for (const storage of [localStorage, sessionStorage]) {
        const raw = storage.getItem(LEGACY_KEYS.authSession);
        if (!raw) continue;
        try {
          const legacy = JSON.parse(raw);
          if (legacy?.token && legacy?.refreshToken && legacy?.user) {
            this.save(legacy.token, legacy.refreshToken, legacy.user, legacy.rememberMe ?? true, false);
            break;
          }
        } catch {
          // corrupt legacy blob — ignore, treat as no session to adopt
        }
      }
    }

    for (const storage of [localStorage, sessionStorage]) {
      storage.removeItem(LEGACY_KEYS.authSession);
      storage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
      storage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
      storage.removeItem(STORAGE_KEYS.USER_DATA);
    }
    localStorage.removeItem(LEGACY_KEYS.authBackup);
    // The zustand persist blob unconditionally held live tokens in localStorage
    // regardless of rememberMe — must be scrubbed or a "don't remember me"
    // session would survive a browser restart via this leftover key.
    localStorage.removeItem(LEGACY_KEYS.zustandStore);
  }

  /** Persist a session. Clears the *other* storage so exactly one location
   *  ever holds a copy — prevents a stale copy resurrecting after a later
   *  login with a different `rememberMe` choice. */
  save(
    token: string,
    refreshToken: string,
    user: SessionUser,
    rememberMe: boolean,
    resetActivity = true
  ): void {
    const storage = this.storageFor(rememberMe);
    const other = this.storageFor(!rememberMe);
    const previous = this.readFrom(storage);

    const session: Session = {
      token,
      refreshToken,
      user,
      rememberMe,
      lastActivity: resetActivity ? Date.now() : previous?.lastActivity ?? Date.now(),
    };

    storage.setItem(META_KEY, JSON.stringify(session));
    other.removeItem(META_KEY);
    this.scheduleRefresh(token);
  }

  /** Read the current session, evicting it if idle past the courtesy limit. */
  restore(): Session | null {
    this.migrateLegacy();
    const session = this.readFrom(localStorage) || this.readFrom(sessionStorage);
    if (!session) return null;

    if (Date.now() - session.lastActivity > INACTIVITY_LIMIT_MS) {
      this.clear();
      return null;
    }
    return session;
  }

  getToken(): string | null {
    return this.restore()?.token ?? null;
  }

  getLoginHint(): string | null {
    return this.restore()?.user?.email ?? null;
  }

  updateUser(user: SessionUser): void {
    const session = this.restore();
    if (!session) return;
    session.user = user;
    this.storageFor(session.rememberMe).setItem(META_KEY, JSON.stringify(session));
  }

  /** Bump the idle-eviction clock (call on real user activity). */
  touch(): void {
    const session = this.restore();
    if (!session) return;
    session.lastActivity = Date.now();
    this.storageFor(session.rememberMe).setItem(META_KEY, JSON.stringify(session));
  }

  clear(): void {
    this.clearRefreshTimer();
    localStorage.removeItem(META_KEY);
    sessionStorage.removeItem(META_KEY);
  }

  private clearRefreshTimer(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private scheduleRefresh(token: string): void {
    this.clearRefreshTimer();
    const expiresAt = getTokenExpirationTime(token);
    if (!expiresAt) return;

    const delay = expiresAt - Date.now() - PROACTIVE_REFRESH_LEAD_MS;
    if (delay > 0) {
      this.refreshTimer = window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('srm-session:refresh-needed'));
      }, delay);
    } else {
      // Already within the refresh window (e.g. tab was backgrounded through
      // it) — ask for a refresh right away instead of silently never firing.
      window.dispatchEvent(new CustomEvent('srm-session:refresh-needed'));
    }
  }

  /**
   * The one refresh HTTP call in the app, single-flighted via tokenRefreshQueue
   * so concurrent callers (proactive timer, a 401 in flight, checkAuth) share
   * one network round trip. On a definitive rejection (the refresh token
   * itself is invalid/expired) the session is cleared; on a network error the
   * session is left intact so a later attempt can still succeed.
   */
  async refreshTokens(): Promise<boolean> {
    return tokenRefreshQueue.refresh(async () => {
      const session = this.restore();
      if (!session?.refreshToken) return false;

      let response: Response;
      try {
        response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
      } catch {
        return false; // network error — keep the session, don't punish a blip
      }

      if (!response.ok) {
        if (response.status >= 400 && response.status < 500) this.clear();
        return false;
      }

      const body = await response.json().catch(() => null);
      if (!body?.success || !body.data?.token) {
        this.clear();
        return false;
      }

      this.save(
        body.data.token,
        body.data.refreshToken || session.refreshToken,
        session.user,
        session.rememberMe,
        false
      );
      return true;
    });
  }

  /** Cross-tab + focus/visibility monitoring. Call once per app lifetime. */
  startMonitoring(): void {
    if (this.monitoring || typeof window === 'undefined') return;
    this.monitoring = true;

    window.addEventListener('storage', this.handleStorageEvent);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  stopMonitoring(): void {
    this.monitoring = false;
    window.removeEventListener('storage', this.handleStorageEvent);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.clearRefreshTimer();
  }

  private handleStorageEvent = (event: StorageEvent): void => {
    // sessionStorage never fires cross-tab; only localStorage removal here
    // means "the session was actually cleared" (explicit logout elsewhere,
    // or that tab's own session died) — a real, hard cross-tab logout signal.
    if (event.key === META_KEY && event.storageArea === localStorage && !event.newValue) {
      window.dispatchEvent(new CustomEvent('srm-session:cleared-elsewhere'));
    }
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) return;
    const session = this.restore();
    if (!session) return;
    this.touch();
    if (isTokenExpired(session.token)) {
      window.dispatchEvent(new CustomEvent('srm-session:refresh-needed'));
    }
  };
}

export const sessionAuthority = SessionAuthority.getInstance();
