import { api } from '../utils/api';
import { useApiQuery } from './api/useApiQuery';
import { queryKeys } from '../lib/queryKeys';

export interface InstituteFleetStat {
  instituteId: string;
  name: string;
  shortName?: string;
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';
  userCount: number;
  activeTermCount: number;
  recentSignups: number;
  activeTrackCount: number;
  projectCount: number;
  plan?: 'standard' | 'institution';
  seatLimit?: number;
  accessState?: string;
}

/** G6: per-institute breakdown for the admin fleet view. */
export function useInstituteFleetStats() {
  const query = useApiQuery<{ stats: InstituteFleetStat[] }>(
    queryKeys.admin.instituteFleetStats(),
    () => api.get('/institutes/admin/fleet-stats')
  );

  return { stats: query.data?.stats ?? [], loading: query.isLoading, error: query.isError };
}
