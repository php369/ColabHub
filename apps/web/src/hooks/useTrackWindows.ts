import { useState, useEffect, useCallback } from 'react';
import { api } from '../utils/api';

export type WindowType = 'proposal' | 'application' | 'submission' | 'assessment' | 'grade_release';

export interface TrackWindow {
  _id: string;
  windowType: WindowType;
  termId: string;
  trackId: string;
  componentKey?: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

/**
 * DOM-driven window status for a single track (P5). Unlike the legacy
 * useWindowStatus()/windowChecker.ts (still used by out-of-scope pages like
 * faculty ProjectsPage and the P6-quarantined ExternalEvaluators tab), this
 * hook keys entirely off trackId + DOM componentKey — no projectType/
 * assessmentType enums.
 */
export function useTrackWindows(trackId: string | undefined) {
  const [windows, setWindows] = useState<TrackWindow[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!trackId) {
      setWindows([]);
      return;
    }
    setLoading(true);
    try {
      const response = await api.get<TrackWindow[]>('/windows', { trackId });
      setWindows(response.success && Array.isArray(response.data) ? response.data : []);
    } finally {
      setLoading(false);
    }
  }, [trackId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const findWindow = (windowType: WindowType, componentKey?: string): TrackWindow | undefined =>
    windows.find(w => w.windowType === windowType && (!componentKey || w.componentKey === componentKey));

  const isOpen = (windowType: WindowType, componentKey?: string): boolean =>
    !!findWindow(windowType, componentKey)?.isActive;

  return { windows, loading, findWindow, isOpen, refresh };
}
