import { useEffect } from 'react';
import { useAuthStore } from '../stores/authStore';
import { useDashboardViewStore, type DualRole } from '../stores/dashboardViewStore';
import type { User } from '../types';

/**
 * MD14: the capabilities a user actually holds, independent of which one is
 * "active" in the UI right now. `['institute-admin', 'coordinator']` for a
 * dual-role user, `[user.role]` for everyone else — every existing
 * single-role check stays byte-identical for non-dual users.
 */
export function getCapabilities(user: User | null | undefined): string[] {
  if (!user) return [];
  if (user.role === 'institute-admin' && user.isCoordinator) {
    return ['institute-admin', 'coordinator'];
  }
  return [user.role];
}

export function isDualRoleUser(user: User | null | undefined): boolean {
  return getCapabilities(user).length > 1;
}

/**
 * The role whose dashboard/nav should render right now. For a dual-role
 * user this follows their stored dashboard preference (defaulting to
 * 'institute-admin'); for everyone else it's just `user.role`, unchanged
 * from today. Never use this for access control — it's a view choice, not a
 * capability check (use `hasRole`/`getCapabilities` for that).
 */
export function useActiveRole(): User['role'] | undefined {
  const user = useAuthStore((state) => state.user);
  const activeDashboard = useDashboardViewStore((state) => state.activeDashboard);
  const loadForUser = useDashboardViewStore((state) => state.loadForUser);
  const dual = isDualRoleUser(user);

  useEffect(() => {
    if (user && dual) loadForUser(user.id);
  }, [user, dual, loadForUser]);

  if (!user) return undefined;
  if (!dual) return user.role;
  return activeDashboard ?? 'institute-admin';
}

/** Switches a dual-role user's active dashboard. No-op for anyone else. */
export function useSetActiveDashboard(): (dashboard: DualRole) => void {
  const user = useAuthStore((state) => state.user);
  const setActiveDashboard = useDashboardViewStore((state) => state.setActiveDashboard);
  return (dashboard: DualRole) => {
    if (user) setActiveDashboard(user.id, dashboard);
  };
}
