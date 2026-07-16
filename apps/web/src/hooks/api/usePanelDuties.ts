import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery, useApiMutation } from './useApiQuery';

/**
 * Faculty panel-duties data layer (P9A.6) — replaces the raw useEffect+api.*
 * calls previously inline in PanelDutiesPage.tsx. The marks sheet's 10s
 * co-panelist poll (P6, D8) is now `refetchInterval` on the query itself
 * instead of a hand-rolled setInterval/pollRef.
 */

export interface DutyPanel {
  _id: string;
  panelNumber: number;
  department?: string;
  status: 'draft' | 'published';
  members: Array<{ facultyId: { _id: string; name?: string; department?: string; designation?: string }; seat: number }>;
}

export interface DutyAssignment {
  _id: string;
  projectId?: { _id: string; title?: string; projectId?: string };
  groupId?: { _id: string; groupCode?: string; groupName?: string } | null;
  studentIds: Array<{ _id: string; name?: string; studentId?: string }>;
  date: string;
  slot: 'forenoon' | 'afternoon';
  order: number;
}

export interface Duty {
  panel: DutyPanel;
  schedule: string[];
  assignments: DutyAssignment[];
  assignmentCount: number;
  published: boolean;
}

export interface ExternalComponent {
  key: string;
  name: string;
  conductedMarks: number;
  convertedWeight: number;
}

export interface MarkDoc {
  studentId: string;
  panelistId: { _id: string; name?: string } | string;
  componentKey: string;
  conduct: number;
  comments?: string;
}

export interface MarksData {
  assignment: DutyAssignment;
  panel: DutyPanel;
  externalComponents: ExternalComponent[];
  marks: MarkDoc[];
  averages: Array<{ studentId: string; componentKey: string; average: number; marksEntered: number }>;
}

export function usePanelDuties(enabled: boolean) {
  return useApiQuery<Duty[]>(
    queryKeys.panels.duties(),
    () => api.get('/panels/my-duties'),
    { enabled, staleTime: staleTimes.standard }
  );
}

export function useAssignmentMarks(assignmentId: string, enabled: boolean) {
  return useApiQuery<MarksData>(
    queryKeys.panels.assignmentMarks(assignmentId),
    () => api.get(`/panels/assignments/${assignmentId}/marks`),
    { enabled, staleTime: staleTimes.live, refetchInterval: enabled ? 10000 : false }
  );
}

export function useSaveMark(assignmentId: string) {
  return useApiMutation<unknown, { studentId: string; componentKey: string; conduct: number; comments?: string }>(
    (vars) => api.put('/panels/marks', { assignmentId, ...vars }),
    { successMessage: 'Mark saved', invalidates: [queryKeys.panels.assignmentMarks(assignmentId)] }
  );
}
