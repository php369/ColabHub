import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '../../../utils/api';
import { toastAfterClose } from '../../../hooks/ui/toastAfterClose';
import { queryKeys } from '../../../lib/queryKeys';
import type {
  EnrollmentInfo,
  PhaseState,
  MarketplaceData,
  JoinRequestInfo,
  MeetingRequestInfo,
  StudentLookupResult,
  EligibleSourceProjectInfo,
  CarryForwardRequestInfo,
} from './types';

/**
 * P3 application-phase data layer. Everything the split-flow UI reads/writes
 * goes through /api/v1/application-phase (+ /applications for submissions).
 */

// P9A.1: keys live in the app-wide registry (src/lib/queryKeys.ts) so other
// surfaces can invalidate application-phase data precisely; the local aliases
// keep this file's call sites unchanged.
const PHASE_KEYS = {
  enrollments: queryKeys.applicationPhase.enrollments(),
  state: queryKeys.applicationPhase.state,
  marketplace: queryKeys.applicationPhase.marketplace,
  joinIncoming: queryKeys.applicationPhase.joinIncoming(),
  joinOutgoing: queryKeys.applicationPhase.joinOutgoing,
  meetings: queryKeys.applicationPhase.meetingRequests,
  windows: queryKeys.windows.applicationPhase,
  eligibleSourceProjects: queryKeys.applicationPhase.eligibleSourceProjects(),
  myCarryForward: queryKeys.applicationPhase.myCarryForward,
};

export function useMyEnrollments() {
  return useQuery({
    queryKey: PHASE_KEYS.enrollments,
    queryFn: async () => {
      const res = await api.get<EnrollmentInfo[]>('/application-phase/enrollments');
      if (!res.success) throw new Error(res.error?.message || 'Failed to load enrollments');
      return res.data ?? [];
    },
  });
}

export function usePhaseState(trackId: string | undefined) {
  return useQuery({
    queryKey: PHASE_KEYS.state(trackId ?? ''),
    enabled: !!trackId,
    queryFn: async () => {
      const res = await api.get<PhaseState>('/application-phase/state', { trackId });
      if (!res.success) throw new Error(res.error?.message || 'Failed to load application state');
      return res.data!;
    },
  });
}

export function useApplicationWindow(trackId: string | undefined) {
  return useQuery({
    queryKey: PHASE_KEYS.windows(trackId ?? ''),
    enabled: !!trackId,
    queryFn: async () => {
      const res = await api.get<any[]>('/windows', { trackId });
      const windows = res.success ? (res.data ?? []) : [];
      const now = Date.now();
      const appWindow = windows.find((w: any) => w.windowType === 'application');
      const start = appWindow ? +new Date(appWindow.startDate) : NaN;
      const end = appWindow ? +new Date(appWindow.endDate) : NaN;
      return {
        window: appWindow ?? null,
        isOpen: !!appWindow && now >= start && now <= end,
        /** True from startDate onward for the rest of the term (page activation). */
        hasOpened: !!appWindow && start <= now,
      };
    },
  });
}

export function useMarketplace(trackId: string | undefined, filters: Record<string, string>) {
  const cleaned = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  return useQuery({
    queryKey: PHASE_KEYS.marketplace(trackId ?? '', cleaned),
    enabled: !!trackId,
    queryFn: async () => {
      const res = await api.get<MarketplaceData>('/application-phase/marketplace', { trackId, ...cleaned });
      if (!res.success) throw new Error(res.error?.message || 'Failed to load marketplace');
      return res.data!;
    },
  });
}

export function useIncomingJoinRequests() {
  return useQuery({
    queryKey: PHASE_KEYS.joinIncoming,
    queryFn: async () => {
      const res = await api.get<JoinRequestInfo[]>('/application-phase/join-requests/incoming');
      return res.success ? (res.data ?? []) : [];
    },
  });
}

export function useOutgoingJoinRequests(trackId?: string) {
  return useQuery({
    queryKey: PHASE_KEYS.joinOutgoing(trackId),
    queryFn: async () => {
      const res = await api.get<JoinRequestInfo[]>('/application-phase/join-requests/outgoing', trackId ? { trackId } : undefined);
      return res.success ? (res.data ?? []) : [];
    },
  });
}

