import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery } from './useApiQuery';

export type TrackHealthScope = 'total' | 'me';

export interface TrackHealthWindow {
  windowType: 'proposal' | 'application' | 'submission' | 'assessment';
  componentKey?: string;
  componentName?: string;
  startDate: string;
  endDate: string;
  state: 'open' | 'upcoming' | 'closed';
}

/** The single phase block shown on the card, for the track's current window. */
export type TrackHealthPhase =
  | {
      kind: 'proposal';
      state: 'open' | 'upcoming' | 'closed';
      count: number;
      names: string[];
      namesTruncated: boolean;
      actionNeeded: boolean;
    }
  | {
      kind: 'application';
      state: 'open' | 'upcoming' | 'closed';
      pending: number;
      approved: number;
      rejected: number;
    }
  | {
      kind: 'submission';
      state: 'open' | 'upcoming' | 'closed';
      componentKey: string;
      componentName: string;
      submittedUnits: number;
      totalUnits: number;
    }
  | {
      kind: 'assessment';
      state: 'open' | 'upcoming' | 'closed';
      componentKey: string;
      componentName: string;
      evaluatedStudents: number;
      totalStudents: number;
      marksReleased: boolean;
    };

export interface TrackHealthEntry {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  dom: {
    components: Array<{ key: string; name: string; kind: 'internal' | 'external'; conductedMarks: number; convertedWeight: number; order: number }>;
    gradingMode: 'internal-only' | 'internal-external';
    internalSplit?: number;
    externalSplit?: number;
  };
  windows: TrackHealthWindow[];
  phase: TrackHealthPhase | null;
  meetings: {
    avgPerUnit: number;
    totalUnits: number;
    staleCount: number;
    staleUnitNames: string[];
    staleUnitNamesTruncated: boolean;
  };
}

export interface TrackHealthData {
  scope: TrackHealthScope;
  tracks: TrackHealthEntry[];
}

/**
 * /control/track-health — the shared Home card for admin, institute admin,
 * coordinator, faculty, and view-only. `scope` is honoured server-side:
 * plain faculty are always narrowed to 'me'; view-only always get 'total'.
 */
export function useTrackHealth(enabled: boolean, scope: TrackHealthScope = 'total', instituteId?: string) {
  return useApiQuery<TrackHealthData>(
    queryKeys.control.trackHealth(scope, instituteId),
    () => api.get('/control/track-health', {
      scope,
      ...(instituteId ? { instituteId } : {}),
    }),
    { enabled, staleTime: staleTimes.standard }
  );
}
