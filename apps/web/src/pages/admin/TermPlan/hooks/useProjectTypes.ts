import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { termPlanApi } from '../api';
import { ProjectTypeDTO } from '../types';

export function useProjectTypes() {
  const [projectTypes, setProjectTypes] = useState<ProjectTypeDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await termPlanApi.listProjectTypes();
      setProjectTypes(res.data ?? []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load project types');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createProjectType = useCallback(async (data: { code: string; label: string; active?: boolean; order?: number }) => {
    const res = await termPlanApi.createProjectType(data);
    await refresh();
    return res.data as ProjectTypeDTO;
  }, [refresh]);

  return { projectTypes, loading, refresh, createProjectType };
}
