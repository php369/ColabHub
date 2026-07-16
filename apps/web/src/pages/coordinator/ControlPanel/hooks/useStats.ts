import { useApiQuery } from '../../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
import { api } from '../../../../utils/api';
import { Stats } from '../types';

export const useStats = () => {
  const query = useApiQuery<Stats>(
    queryKeys.control.stats(),
    () => api.get('/control/stats'),
    { staleTime: staleTimes.standard }
  );

  return {
    stats: query.data ?? null,
    statsLoading: query.isLoading,
    statsError: query.isError,
    fetchStats: () => query.refetch(),
  };
};
