import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery } from './useApiQuery';

export interface TrackHealthWindow {
  windowType: 'proposal' | 'application' | 'submission' | 'assessment';
  componentKey?: string;
  componentName?: string;
  startDate: string;
  endDate: string;
  state: 'open' | 'upcoming' | 'closed';
}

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
  proposal: { facultyCount: number; facultyNames: string[]; facultyNamesTruncated: boolean };
  application: { pending: number; approved: number; rejected: number };
  submission: Array<{ componentKey: string; componentName: string; submittedUnits: number; totalUnits: number }>;
  evaluation: {
    components: Array<{ componentKey: string; componentName: string; evaluatedStudents: number; totalStudents: number }>;
    published: { count: number; total: number };
  };
  meetings: {
    avgPerUnit: number;
    totalUnits: number;
    staleCount: number;
    staleUnitNames: string[];
    staleUnitNamesTruncated: boolean;
  };
}

export interface InstituteTrackHealthData {
  tracks: TrackHealthEntry[];
}

/** /control/track-health — institute-admin/coordinator Home's shared rollup. */
export function useInstituteTrackHealth(enabled: boolean) {
  return useApiQuery<InstituteTrackHealthData>(
    queryKeys.control.trackHealth(),
    () => api.get('/control/track-health'),
    { enabled, staleTime: staleTimes.standard }
  );
}