export function useMyMeetingRequests(trackId?: string) {
  return useQuery({
    queryKey: PHASE_KEYS.meetings(trackId),
    queryFn: async () => {
      const res = await api.get<MeetingRequestInfo[]>('/application-phase/meeting-requests/mine', trackId ? { trackId } : undefined);
      return res.success ? (res.data ?? []) : [];
    },
  });
}

export async function lookupStudents(trackId: string, q: string): Promise<StudentLookupResult[]> {
  const res = await api.get<StudentLookupResult[]>('/application-phase/students/lookup', { trackId, q });
  return res.success ? (res.data ?? []) : [];
}

/** Shared error → toast helper for mutations. */
function toastError(error: any, fallback: string) {
  toast.error(error?.response?.data?.error?.message || error?.message || fallback);
}

/** Invalidate every phase query — group/application state changes ripple widely. */
function usePhaseInvalidator() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['application-phase'] });
}

export function useChoosePath(trackId: string | undefined) {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async (path: 'solo' | 'group') => {
      const res = await api.post('/application-phase/choose-path', { trackId, path });
      if (!res.success) throw new Error(res.error?.message || 'Failed to choose path');
      return res.data;
    },
    onSuccess: (_data, path) => {
      toastAfterClose(path === 'solo' ? 'Locked in — applying solo' : 'Locked in — applying as a group');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to choose path'),
  });
}

export function useRestartPhase(trackId: string | undefined) {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async () => {
      const res = await api.post('/application-phase/restart', { trackId, confirm: 'RESTART' });
      if (!res.success) throw new Error(res.error?.message || 'Failed to restart');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Application restarted — all progress deleted');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to restart application'),
  });
}

export function useCreateJoinRequest() {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async (input: {
      kind: JoinRequestInfo['kind'];
      trackId: string;
      targetUserId?: string;
      targetGroupId?: string;
      targetProjectId?: string;
      message?: string;
    }) => {
      const res = await api.post('/application-phase/join-requests', input);
      if (!res.success) throw new Error(res.error?.message || 'Failed to send request');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Request sent');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to send request'),
  });
}

export function useDecideJoinRequest() {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'accept' | 'decline' | 'cancel' }) => {
      const res = await api.post(`/application-phase/join-requests/${id}/${action}`);
      if (!res.success) throw new Error(res.error?.message || 'Failed to update request');
      return res.data;
    },
    onSuccess: invalidate,
    onError: (e) => toastError(e, 'Failed to update request'),
  });
}

export function useCreateMeetingRequest() {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async (input: {
      trackId: string;
      facultyId: string;
      projectId?: string;
      purpose?: string;
      proposedSlots: Array<{ start: string; durationMinutes?: number; note?: string }>;
      mode?: 'online' | 'in-person';
      meetUrl?: string;
      location?: string;
    }) => {
      const res = await api.post('/application-phase/meeting-requests', input);
      if (!res.success) throw new Error(res.error?.message || 'Failed to request meeting');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Meeting request sent');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to request meeting'),
  });
}

export function useCancelMeetingRequest() {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post(`/application-phase/meeting-requests/${id}/cancel`);
      if (!res.success) throw new Error(res.error?.message || 'Failed to cancel');
      return res.data;
    },
    onSuccess: invalidate,
    onError: (e) => toastError(e, 'Failed to cancel meeting request'),
  });
}

/** Student accepts or declines a faculty counter-proposal (a different time/mode than they asked for). */
export function useRespondCounterProposal() {
  const invalidate = usePhaseInvalidator();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'accept' | 'decline' }) => {
      const res = await api.post(`/application-phase/meeting-requests/${id}/respond-counter`, { action });
      if (!res.success) throw new Error(res.error?.message || 'Failed to respond');
      return res.data;
    },
    onSuccess: (_data, vars) => {
      toastAfterClose(vars.action === 'accept' ? 'Meeting scheduled' : 'Proposed time declined');
      invalidate();
      queryClient.invalidateQueries({ queryKey: queryKeys.meetings.all });
    },
    onError: (e) => toastError(e, 'Failed to respond'),
  });
}

