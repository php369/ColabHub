import { useCallback } from 'react';
import { useQueryClient, QueryKey } from '@tanstack/react-query';
import { ApiResponse } from '../../types';
import { unwrap } from './useApiQuery';

/**
 * Hover/route-intent prefetching (P9A.1). Returns:
 * - `prefetch(def)` — imperative warm-up of a query (used from nav handlers,
 *   route guards, list-row mount effects).
 * - `hoverPrefetch(def)` — spreadable `{ onMouseEnter, onFocus }` props for
 *   links/cards, so the destination's data is (usually) cached before the
 *   click lands. Respects staleTime: an already-fresh query is a no-op.
 *
 * Used from sidebar/nav links and list rows from 9A.4 onward.
 */

export interface PrefetchDef<T> {
  queryKey: QueryKey;
  fetcher: () => Promise<ApiResponse<T>>;
  staleTime?: number;
}

export function usePrefetch() {
  const queryClient = useQueryClient();

  const prefetch = useCallback(
    <T,>({ queryKey, fetcher, staleTime }: PrefetchDef<T>) => {
      // Fire-and-forget: prefetch errors surface when the real query mounts.
      void queryClient.prefetchQuery({
        queryKey,
        queryFn: async () => unwrap(await fetcher()),
        staleTime,
      });
    },
    [queryClient]
  );

  const hoverPrefetch = useCallback(
    <T,>(def: PrefetchDef<T>) => ({
      onMouseEnter: () => prefetch(def),
      onFocus: () => prefetch(def),
    }),
    [prefetch]
  );

  return { prefetch, hoverPrefetch };
}
