import {
  useQuery,
  useMutation,
  useQueryClient,
  UseQueryOptions,
  UseMutationOptions,
  QueryKey,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiResponse } from '../../types';
import { optimisticMutation, OptimisticContext } from '../../lib/optimistic';

/**
 * Typed wrappers around utils/api.ts for TanStack Query (P9A.1).
 *
 * - `useApiQuery` unwraps the `{ success, data, error }` envelope and throws
 *   on failure so `isError`/`error` behave. Endpoints that don't use the
 *   envelope (a few legacy ones — see useStudentTrackData) should call
 *   `useQuery` directly with a hand-written queryFn instead.
 * - `useApiMutation` adds the app's toast convention (error toast by default,
 *   optional success toast), key invalidation, and optional optimistic
 *   cache updates via lib/optimistic.
 * - Auth failures need no special handling here: utils/api.ts attaches the
 *   session token per request, and the 401→refresh path is the session
 *   layer's job (consolidated in 9A.2).
 */

/** Unwrap an ApiResponse, throwing the server's error message on failure. */
export function unwrap<T>(res: ApiResponse<T>): T {
  if (!res.success) {
    throw new Error(res.error?.message || 'Request failed');
  }
  return res.data as T;
}

export function useApiQuery<T>(
  queryKey: QueryKey,
  fetcher: () => Promise<ApiResponse<T>>,
  options?: Omit<UseQueryOptions<T, Error>, 'queryKey' | 'queryFn'>
) {
  return useQuery<T, Error>({
    queryKey,
    queryFn: async () => unwrap(await fetcher()),
    ...options,
  });
}

export interface ApiMutationOptions<TData, TVars, TCache = unknown>
  extends Omit<UseMutationOptions<TData, Error, TVars, OptimisticContext>, 'mutationFn'> {
  /** Query-key prefixes invalidated after a successful mutation. */
  invalidates?: QueryKey[];
  /** Optimistic cache rewrite (snapshot/rollback handled by lib/optimistic). */
  optimistic?: {
    queryKey: QueryKey;
    update: (current: TCache | undefined, vars: TVars) => TCache | undefined;
  };
  /** Toast shown on success; nothing shown when omitted. */
  successMessage?: string | ((data: TData, vars: TVars) => string);
  /** Show an error toast on failure (default true). */
  errorToast?: boolean;
}

export function useApiMutation<TData, TVars = void, TCache = unknown>(
  mutationFn: (vars: TVars) => Promise<ApiResponse<TData>>,
  {
    invalidates,
    optimistic,
    successMessage,
    errorToast = true,
    ...options
  }: ApiMutationOptions<TData, TVars, TCache> = {}
) {
  const queryClient = useQueryClient();

  const optimisticHandlers = optimistic
    ? optimisticMutation<TVars, TCache>({ queryClient, ...optimistic })
    : undefined;

  return useMutation<TData, Error, TVars, OptimisticContext>({
    mutationFn: async (vars) => unwrap(await mutationFn(vars)),
    onMutate: async (vars, mutationMeta) => {
      const context = await optimisticHandlers?.onMutate(vars);
      await options.onMutate?.(vars, mutationMeta);
      return context;
    },
    onError: (err, vars, context, mutationMeta) => {
      optimisticHandlers?.onError(err, vars, context);
      if (errorToast) toast.error(err.message || 'Something went wrong');
      options.onError?.(err, vars, context, mutationMeta);
    },
    onSuccess: (data, vars, context, mutationMeta) => {
      if (successMessage) {
        toast.success(
          typeof successMessage === 'function' ? successMessage(data, vars) : successMessage
        );
      }
      options.onSuccess?.(data, vars, context, mutationMeta);
    },
    onSettled: async (data, err, vars, context, mutationMeta) => {
      await optimisticHandlers?.onSettled();
      if (invalidates?.length) {
        await Promise.all(
          invalidates.map((queryKey) => queryClient.invalidateQueries({ queryKey }))
        );
      }
      await options.onSettled?.(data, err, vars, context, mutationMeta);
    },
  });
}
