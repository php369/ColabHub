import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';

/**
 * Shared /users/dashboard-data query (P9A.1). Both DashboardPage and
 * useStudentTrackData read this endpoint — one query key means one network
 * call feeds both, and either can invalidate for the other.
 *
 * The response shape is the endpoint's own (user, group, enrollments,
 * applications, studentStatus, …) — consumers pick the slices they render.
 * If the primary endpoint fails, falls back to the legacy /groups/my-group
 * so the group card still renders (pre-P1 behavior, kept intentionally).
 */
export function useDashboardData(enabled: boolean) {
  return useQuery<any>({
    queryKey: queryKeys.dashboard.data(),
    enabled,
    staleTime: staleTimes.standard,
    queryFn: async () => {
      try {
        const res = await api.get('/users/dashboard-data');
        if (res.success && res.data) return res.data;
        throw new Error(res.error?.message || 'Failed to load dashboard data');
      } catch (err) {
        // Legacy fallback: still show the group if only the aggregate failed.
        const groupRes = await api.get('/groups/my-group').catch(() => null);
        if (groupRes?.success && groupRes.data) return { group: groupRes.data };
        throw err;
      }
    },
  });
}

/** Invalidate the dashboard aggregate (used by refresh events/mutations). */
export function useInvalidateDashboard() {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    [queryClient]
  );
}
