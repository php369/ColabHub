import { create } from 'zustand';

export type DualRole = 'institute-admin' | 'coordinator';

/**
 * MD14: which dashboard a dual-role user (institute-admin + isCoordinator)
 * currently sees. This is purely a client-side view preference — never sent
 * to the server, never part of the JWT — because the backend authorizes both
 * capabilities simultaneously regardless of which one is "active" here (see
 * roleService.ts's getAuthContext). Persisted to localStorage keyed by user
 * id so it survives reloads but stays scoped to this browser.
 */
interface DashboardViewState {
  activeDashboard: DualRole | null;
  /** Loads (or defaults) the stored preference for this user id into state. */
  loadForUser: (userId: string) => void;
  setActiveDashboard: (userId: string, dashboard: DualRole) => void;
}

function storageKey(userId: string): string {
  return `srm-active-dashboard:${userId}`;
}

function readStored(userId: string): DualRole | null {
  try {
    const value = localStorage.getItem(storageKey(userId));
    return value === 'institute-admin' || value === 'coordinator' ? value : null;
  } catch {
    // Private window / blocked storage — fall back to the default below.
    return null;
  }
}

export const useDashboardViewStore = create<DashboardViewState>((set) => ({
  activeDashboard: null,

  loadForUser: (userId: string) => {
    set({ activeDashboard: readStored(userId) ?? 'institute-admin' });
  },

  setActiveDashboard: (userId: string, dashboard: DualRole) => {
    try {
      localStorage.setItem(storageKey(userId), dashboard);
    } catch {
      // Best-effort persistence only — the in-memory switch below still works
      // for the rest of this session even if storage is unavailable.
    }
    set({ activeDashboard: dashboard });
  },
}));
