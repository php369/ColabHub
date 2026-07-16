import { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Optimistic-mutation helper (P9A.1): snapshot → optimistic cache write →
 * rollback on error → invalidate on settle.
 *
 * Returns the `onMutate` / `onError` / `onSettled` trio to spread into a
 * `useMutation` options object (or `useApiMutation`'s `optimistic` option).
 * `queryKey` is treated as a PREFIX: every cached query under it is
 * snapshotted and updated, so a list cached at several paginations/params
 * (e.g. the notification bell's 15-row list and the page's 20-row pages)
 * stays consistent under one optimistic write.
 *
 * Deliberately framework-light — it operates on a plain QueryClient, so the
 * rollback path is unit-testable in node without rendering (see optimistic.test.ts).
 */

export interface OptimisticContext {
  snapshots: Array<[QueryKey, unknown]>;
}

export interface OptimisticOptions<TVars, TCache> {
  queryClient: QueryClient;
  /** Prefix of the cache entries this mutation optimistically rewrites. */
  queryKey: QueryKey;
  /** Pure cache updater. Return the new cache value (or `undefined` to leave one entry untouched). */
  update: (current: TCache | undefined, vars: TVars) => TCache | undefined;
  /** Invalidate the prefix after the mutation settles (default true) so the server truth wins. */
  invalidateOnSettle?: boolean;
}

export function optimisticMutation<TVars, TCache = unknown>({
  queryClient,
  queryKey,
  update,
  invalidateOnSettle = true,
}: OptimisticOptions<TVars, TCache>) {
  return {
    onMutate: async (vars: TVars): Promise<OptimisticContext> => {
      // Stop in-flight refetches from clobbering the optimistic write.
      await queryClient.cancelQueries({ queryKey });
      const snapshots = queryClient.getQueriesData<TCache>({ queryKey }) as Array<[QueryKey, unknown]>;
      queryClient.setQueriesData<TCache>({ queryKey }, (current) => update(current, vars));
      return { snapshots };
    },
    onError: (_err: unknown, _vars: TVars, context: OptimisticContext | undefined) => {
      context?.snapshots.forEach(([key, value]) => {
        queryClient.setQueryData(key, value);
      });
    },
    onSettled: () => {
      if (invalidateOnSettle) {
        return queryClient.invalidateQueries({ queryKey });
      }
    },
  };
}
