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
 * useWindowStatus()/windowChecker.ts (still used by the out-of-scope faculty
 * ProjectsPage), this hook keys entirely off trackId + DOM componentKey — no
 * projectType/assessmentType enums.
 */
export function useTrackWindows(trackId: string | undefined) {
  const [windows, setWindows] = useState<TrackWindow[]>([]);
  // Starts `true` whenever a trackId is already known, not unconditionally
  // `false` — otherwise the very first render (before the effect below has
  // had a chance to run and flip it) reports "not loading" with an empty
  // `windows` array, which callers gating a loading skeleton on this flag
  // read as "loaded, and there's nothing" for one tick before it flips back
  // to `true` — a visible flash of the wrong (locked/empty) state.
  const [loading, setLoading] = useState(!!trackId);

  const refresh = useCallback(async () => {
    if (!trackId) {
      setWindows([]);
      setLoading(false);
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

  /**
   * True from the window's startDate onward, including after it closes —
   * "has this phase of the term begun" rather than "is it happening right
   * now". Used to gate features (e.g. meeting scheduling) that must stay
   * available for the rest of the term once a phase has started.
   */
  const hasOpened = (windowType: WindowType, componentKey?: string): boolean => {
    const w = findWindow(windowType, componentKey);
    return !!w && new Date(w.startDate) <= new Date();
  };

  return { windows, loading, findWindow, isOpen, hasOpened, refresh };
}
