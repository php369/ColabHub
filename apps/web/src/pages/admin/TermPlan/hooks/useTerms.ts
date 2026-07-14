import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { termPlanApi, CreateTermInput } from '../api';
import { TermDTO } from '../types';

export function useTerms() {
  const [terms, setTerms] = useState<TermDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await termPlanApi.listTerms();
      setTerms(res.data ?? []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load terms');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createTerm = useCallback(async (input: CreateTermInput) => {
    const res = await termPlanApi.createTerm(input);
    await refresh();
    return res.data as TermDTO;
  }, [refresh]);

  const activateTerm = useCallback(async (id: string) => {
    await termPlanApi.activateTerm(id);
    await refresh();
  }, [refresh]);

  const archiveTerm = useCallback(async (id: string) => {
    await termPlanApi.archiveTerm(id);
    await refresh();
  }, [refresh]);

  return { terms, loading, refresh, createTerm, activateTerm, archiveTerm };
}
