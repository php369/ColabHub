import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useApiMutation } from '../../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
import { api } from '../../../../utils/api';
import { Window, TrackOption } from '../types';

export const useGradeRelease = (trackOptions: TrackOption[]) => {
  const queryClient = useQueryClient();

  // One cached query per track — GET /student-evaluations/released-count
  // already accepts a trackId (not a projectType) query (P2). Keying by
  // queryKeys.evaluations.releasedCount(trackId) shares the cache with any
  // other surface that checks the same track's release status.
  const releasedQueries = useQueries({
    queries: trackOptions.map(({ track }) => ({
      queryKey: queryKeys.evaluations.releasedCount(track._id),
      queryFn: async () => {
        const response = await api.get(`/student-evaluations/released-count?trackId=${track._id}`);
        return response.success && response.data ? (response.data as any).count : 0;
      },
      staleTime: staleTimes.standard,
    })),
  });

  const releasedGrades: Record<string, boolean> = {};
  trackOptions.forEach(({ track }, i) => {
    releasedGrades[track._id] = (releasedQueries[i]?.data ?? 0) > 0;
  });

  const releaseGradesMutation = useApiMutation<{ message?: string }, string>(
    (trackId) => api.post('/control/grades/release-final', { trackId }),
    {
      successMessage: (data) => data?.message || 'Final grades released successfully',
      onSuccess: (_data, trackId) => {
        queryClient.setQueryData(queryKeys.evaluations.releasedCount(trackId), 1);
      },
    }
  );

  const releaseGrades = async (trackId: string) => {
    try {
      await releaseGradesMutation.mutateAsync(trackId);
      return true;
    } catch {
      // useApiMutation already surfaced the error toast.
      return false;
    }
  };

  // Check if a grade release window is currently active for any track
  const isGradeReleaseWindowActive = (windows: Window[]) => {
    const now = new Date();
    return windows.some(window => {
      const start = new Date(window.startDate);
      const end = new Date(window.endDate);
      return window.windowType === 'grade_release' && now >= start && now <= end;
    });
  };

  return {
    releasedGrades,
    releaseGrades,
    isGradeReleaseWindowActive,
  };
};
