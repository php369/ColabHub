import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { termPlanApi, TrackInput } from '../api';
import { TermWithTracksDTO, TermTrackDTO } from '../types';

export function useTermDetail(termId: string | undefined) {
  const [term, setTerm] = useState<TermWithTracksDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!termId) return;
    setLoading(true);
    try {
      const res = await termPlanApi.getTerm(termId);
      setTerm(res.data ?? null);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load term');
    } finally {
      setLoading(false);
    }
  }, [termId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const addTrack = useCallback(async (projectTypeId: string) => {
    if (!termId) throw new Error('No term selected');
    const res = await termPlanApi.addTrack(termId, { projectTypeId });
    await refresh();
    return res.data as TermTrackDTO;
  }, [termId, refresh]);

  const updateTrack = useCallback(async (trackId: string, data: TrackInput) => {
    const res = await termPlanApi.updateTrack(trackId, data);
    await refresh();
    return res.data as TermTrackDTO;
  }, [refresh]);

  const finalizeTrack = useCallback(async (trackId: string) => {
    const res = await termPlanApi.finalizeTrack(trackId);
    await refresh();
    return res.data as TermTrackDTO;
  }, [refresh]);

  const archiveTrack = useCallback(async (trackId: string) => {
    const res = await termPlanApi.archiveTrack(trackId);
    await refresh();
    return res.data as TermTrackDTO;
  }, [refresh]);

  const uploadTemplate = useCallback(async (trackId: string, kind: 'mom' | 'report', file: File) => {
    const res = await termPlanApi.uploadTemplate(trackId, kind, file);
    await refresh();
    return res.data as TermTrackDTO;
  }, [refresh]);

  return { term, loading, refresh, addTrack, updateTrack, finalizeTrack, archiveTrack, uploadTemplate };
}
