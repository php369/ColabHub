import { useApiQuery, useApiMutation } from '../../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
import { termPlanApi } from '../api';
import { ProjectTypeDTO } from '../types';

export function useProjectTypes() {
  // P9A.7: admin-configured, changes rarely mid-session — config staleTime,
  // refetchOnWindowFocus stays off (global default) so an alt-tab mid-wizard
  // can't reset in-progress edits in a consuming step.
  const query = useApiQuery<ProjectTypeDTO[]>(
    queryKeys.terms.projectTypes(),
    () => termPlanApi.listProjectTypes(),
    { staleTime: staleTimes.config }
  );

  // errorToast: false — AddTrackModal already wraps this call in its own
  // try/catch with success/error toasts; the wrapper's default would double up.
  const createProjectTypeMutation = useApiMutation<
    ProjectTypeDTO,
    { code: string; label: string; active?: boolean; order?: number }
  >(
    (data) => termPlanApi.createProjectType(data),
    { invalidates: [queryKeys.terms.projectTypes()], errorToast: false }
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
