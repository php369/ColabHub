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
 * The admin's picked institute is deliberately **page-scoped, not global** —
 * each gated page wraps its own subtree in `<InstituteScopeProvider>`
 * (mounted once at that page's top-level component — `TermPlan/index.tsx`,
 * `EligibilityUpload.tsx`, `ControlPanel/index.tsx`,
 * `NotificationChannelsPage.tsx`), so a pick made on one of those pages never
 * leaks into another.
 *
 * The intent was always that a page's own internal sub-navigation (e.g. Term
 * Plan's term list → term detail → track wizard, or Control Panel's home →
 * windows → panels) keeps the same selection, only resetting when the admin
 * leaves that page family entirely. In practice it didn't: `AppLayout` keys
 * its route-transition animation on the exact `location.pathname`
 * (`key={location.pathname}`), which unmounts and remounts *everything*
 * under it — including this provider — on every single navigation, not just
 * ones that leave the page family. A plain in-memory `useState` was wiped on
 * every click, resetting the picker mid-task.
 *
 * Fixed by backing the selection with `sessionStorage`, namespaced per
 * `storageKey` (one per mount site above) so different gated pages never
 * share a selection. This survives the per-navigation remount within one
 * page family and, as a side effect, also survives leaving and returning to
 * the same page within a tab session (a deliberate improvement over the
 * original "always re-default" intent, not just a byproduct — an admin
 * bouncing between Control Panel and, say, Notifications shouldn't have to
 * re-pick the institute every time). It still does not survive a tab
 * close/new session, and each mount site's own storage key keeps this
 * independent of every other gated page.
 */
interface AdminSelectionContextValue {
  adminSelection: string | null;
  setAdminSelection: (id: string | null) => void;
}

const AdminSelectionContext = createContext<AdminSelectionContextValue | null>(null);

function storageKeyFor(scope: string): string {
  return `admin-institute-scope:${scope}`;
}

function readStoredSelection(scope: string): string | null {
  try {
    return sessionStorage.getItem(storageKeyFor(scope));
  } catch {
    // sessionStorage unavailable (private mode, etc.) — falls back to in-memory only.
    return null;
  }
}

export function InstituteScopeProvider({ children, storageKey }: { children: ReactNode; storageKey: string }) {
  const [adminSelection, setAdminSelectionState] = useState<string | null>(() => readStoredSelection(storageKey));

  const setAdminSelection = useCallback((id: string | null) => {
    setAdminSelectionState(id);
    try {
      if (id) sessionStorage.setItem(storageKeyFor(storageKey), id);
      else sessionStorage.removeItem(storageKeyFor(storageKey));
    } catch {
      // sessionStorage unavailable — selection still works in-memory for this mount.
    }
  }, [storageKey]);

  const value = useMemo(() => ({ adminSelection, setAdminSelection }), [adminSelection, setAdminSelection]);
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
 * still-loading/zero-institutes cases.
 *
 * Also re-defaults when the *stored* selection (sessionStorage now persists
 * it across a page-family session, see `InstituteScopeProvider`) no longer
 * appears in `institutes` — e.g. the institute was suspended/rejected since
 * it was picked. Without this, a stale id would silently stay selected
 * forever: every query on the page scopes to an id `InstituteSelect` can't
 * find in its own options list, so the trigger shows the empty placeholder
 * while everything underneath queries an institute the admin can no longer
 * even see in the dropdown — the same "blank picker, empty data" symptom as
 * the routing bug this persistence fix was meant to close, from an
 * unrelated cause.
 */
export function useDefaultInstituteSelection(
  scope: Pick<InstituteScope, 'instituteId' | 'isAdminScope' | 'setInstituteId'>,
  institutes: ActiveInstitute[],
  loading: boolean
): void {
  const { instituteId, isAdminScope, setInstituteId } = scope;
  useEffect(() => {
    if (!isAdminScope || loading || institutes.length === 0) return;
    const stillValid = instituteId && institutes.some((inst) => inst._id === instituteId);
    if (!stillValid) {
      setInstituteId(institutes[0]._id);
    }
  }, [isAdminScope, instituteId, loading, institutes, setInstituteId]);
}
