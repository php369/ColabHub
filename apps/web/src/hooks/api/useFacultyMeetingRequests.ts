import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery, useApiMutation } from './useApiQuery';

/**
 * Faculty side of the application-phase meeting-request negotiation (P3+P4
 * extension): accept a proposed slot as-is, counter-propose a different
 * time/mode (with or without requiring the student's sign-off), or decline.
 * Was inline in the now-retired faculty applications "Meeting requests" tab
 * (MeetingInbox.tsx) — promoted to real hooks so the standalone faculty
 * Meetings page can absorb the same functionality.
 */

export interface FacultyMeetingRequest {
  _id: string;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'counter-proposed';
  purpose?: string;
  mode?: 'online' | 'in-person';
  meetUrl?: string;
  location?: string;
  proposedSlots: Array<{ start: string; durationMinutes?: number; note?: string }>;
  confirmedSlotIndex?: number;
  facultyNote?: string;
  counterSlot?: { start: string; durationMinutes?: number };
  counterMode?: 'online' | 'in-person';
  counterMeetUrl?: string;
  counterLocation?: string;
  counterNote?: string;
  requesterId?: { _id: string; name: string; email: string; studentId?: string };
  groupId?: { _id: string; groupName?: string; groupCode: string };
  projectId?: { _id: string; title: string };
  createdAt: string;
}

const INVALIDATES = [queryKeys.applicationPhase.all, queryKeys.meetings.all];

export function useFacultyMeetingRequests(status?: string, enabled = true) {
  return useApiQuery<FacultyMeetingRequest[]>(
    queryKeys.applicationPhase.facultyMeetingRequests(status),
    () => api.get('/application-phase/meeting-requests/faculty', status ? { status } : undefined),
    { enabled, staleTime: staleTimes.standard }
  );
}

export interface RespondMeetingRequestInput {
  id: string;
  slotIndex?: number;
  note?: string;
  mode?: 'online' | 'in-person';
  meetUrl?: string;
  location?: string;
  counterSlot?: { start: string; durationMinutes?: number };
  requiresApproval?: boolean;
}

/** Accept a slot as-is, or counter-propose (with/without requiring student approval). */
export function useRespondMeetingRequest() {
  return useApiMutation<unknown, RespondMeetingRequestInput>(
    ({ id, ...body }) => api.post(`/application-phase/meeting-requests/${id}/confirm`, body),
    {
      invalidates: INVALIDATES,
      successMessage: (_d, vars) => (vars.counterSlot && vars.requiresApproval ? 'New time proposed' : 'Meeting confirmed'),
    }
  );
}

export function useDeclineMeetingRequest() {
  return useApiMutation<unknown, { id: string; note?: string }>(
    ({ id, note }) => api.post(`/application-phase/meeting-requests/${id}/decline`, { note }),
    { invalidates: INVALIDATES, successMessage: 'Request declined' }
  );
}
