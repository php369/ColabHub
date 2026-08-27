// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../utils/api', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const user = { id: 'u1', email: 'student@srmap.edu.in', name: 'Student', role: 'student' };

async function fresh() {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  const { apiClient } = await import('../utils/api');
  const { useAuthStore } = await import('./authStore');
  const { sessionAuthority } = await import('../lib/sessionAuthority');
  return { apiClient, useAuthStore, sessionAuthority };
}

/**
 * Regression tests for O3 ("keep me signed in" hard-logs-out on a
 * background-poll 401). The old `refreshUserData` matched error message
 * substrings and called `logout()` directly on any 401 — even though
 * utils/api.ts had already tried and failed a silent refresh, meaning the
 * *only* correct move left is a soft "please sign in again" prompt, not a
 * silent wipe of a session the user never asked to end.
 */
describe('authStore — background auth-error handling (O3)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('refreshUserData sets sessionExpired (soft) instead of logging out when a silent refresh already failed', async () => {
    const { apiClient, useAuthStore, sessionAuthority } = await fresh();
    sessionAuthority.save('tok', 'refresh', user, true);
    useAuthStore.setState({ user: user as any, isAuthenticated: true });

    const err = new Error('Session expired — please sign in again.');
    (err as any).refreshFailed = true;
    (apiClient.get as any).mockRejectedValue(err);

    const ok = await useAuthStore.getState().refreshUserData();

    expect(ok).toBe(false);
    expect(useAuthStore.getState().sessionExpired).toBe(true);
    // Critically: NOT logged out. The user is still "authenticated" in the
    // reactive sense so the overlay can render over their current page.
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it('refreshUserData hard-logs-out only when the account itself is gone (USER_NOT_FOUND)', async () => {
    const { apiClient, useAuthStore, sessionAuthority } = await fresh();
    sessionAuthority.save('tok', 'refresh', user, true);
    useAuthStore.setState({ user: user as any, isAuthenticated: true });

    const err = new Error('User not found');
    (err as any).code = 'USER_NOT_FOUND';
    (apiClient.get as any).mockRejectedValue(err);

    await useAuthStore.getState().refreshUserData();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(sessionAuthority.restore()).toBeNull();
  });

  it('checkAuth restores an authenticated session on a fresh boot with a valid persisted session', async () => {
    const { apiClient, useAuthStore, sessionAuthority } = await fresh();
    sessionAuthority.save('tok', 'refresh', user, true);
    (apiClient.get as any).mockResolvedValue({ success: true, data: { user } });

    await useAuthStore.getState().checkAuth();

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().isCheckingAuth).toBe(false);
    expect(useAuthStore.getState().user?.email).toBe(user.email);
  });

  it('checkAuth leaves the user logged out with no persisted session (no network call)', async () => {
    const { apiClient, useAuthStore } = await fresh();

    await useAuthStore.getState().checkAuth();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().isCheckingAuth).toBe(false);
    expect(apiClient.get).not.toHaveBeenCalled();
  });

  it('logout({redirect:false}) clears the session without navigating (used by background paths)', async () => {
    const { useAuthStore, sessionAuthority } = await fresh();
    sessionAuthority.save('tok', 'refresh', user, true);
    useAuthStore.setState({ user: user as any, isAuthenticated: true });

    useAuthStore.getState().logout({ redirect: false });

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(sessionAuthority.restore()).toBeNull();
    // Background clear keeps normal unauthenticated routing — no guard suppression.
    expect(useAuthStore.getState().isLoggingOut).toBe(false);
  });

  it('logout() full-document navigates to landing (VD8), not login', async () => {
    const { useAuthStore, sessionAuthority } = await fresh();
    sessionAuthority.save('tok', 'refresh', user, true);
    useAuthStore.setState({ user: user as any, isAuthenticated: true });

    const replace = vi.fn();
    vi.stubGlobal('location', { replace, pathname: '/dashboard', href: 'http://localhost/dashboard' });

    useAuthStore.getState().logout();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(sessionAuthority.restore()).toBeNull();
    expect(replace).toHaveBeenCalledWith('/');
    expect(replace).not.toHaveBeenCalledWith('/login');
    // Guards render nothing (not a bounce to /login) until the document nav lands.
    expect(useAuthStore.getState().isLoggingOut).toBe(true);
  });
});
