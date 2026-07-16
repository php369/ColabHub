import { useApiQuery, useApiMutation } from '../../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
import { termPlanApi, TrackInput } from '../api';
import { TermWithTracksDTO, TermTrackDTO } from '../types';

export function useTermDetail(termId: string | undefined) {
  // P9A.7: keyed by termId so switching terms never flashes another term's
  // cached tracks (each term gets its own cache entry); config staleTime +
  // refetchOnWindowFocus off (global default) so an alt-tab mid-wizard can't
  // reset a step's in-progress edits underneath it. The wizard step
  // components (DomStep etc.) seed their local form state from a one-time
  // `useState(prop)` initializer, not a `useEffect` re-sync — they only
  // re-seed on remount, so TrackWizardPage keys its step content by
  // `track._id` to force a fresh mount (and fresh seed) whenever the
  // selected track changes, cache hit or not.
  const query = useApiQuery<TermWithTracksDTO>(
    queryKeys.terms.detail(termId ?? ''),
    () => termPlanApi.getTerm(termId as string),
    { enabled: !!termId, staleTime: staleTimes.config }
  );

  // addTrack/finalizeTrack/archiveTrack: errorToast false — AddTrackModal and
  // ReviewStep already wrap these in their own try/catch with success/error
  // toasts. updateTrack keeps the wrapper's default error toast — none of the
  // wizard step components (DomStep et al.) had any save-failure toast before
  // this phase (a real, pre-existing gap; `withSaving`'s try/finally has no
  // catch), so this is a genuine fix, not a double-toast risk.
  const addTrackMutation = useApiMutation<TermTrackDTO, { projectTypeId: string }>(
    ({ projectTypeId }) => termPlanApi.addTrack(termId as string, { projectTypeId }),
    { invalidates: termId ? [queryKeys.terms.detail(termId)] : [], errorToast: false }
  );
  const updateTrackMutation = useApiMutation<TermTrackDTO, { trackId: string; data: TrackInput }>(
    ({ trackId, data }) => termPlanApi.updateTrack(trackId, data),
    { invalidates: termId ? [queryKeys.terms.detail(termId)] : [] }
  );
  const finalizeTrackMutation = useApiMutation<TermTrackDTO, string>(
    (trackId) => termPlanApi.finalizeTrack(trackId),
    { invalidates: termId ? [queryKeys.terms.detail(termId)] : [], errorToast: false }
  );
  const archiveTrackMutation = useApiMutation<TermTrackDTO, string>(
    (trackId) => termPlanApi.archiveTrack(trackId),
    { invalidates: termId ? [queryKeys.terms.detail(termId)] : [], errorToast: false }
  );

  const addTrack = async (projectTypeId: string) => {
    if (!termId) throw new Error('No term selected');
    return addTrackMutation.mutateAsync({ projectTypeId });
  };
  const updateTrack = async (trackId: string, data: TrackInput) =>
    updateTrackMutation.mutateAsync({ trackId, data });
  const finalizeTrack = async (trackId: string) => finalizeTrackMutation.mutateAsync(trackId);
  const archiveTrack = async (trackId: string) => archiveTrackMutation.mutateAsync(trackId);

  return {
    term: query.data ?? null,
    loading: query.isLoading,
    refresh: query.refetch,
    addTrack,
    updateTrack,
    finalizeTrack,
    archiveTrack,
  };
}
