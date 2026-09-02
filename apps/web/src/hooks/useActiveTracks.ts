import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from '../utils/api';
import { queryKeys, staleTimes } from '../lib/queryKeys';
import type { TermTrack } from '../types/track';

/**
 * Lean, role-agnostic view of "which tracks can I act on right now" — the
 * active term's *finalized* tracks with their project-type label attached.
 * Mirrors pages/coordinator/ControlPanel/hooks/useTermTracks.ts's data source
 * (same `/terms?status=active` + `/terms/:id` + `/terms/project-types` calls)
 * but returns a smaller shape so non-coordinator features (faculty project
 * proposals) don't take a dependency on the coordinator feature folder.
 */

export interface ActiveTrackOption {
  trackId: string;
  code: string;
  label: string;
  groupRules: TermTrack['groupRules'];
}

interface ProjectTypeDTO {
  _id: string;
  code: string;
  label: string;
}

type TermTrackDTO = Omit<TermTrack, 'projectTypeId'> & { projectTypeId: string | ProjectTypeDTO };

interface TermDTO {
  _id: string;
  academicYear: string;
  name: string;
  tracks?: TermTrackDTO[];
}

async function fetchActiveTrackOptions(instituteId?: string | null): Promise<ActiveTrackOption[]> {
  const [termsRes, typesRes] = await Promise.all([
    api.get<TermDTO[]>('/terms', { status: 'active', ...(instituteId ? { instituteId } : {}) }),
    api.get<ProjectTypeDTO[]>('/terms/project-types', instituteId ? { instituteId } : {}),
  ]);

  const activeTerms = termsRes.success && Array.isArray(termsRes.data) ? termsRes.data : [];
  const term = activeTerms[0];
  if (!term) return [];

  const projectTypes = typesRes.success && Array.isArray(typesRes.data) ? typesRes.data : [];

  const detailRes = await api.get<TermDTO>(`/terms/${term._id}`);
  const fullTerm = detailRes.success && detailRes.data ? detailRes.data : term;

  return (fullTerm.tracks ?? [])
    .filter(track => track.status === 'finalized')
    .map(track => {
      const ptId = typeof track.projectTypeId === 'string' ? track.projectTypeId : track.projectTypeId._id;
      const projectType = typeof track.projectTypeId === 'object' ? track.projectTypeId : projectTypes.find(pt => pt._id === ptId);
      const label = projectType?.label ?? 'Track';
      return {
        trackId: track._id,
        code: projectType?.code ?? 'TRACK',
        label: `${label} — ${fullTerm.academicYear} ${fullTerm.name}`,
        groupRules: track.groupRules,
      };
    })
    // Sorted by the short code — it's what the track pickers display.
    .sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * `instituteId` is only ever meaningful for admin (G10's Add User drawer,
 * cross-institute per GD8) — every other caller's `GET /terms?status=active`
 * derives its own session institute server-side regardless, so existing
 * callers (faculty project proposals) are unaffected by leaving it unset.
 */
export function useActiveTracks(instituteId?: string | null) {
  const query = useQuery({
    queryKey: queryKeys.terms.finalizedTrackOptions(instituteId),
    queryFn: () => fetchActiveTrackOptions(instituteId),
    staleTime: staleTimes.config,
  });

  return {
    tracks: query.data ?? [],
    loading: query.isLoading,
    refetch: query.refetch,
  };
}

/**
 * Which of the given tracks currently have an open 'proposal' window — the
 * DOM-driven replacement for the legacy `isProposalOpen()` helper, which
 * matched on a `projectType` field the Window model dropped in P1.
 * Uses its own cache key (`proposalOpen`) — never share with the raw window
 * list key or a boolean will poison array consumers.
 */
export function useTrackProposalStatus(trackIds: string[]) {
  const queries = useQueries({
    queries: trackIds.map(trackId => ({
      queryKey: queryKeys.windows.proposalOpen(trackId),
      queryFn: async () => {
        const res = await api.get<any[]>('/windows', { trackId });
        const windows = res.success && Array.isArray(res.data) ? res.data : [];
        const now = Date.now();
        const proposalWindow = windows.find((w: any) => w.windowType === 'proposal');
        return !!proposalWindow
          && now >= +new Date(proposalWindow.startDate)
          && now <= +new Date(proposalWindow.endDate);
      },
      staleTime: staleTimes.standard,
    })),
  });

  const openTrackIds = new Set(
    trackIds.filter((trackId, i) => queries[i]?.data === true)
  );
  const loading = queries.some(q => q.isLoading);

  return { openTrackIds, loading };
}
