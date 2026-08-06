import { useApiQuery, useApiMutation } from '../../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
import { termPlanApi, CreateTermInput } from '../api';
import { TermDTO } from '../types';

/** G4: `instituteId` scopes the list and gets stamped onto every created term. */
export function useTerms(instituteId?: string | null) {
  // P9A.7: admin-configured, changes rarely mid-session — config staleTime,
  // refetchOnWindowFocus stays off (global default).
  const query = useApiQuery<TermDTO[]>(
    queryKeys.terms.list(undefined, instituteId),
    () => termPlanApi.listTerms(undefined, instituteId ?? undefined),
    { staleTime: staleTimes.config, enabled: instituteId !== null }
  );

  // errorToast: false on all three — every call site already wraps these in
  // its own try/catch with success/error toasts (CreateTermModal,
  // TermListPage); the wrapper's default toast would double up.
  const createTermMutation = useApiMutation<TermDTO, CreateTermInput>(
    (input) => termPlanApi.createTerm(input),
    { invalidates: [queryKeys.terms.all], errorToast: false }
  );
  const activateTermMutation = useApiMutation<TermDTO, string>(
    (id) => termPlanApi.activateTerm(id),
    { invalidates: [queryKeys.terms.all], errorToast: false }
  );
  const archiveTermMutation = useApiMutation<TermDTO, string>(
    (id) => termPlanApi.archiveTerm(id),
    { invalidates: [queryKeys.terms.all], errorToast: false }
  );

  const createTerm = async (input: CreateTermInput) =>
    createTermMutation.mutateAsync({ ...input, instituteId: instituteId ?? undefined });
  const activateTerm = async (id: string) => { await activateTermMutation.mutateAsync(id); };
  const archiveTerm = async (id: string) => { await archiveTermMutation.mutateAsync(id); };

  return {
    terms: query.data ?? [],
    loading: query.isLoading,
    refresh: query.refetch,
    createTerm,
    activateTerm,
    archiveTerm,
  };
}
