import { useQuery } from '@tanstack/react-query';
import { api } from '../../../../utils/api';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
import { Term, ProjectType, TrackOption } from '../types';

/**
 * Fetches the active term, its finalized tracks, and project-type labels — the
 * shared data source every window-management screen picks a track from (P2).
 * Only finalized tracks are offered: window creation reads a locked DOM.
 *
 * P9A.1: cache-backed via TanStack Query (`queryKeys.terms.activeTracks()`).
 * The query runs automatically on first mount and every ControlPanel screen
 * after that renders instantly from cache (tracks are admin config — 10 min
 * staleTime). No consumer needs a fetch-on-mount effect anymore.
 */

export interface ActiveTermTracksData {
  activeTerm: Term | null;
  projectTypes: ProjectType[];
  trackOptions: TrackOption[];
}

/**
 * Standalone so route-intent prefetching can warm this exact query (9A.4+).
 * G8: `instituteId` is only ever meaningful for admin (the ControlPanel
 * picker's selection) — every other role's `GET /terms` derives its own
 * session institute server-side regardless of what's passed here, so this
 * stays `undefined` for coordinator/view-only callers.
 */
export async function fetchActiveTermTracksData(instituteId?: string | null): Promise<ActiveTermTracksData> {
  const [termsRes, typesRes] = await Promise.all([
    api.get<Term[]>('/terms', { status: 'active', ...(instituteId ? { instituteId } : {}) }),
    api.get<ProjectType[]>('/terms/project-types', instituteId ? { instituteId } : {}),
  ]);

  const projectTypes = typesRes.success && Array.isArray(typesRes.data) ? typesRes.data : [];

  const activeTerms = termsRes.success && Array.isArray(termsRes.data) ? termsRes.data : [];
  const term = activeTerms[0] ?? null;

  if (!term) {
    return { activeTerm: null, projectTypes, trackOptions: [] };
  }

  const detailRes = await api.get<Term>(`/terms/${term._id}`);
  const activeTerm = detailRes.success && detailRes.data ? detailRes.data : term;

  const trackOptions: TrackOption[] = (activeTerm.tracks ?? [])
    .filter(track => track.status === 'finalized')
    .map(track => {
      const ptId = typeof track.projectTypeId === 'string' ? track.projectTypeId : track.projectTypeId._id;
      const projectType = projectTypes.find(pt => pt._id === ptId) ?? {
        _id: ptId,
        code: 'UNKNOWN',
        label: 'Unknown',
        active: true,
      };
      return {
        track,
        term: activeTerm,
        projectType,
        label: `${projectType.label} — ${activeTerm.academicYear} ${activeTerm.name}`,
      };
    })
    // Sorted by the short code — it's what the track pickers display.
    .sort((a, b) => a.projectType.code.localeCompare(b.projectType.code));

  return { activeTerm, projectTypes, trackOptions };
}

export const useTermTracks = (instituteId?: string | null) => {
  const query = useQuery({
    queryKey: queryKeys.terms.activeTracks(instituteId),
    queryFn: () => fetchActiveTermTracksData(instituteId),
    staleTime: staleTimes.config,
  });

  return {
    activeTerm: query.data?.activeTerm ?? null,
    projectTypes: query.data?.projectTypes ?? [],
    trackOptions: query.data?.trackOptions ?? [],
    /** True only when there is no cached data yet (first-ever load). */
    loading: query.isLoading,
    /** Explicit refresh for pull-to-refresh style actions; mount fetches are automatic. */
    refetch: query.refetch,
  };
};
