import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';

/**
 * Shared /users/dashboard-data query (P9A.1). Both DashboardPage and
 * useStudentTrackData read this endpoint — one query key means one network
 * call feeds both, and either can invalidate for the other.
 *
 * The response shape is the endpoint's own (user, tracks[], applications,
 * studentStatus, …) — consumers pick the slices they render. P9A.4 removed
 * the legacy /groups/my-group fallback: silently substituting a partial
 * `{group}` shape on aggregate failure is an O2 violation — it renders a
 * "not enrolled" empty state for the wrong reason. DashboardPage's isError
 * branch (9A.3) is the correct handling for a real failure.
 */
export function useDashboardData(enabled: boolean) {
  return useQuery<any>({
    queryKey: queryKeys.dashboard.data(),
    enabled,
    staleTime: staleTimes.standard,
    queryFn: async () => {
      const res = await api.get('/users/dashboard-data');
      if (res.success && res.data) return res.data;
      throw new Error(res.error?.message || 'Failed to load dashboard data');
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
