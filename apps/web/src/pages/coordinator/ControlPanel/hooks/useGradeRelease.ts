import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useApiMutation } from '../../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
import { api } from '../../../../utils/api';
import { TrackOption } from '../types';

export type WindowStatus = 'open' | 'upcoming' | 'closed' | 'missing';

export interface ComponentEligibility {
  key: string;
  name: string;
  kind: 'internal' | 'external';
  submissionWindowStatus: WindowStatus;
  assessmentWindowStatus: WindowStatus;
}

export interface TrackEligibility {
  trackId: string;
  eligible: boolean;
  components: ComponentEligibility[];
}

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

  // Whether the whole assessment cycle (every DOM component's submission +
  // assessment windows, internal and external) has closed — the actual gate
  // for release, separate from "already released." Mirrored server-side in
  // POST /control/grades/release-final, which re-checks this itself.
  const eligibilityQueries = useQueries({
    queries: trackOptions.map(({ track }) => ({
      queryKey: queryKeys.evaluations.gradeReleaseEligibility(track._id),
      queryFn: async () => {
        const response = await api.get(`/control/grades/eligibility?trackId=${track._id}`);
        return response.success && response.data ? (response.data as TrackEligibility) : null;
      },
      staleTime: staleTimes.standard,
    })),
  });

  const releasedGrades: Record<string, boolean> = {};
  const eligibility: Record<string, TrackEligibility | null | undefined> = {};
  trackOptions.forEach(({ track }, i) => {
    releasedGrades[track._id] = (releasedQueries[i]?.data ?? 0) > 0;
    eligibility[track._id] = eligibilityQueries[i]?.data;
  });

  const eligibilityLoading = eligibilityQueries.some(q => q.isLoading);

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

  return {
    releasedGrades,
    eligibility,
    eligibilityLoading,
    releaseGrades,
  };
};
