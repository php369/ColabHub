// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

const user = { id: 'u1', email: 'student@srmap.edu.in', role: 'student' };

async function freshAuthority() {
  vi.resetModules();
  const mod = await import('./sessionAuthority');
  return mod;
}

describe('sessionAuthority', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rememberMe=true stores in localStorage and survives a "restart" (fresh module instance)', async () => {
    const { sessionAuthority } = await freshAuthority();
    sessionAuthority.save('tok', 'refresh', user, true);

    expect(localStorage.getItem('srm_portal_session')).not.toBeNull();
    expect(sessionStorage.getItem('srm_portal_session')).toBeNull();

    const { sessionAuthority: reloaded } = await freshAuthority();
    const session = reloaded.restore();
    expect(session?.token).toBe('tok');
    expect(session?.user.email).toBe('student@srmap.edu.in');
  });

  it('rememberMe=false stores only in sessionStorage', async () => {
    const { sessionAuthority } = await freshAuthority();
    sessionAuthority.save('tok', 'refresh', user, false);

    expect(sessionStorage.getItem('srm_portal_session')).not.toBeNull();
    expect(localStorage.getItem('srm_portal_session')).toBeNull();
  });

  it('save() clears any copy in the other storage (no stale duplicate across a rememberMe change)', async () => {
    const { sessionAuthority } = await freshAuthority();
    sessionAuthority.save('tok', 'refresh', user, true); // localStorage
    sessionAuthority.save('tok2', 'refresh2', user, false); // now sessionStorage

    expect(localStorage.getItem('srm_portal_session')).toBeNull();
    expect(sessionStorage.getItem('srm_portal_session')).not.toBeNull();
  });

  it('clear() wipes both storages', async () => {
    const { sessionAuthority } = await freshAuthority();
    sessionAuthority.save('tok', 'refresh', user, true);
    sessionAuthority.clear();
    expect(sessionAuthority.restore()).toBeNull();
  });

  it('evicts a session idle past the 28-day courtesy limit', async () => {
    const { sessionAuthority } = await freshAuthority();
    sessionAuthority.save('tok', 'refresh', user, true);

    const raw = JSON.parse(localStorage.getItem('srm_portal_session')!);
    raw.lastActivity = Date.now() - 29 * 24 * 60 * 60 * 1000;
    localStorage.setItem('srm_portal_session', JSON.stringify(raw));

    expect(sessionAuthority.restore()).toBeNull();
  });

  it('migrates a legacy persistent-auth `auth_session` blob and scrubs legacy keys', async () => {
    localStorage.setItem(
      'auth_session',
      JSON.stringify({ token: 'legacy-tok', refreshToken: 'legacy-refresh', user, rememberMe: true, lastActivity: Date.now() })
    );
    localStorage.setItem('srm_portal_token', 'stale');
    localStorage.setItem('auth-store', JSON.stringify({ state: { token: 'stale', refreshToken: 'stale', user } }));

    const { sessionAuthority } = await freshAuthority();
    const session = sessionAuthority.restore();

    expect(session?.token).toBe('legacy-tok');
    expect(localStorage.getItem('auth_session')).toBeNull();
    expect(localStorage.getItem('srm_portal_token')).toBeNull();
    expect(localStorage.getItem('auth-store')).toBeNull();
  });

  it('does not re-adopt a legacy blob once already migrated onto the new scheme', async () => {
    const { sessionAuthority } = await freshAuthority();
    sessionAuthority.save('current-tok', 'current-refresh', user, true);

    localStorage.setItem(
      'auth_session',
      JSON.stringify({ token: 'legacy-tok', refreshToken: 'legacy-refresh', user, rememberMe: true, lastActivity: Date.now() })
    );

    expect(sessionAuthority.restore()?.token).toBe('current-tok');
  });

  describe('refreshTokens', () => {
    it('rotates in a new token pair on success', async () => {
      const { sessionAuthority } = await freshAuthority();
      sessionAuthority.save('old-tok', 'old-refresh', user, true);

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ success: true, data: { token: 'new-tok', refreshToken: 'new-refresh' } }),
        })
      );

      const ok = await sessionAuthority.refreshTokens();
      expect(ok).toBe(true);
      expect(sessionAuthority.restore()?.token).toBe('new-tok');
    });

    it('clears the session on a definitive 4xx rejection', async () => {
      const { sessionAuthority } = await freshAuthority();
      sessionAuthority.save('old-tok', 'old-refresh', user, true);

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));

      const ok = await sessionAuthority.refreshTokens();
      expect(ok).toBe(false);
      expect(sessionAuthority.restore()).toBeNull();
    });

    it('keeps the session intact on a network error (does not punish a blip)', async () => {
      const { sessionAuthority } = await freshAuthority();
      sessionAuthority.save('old-tok', 'old-refresh', user, true);

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

      const ok = await sessionAuthority.refreshTokens();
      expect(ok).toBe(false);
      expect(sessionAuthority.restore()?.token).toBe('old-tok');
    });

    it('returns false immediately with no session (no network call)', async () => {
      const { sessionAuthority } = await freshAuthority();
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const ok = await sessionAuthority.refreshTokens();
      expect(ok).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