export function useSubmitApplications(trackId: string | undefined) {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async (input: {
      selectedProjects: string[];
      isGroupApplication: boolean;
      cgpa?: number;
      semester: number;
      researchAreas: string[];
      researchAreasOther?: string;
    }) => {
      const res = await api.post('/applications', { trackId, ...input });
      if (!res.success) throw new Error(res.error?.message || 'Failed to submit application');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Application submitted');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to submit application'),
  });
}

export function useRevokeApplication() {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async (applicationId: string) => {
      const res = await api.delete(`/applications/${applicationId}`);
      if (!res.success) throw new Error((res as any).error?.message || 'Failed to revoke');
      return res;
    },
    onSuccess: () => {
      toastAfterClose('Application revoked');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to revoke application'),
  });
}

export function useGroupActions(trackId: string | undefined) {
  const invalidate = usePhaseInvalidator();

  const createGroup = useMutation({
    mutationFn: async (groupName?: string) => {
      const res = await api.post('/groups', { trackId, groupName });
      if (!res.success) throw new Error(res.error?.message || 'Failed to create group');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Group created');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to create group'),
  });

  const joinByCode = useMutation({
    mutationFn: async (groupCode: string) => {
      const res = await api.post('/groups/join', { groupCode: groupCode.toUpperCase(), trackId });
      if (!res.success) throw new Error(res.error?.message || 'Failed to join group');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Joined group');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to join group'),
  });

  const leaveGroup = useMutation({
    mutationFn: async (groupId: string) => {
      const res = await api.post(`/groups/${groupId}/leave`);
      if (!res.success) throw new Error(res.error?.message || 'Failed to leave group');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Left group');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to leave group'),
  });

  const transferLeadership = useMutation({
    mutationFn: async ({ groupId, newLeaderId }: { groupId: string; newLeaderId: string }) => {
      const res = await api.post(`/groups/${groupId}/transfer-leadership`, { newLeaderId });
      if (!res.success) throw new Error(res.error?.message || 'Failed to transfer leadership');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Leadership transferred');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to transfer leadership'),
  });

  return { createGroup, joinByCode, leaveGroup, transferLeadership };
}

// ---------------------------------------------------------------------------
// P7 — carry-forward + project continuity (D6/D7)
// ---------------------------------------------------------------------------

export function useEligibleSourceProjects() {
  return useQuery({
    queryKey: PHASE_KEYS.eligibleSourceProjects,
    queryFn: async () => {
      const res = await api.get<EligibleSourceProjectInfo[]>('/application-phase/carry-forward/eligible-projects');
      return res.success ? (res.data ?? []) : [];
    },
  });
}

export function useMyCarryForward(trackId: string | undefined) {
  return useQuery({
    queryKey: PHASE_KEYS.myCarryForward(trackId ?? ''),
    enabled: !!trackId,
    queryFn: async () => {
      const res = await api.get<CarryForwardRequestInfo | null>('/application-phase/carry-forward/mine', { trackId });
      if (!res.success) throw new Error(res.error?.message || 'Failed to load carry-forward request');
      return res.data ?? null;
    },
  });
}

export function useCreateCarryForward(trackId: string | undefined) {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async (sourceProjectId: string) => {
      const res = await api.post('/application-phase/carry-forward', { trackId, sourceProjectId });
      if (!res.success) throw new Error(res.error?.message || 'Failed to send carry-forward request');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Carry-forward request sent to the faculty');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to send carry-forward request'),
  });
}

export function useCancelCarryForward() {
  const invalidate = usePhaseInvalidator();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post(`/application-phase/carry-forward/${id}/cancel`);
      if (!res.success) throw new Error(res.error?.message || 'Failed to cancel request');
      return res.data;
    },
    onSuccess: () => {
      toastAfterClose('Carry-forward request cancelled');
      invalidate();
    },
    onError: (e) => toastError(e, 'Failed to cancel request'),
  });
}
