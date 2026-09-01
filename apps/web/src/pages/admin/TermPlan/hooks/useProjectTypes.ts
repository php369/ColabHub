import { useApiQuery, useApiMutation } from '../../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
import { termPlanApi } from '../api';
import { ProjectTypeDTO } from '../types';

/**
 * `instituteId` is the admin's Term Plan institute-picker selection (G4). It is
 * left undefined for a real institute-admin — the server pins `/terms/project-types`
 * to their own session institute regardless — but an admin must pass it so the
 * list, the create call, and the cache key all target the same tenant.
 */
export function useProjectTypes(instituteId?: string | null) {
  // P9A.7: admin-configured, changes rarely mid-session — config staleTime,
  // refetchOnWindowFocus stays off (global default) so an alt-tab mid-wizard
  // can't reset in-progress edits in a consuming step.
  const query = useApiQuery<ProjectTypeDTO[]>(
    queryKeys.terms.projectTypes(instituteId),
    () => termPlanApi.listProjectTypes(instituteId),
    { staleTime: staleTimes.config }
  );

  // errorToast: false — AddTrackModal already wraps this call in its own
  // try/catch with success/error toasts; the wrapper's default would double up.
  const createProjectTypeMutation = useApiMutation<
    ProjectTypeDTO,
    { code: string; label: string; active?: boolean; order?: number }
  >(
    (data) => termPlanApi.createProjectType(data, instituteId),
    { invalidates: [queryKeys.terms.projectTypes(instituteId)], errorToast: false }
  );

  const createProjectType = async (data: { code: string; label: string; active?: boolean; order?: number }) =>
    createProjectTypeMutation.mutateAsync(data);

  return {
    projectTypes: query.data ?? [],
    loading: query.isLoading,
    refresh: query.refetch,
    createProjectType,
  };
}
