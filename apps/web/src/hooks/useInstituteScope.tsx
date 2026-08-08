import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { useAuthStore } from '../stores/authStore';
import { ActiveInstitute } from './useActiveInstitutes';

export interface InstituteScope {
  /** The institute to scope reads/writes to. Null means "no scope" — for
   * admin this reads as "All institutes"; for a non-admin user it means their
   * session has no institute yet (shouldn't normally happen post-onboarding). */
  instituteId: string | null;
  /** True for the admin role, where instituteId is a UI selection rather than a session fact (GD8). */
  isAdminScope: boolean;
  /** No-op for non-admin roles. */
  setInstituteId: (id: string | null) => void;
}

/**
 * The admin's picked institute is deliberately **page-scoped, not global or
 * persisted** — navigating away from Term Plan (or Eligibility Upload) to any
 * other admin page and back re-defaults (via `useDefaultInstituteSelection`)
 * rather than silently reusing whatever institute was picked elsewhere. Each
 * gated page wraps its own subtree in `<InstituteScopeProvider>` (mounted
 * once at that page's top-level component — `TermPlan/index.tsx`,
 * `EligibilityUpload.tsx`); the plain `useState` inside it is destroyed when
 * React Router unmounts that route on navigation, so a return visit starts
 * from the default again, with no localStorage/store needed.
 *
 * A page's own internal sub-navigation (e.g. Term Plan's term list → term
 * detail → track wizard) does NOT remount the provider, since those are
 * nested routes inside the same top-level page component — the selection
 * correctly survives moving around *within* one page.
 */
interface AdminSelectionContextValue {
  adminSelection: string | null;
  setAdminSelection: (id: string | null) => void;
}

const AdminSelectionContext = createContext<AdminSelectionContextValue | null>(null);

export function InstituteScopeProvider({ children }: { children: ReactNode }) {
  const [adminSelection, setAdminSelection] = useState<string | null>(null);
  const value = useMemo(() => ({ adminSelection, setAdminSelection }), [adminSelection]);
  return (
    <AdminSelectionContext.Provider value={value}>
      {children}
    </AdminSelectionContext.Provider>
  );
}

/**
 * Non-admin roles (student/faculty/coordinator/view-only) are pinned to
 * their own session instituteId — no picker, no override, no provider
 * needed. Admin has no instituteId of its own (cross-institute by design,
 * GD8); reading this hook without wrapping in `<InstituteScopeProvider>`
 * (e.g. FeedbackPage, which only needs `isAdminScope`) is safe — `instituteId`
 * just reads as unset.
 */
export function useInstituteScope(): InstituteScope {
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'admin';
  const ctx = useContext(AdminSelectionContext);

  const setInstituteId = useCallback((id: string | null) => {
    if (!isAdmin) return;
    ctx?.setAdminSelection(id);
  }, [isAdmin, ctx]);

  return useMemo(() => ({
    instituteId: isAdmin ? (ctx?.adminSelection ?? null) : (user?.instituteId ?? null),
    isAdminScope: isAdmin,
    setInstituteId,
  }), [isAdmin, ctx?.adminSelection, user?.instituteId, setInstituteId]);
}

/**
 * Auto-picks the first institute for a gated admin surface (Term Plan,
 * Eligibility Upload, Control Panel, Notification Rules) instead of making
 * the admin land on a bare picker grid first — the content renders
 * immediately, pre-scoped, and the dropdown these pages put in their header
 * is there for switching, not for an initial required choice. No-ops for
 * non-admin roles (setInstituteId already no-ops there) and for the
 * already-selected/still-loading/zero-institutes cases.
 */
export function useDefaultInstituteSelection(
  scope: Pick<InstituteScope, 'instituteId' | 'isAdminScope' | 'setInstituteId'>,
  institutes: ActiveInstitute[],
  loading: boolean
): void {
  const { instituteId, isAdminScope, setInstituteId } = scope;
  useEffect(() => {
    if (isAdminScope && !instituteId && !loading && institutes.length > 0) {
      setInstituteId(institutes[0]._id);
    }
  }, [isAdminScope, instituteId, loading, institutes, setInstituteId]);
}
