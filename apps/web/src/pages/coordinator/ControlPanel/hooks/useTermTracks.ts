import { useState, useCallback } from 'react';
import { api } from '../../../../utils/api';
import { Term, ProjectType, TrackOption } from '../types';

/**
 * Fetches the active term, its finalized tracks, and project-type labels — the
 * shared data source every window-management screen picks a track from (P2).
 * Only finalized tracks are offered: window creation reads a locked DOM.
 */
export const useTermTracks = () => {
  const [activeTerm, setActiveTerm] = useState<Term | null>(null);
  const [projectTypes, setProjectTypes] = useState<ProjectType[]>([]);
  const [trackOptions, setTrackOptions] = useState<TrackOption[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchActiveTermTracks = useCallback(async () => {
    setLoading(true);
    try {
      const [termsRes, typesRes] = await Promise.all([
        api.get<Term[]>('/terms?status=active'),
        api.get<ProjectType[]>('/terms/project-types'),
      ]);

      const types = typesRes.success && Array.isArray(typesRes.data) ? typesRes.data : [];
      setProjectTypes(types);

      const activeTerms = termsRes.success && Array.isArray(termsRes.data) ? termsRes.data : [];
      const term = activeTerms[0] ?? null;

      if (!term) {
        setActiveTerm(null);
        setTrackOptions([]);
        return;
      }

      const detailRes = await api.get<Term>(`/terms/${term._id}`);
      const fullTerm = detailRes.success && detailRes.data ? detailRes.data : term;
      setActiveTerm(fullTerm);

      const options: TrackOption[] = (fullTerm.tracks ?? [])
        .filter(track => track.status === 'finalized')
        .map(track => {
          const projectType = types.find(pt => pt._id === track.projectTypeId) ?? {
            _id: track.projectTypeId,
            code: 'UNKNOWN',
            label: 'Unknown',
            active: true,
          };
          return {
            track,
            term: fullTerm,
            projectType,
            label: `${projectType.label} — ${fullTerm.academicYear} ${fullTerm.name}`,
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label));

      setTrackOptions(options);
    } finally {
      setLoading(false);
    }
  }, []);

  return { activeTerm, projectTypes, trackOptions, loading, fetchActiveTermTracks };
};
