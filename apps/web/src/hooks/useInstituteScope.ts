import { useCallback, useMemo, useState } from 'react';
import { useAuthStore } from '../stores/authStore';

const ADMIN_SELECTION_STORAGE_KEY = 'admin-institute-scope';

export interface InstituteScope {
  /** The institute to scope reads/writes to. Null means "no scope" — for
   * admin this reads as "All institutes"; for a non-admin user it means their
   * session has no institute yet (shouldn't normally happen post-onboarding). */
  instituteId: string | null;
  /** True for the admin role, where instituteId is a UI selection rather than a session fact (GD8). */
  isAdminScope: boolean;
  /** No-op for non-admin roles. Persists the admin's picked institute (localStorage) across reloads. */
  setInstituteId: (id: string | null) => void;
}

/**
 * G1: single source of truth for "which institute am I looking at" —
 * every later G-phase (G4 Term Plan, G5 Eligibility Upload, G8 Control Panel,
 * G10 Master Control, ...) reads this instead of re-implementing selection.
 *
 * Non-admin roles (student/faculty/coordinator/view-only) are pinned to their
 * own session instituteId — no picker, no override.
 * Admin has no instituteId of its own (cross-institute by design, GD8) — its
 * selection is a UI-only pick, persisted in localStorage, defaulting to `null`
 * ("All"). The actual dropdown UI to change it lands in G4/G10; this hook just
 * owns the state so those phases don't each invent their own persistence.
 */
export function useInstituteScope(): InstituteScope {
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'admin';

  const [adminSelection, setAdminSelection] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(ADMIN_SELECTION_STORAGE_KEY);
  });

  const setInstituteId = useCallback((id: string | null) => {
    if (!isAdmin) return;
    setAdminSelection(id);
    if (typeof window === 'undefined') return;
    if (id) {
      window.localStorage.setItem(ADMIN_SELECTION_STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(ADMIN_SELECTION_STORAGE_KEY);
    }
  }, [isAdmin]);

  return useMemo(() => ({
    instituteId: isAdmin ? adminSelection : (user?.instituteId ?? null),
    isAdminScope: isAdmin,
    setInstituteId,
  }), [isAdmin, adminSelection, user?.instituteId, setInstituteId]);
}
