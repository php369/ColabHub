import { useQuery } from '@tanstack/react-query';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';

export interface StudentEvaluationComponent {
  componentKey: string;
  name: string;
  kind: 'internal' | 'external';
  conduct: number;
  convert: number;
  conductedMarks?: number;
  convertedWeight?: number;
  comments?: string;
  absent?: boolean;
  absentReason?: string;
}

export interface StudentEvaluationRecord {
  _id: string;
  trackId: string;
  components: StudentEvaluationComponent[];
  totalInternal?: number;
  total?: number;
  publishedAt: string;
}

/**
 * /student-evaluations/my — only ever returns published, visibility-gated
 * records (StudentEvaluationService.getStudentOwnEvaluation already applies
 * both). Response is `{success, evaluations}`, not the usual `{success,
 * data}` envelope, so this bypasses useApiQuery's unwrap.
 */
export function useMyEvaluations(enabled: boolean) {
  return useQuery<StudentEvaluationRecord[]>({
    queryKey: queryKeys.evaluations.my(),
    queryFn: async () => {
      const res = (await api.get('/student-evaluations/my')) as unknown as { success: boolean; evaluations: StudentEvaluationRecord[] };
      return res.evaluations ?? [];
    },
    enabled,
    staleTime: staleTimes.standard,
  });
}
