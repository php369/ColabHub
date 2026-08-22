import { useQueries } from '@tanstack/react-query';
import { api } from '../utils/api';
import { queryKeys, staleTimes } from '../lib/queryKeys';
import { useActiveTracks } from './useActiveTracks';
import type { WindowType } from './useTrackWindows';

interface WindowDoc {
  windowType: WindowType;
  componentKey?: string;
  startDate: string;
  endDate: string;
}

/**
 * Cross-track "has this phase begun" check for faculty pages that aren't
 * bound to a single enrollment. True from the earliest matching window's
 * startDate onward (including after it closes) — page activation, not
 * "is the window open right now".
 */
export function useTracksWindowPhase(windowType: WindowType) {
  const { tracks, loading: tracksLoading } = useActiveTracks();
  const trackIds = (tracks ?? []).map(t => t.trackId);

  const queries = useQueries({
    queries: trackIds.map(trackId => ({
      queryKey: queryKeys.windows.listByTrack(trackId),
      queryFn: async () => {
        const res = await api.get<WindowDoc[]>('/windows', { trackId });
        if (!res.success || !Array.isArray(res.data)) return [];
        return res.data;
      },
      staleTime: staleTimes.standard,
      enabled: trackIds.length > 0,
    })),
  });

  const loading = tracksLoading || (trackIds.length > 0 && queries.some(q => q.isLoading || q.isPending));
  const now = Date.now();

  let hasOpened = false;
  let isOpen = false;

  for (const q of queries) {
    const windows = Array.isArray(q.data) ? q.data : [];
    for (const w of windows) {
      if (w.windowType !== windowType) continue;
      const start = +new Date(w.startDate);
      const end = +new Date(w.endDate);
      if (start <= now) hasOpened = true;
      if (start <= now && now <= end) isOpen = true;
    }
  }

  return { loading, hasOpened, isOpen, trackIds };
}
