import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { api } from '../../../../utils/api';
import { Window, TrackOption } from '../types';

export const useGradeRelease = () => {
  // Keyed by trackId — the track replaces the old fixed IDP/UROP/CAPSTONE keys (P2).
  const [releasedGrades, setReleasedGrades] = useState<Record<string, boolean>>({});

  // GET /student-evaluations/released-count already accepts a trackId (not a projectType) query —
  // it was migrated ahead of this UI, so this is a straight per-track existence check.
  const checkReleasedGrades = useCallback(async (trackOptions: TrackOption[]) => {
    try {
      const entries = await Promise.all(trackOptions.map(async ({ track }) => {
        try {
          const response = await api.get(`/student-evaluations/released-count?trackId=${track._id}`);
          const count = response.success && response.data ? (response.data as any).count : 0;
          return [track._id, count > 0] as const;
        } catch (error) {
          console.log(`Could not check released status for track ${track._id}`, error);
          return [track._id, false] as const;
        }
      }));

      setReleasedGrades(prev => ({ ...prev, ...Object.fromEntries(entries) }));
    } catch (error) {
      console.error('Error checking released grades:', error);
    }
  }, []);

  const releaseGrades = useCallback(async (trackId: string) => {
    try {
      const response = await api.post('/control/grades/release-final', { trackId });

      if (response.success) {
        toast.success((response as any).message || 'Final grades released successfully');
        setReleasedGrades(prev => ({ ...prev, [trackId]: true }));
        return true;
      } else {
        toast.error(response.error?.message || 'Failed to release final grades');
        return false;
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to release final grades');
      return false;
    }
  }, []);

  // Check if a grade release window is currently active for any track
  const isGradeReleaseWindowActive = useCallback((windows: Window[]) => {
    const now = new Date();
    return windows.some(window => {
      const start = new Date(window.startDate);
      const end = new Date(window.endDate);
      return window.windowType === 'grade_release' && now >= start && now <= end;
    });
  }, []);

  return {
    releasedGrades,
    checkReleasedGrades,
    releaseGrades,
    isGradeReleaseWindowActive
  };
};
