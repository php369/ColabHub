import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery, useApiMutation } from './useApiQuery';

/**
 * Meetings + MoM lifecycle data layer (P9A.6) — replaces the raw `useEffect`+
 * `api.*` calls previously inline in `student/MeetingsPage.tsx` and
 * `faculty/MeetingsPage.tsx`. Endpoints/payloads are unchanged from the P4/P5R
 * implementation (calendar sync, MoM pdf-stamping, reschedule state machine) —
 * this is a data-layer migration only, not a behavior change.
 *
 * No optimistic updates here deliberately: these mutations have real
 * server-side side effects (Google Calendar events, notification dispatch,
 * MoM state-machine transitions) that must be reflected from the server's
 * actual response, not guessed client-side. Every mutation below invalidates
 * `meetings.all` (covers both role's lists + reschedule requests) plus the
 * two home-dashboard aggregates, since P9A.5's faculty dashboard surfaces
 * meeting/MoM/reschedule counts from its own aggregate query.
 */

export interface MeetingAttendee {
  studentId: { _id: string; name: string } | string;
  present: boolean;
}

export interface MeetingRecord {
  _id: string;
  type?: 'supervisor' | 'internal';
  status: 'scheduled' | 'ended' | 'mom-submitted' | 'approved' | 'rejected' | 'cancelled';
  meetingDate: string;
  startedAt?: string;
  durationMinutes?: number;
  scheduledEndAt?: string;
  endedAt?: string;
  mode: 'online' | 'in-person';
  meetUrl?: string;
  location?: string;
  purpose?: string;
  createdBy?: string;
  rejectionReason?: string;
  /** D28/Phase 10: MoM bytes are fetched via GET /meetings/:id/mom/file, never a raw URL field (see MeetingLog's toJSON transform). */
  hasMomPdf?: boolean;
  hasMomSignedPdf?: boolean;
  minutesOfMeeting?: string;
  attendees?: MeetingAttendee[];
  projectId?: { _id: string; title: string };
  groupId?: { _id: string; groupCode: string };
  studentId?: { _id: string; name: string };
  facultyId?: { _id: string; name?: string; cabinLocation?: string };
}

export interface RescheduleRequestRecord {
  _id: string;
  meetingId: string;
  status: 'pending' | 'approved' | 'declined';
  reason: string;
  proposedSlot: { start: string };
  requestedBy?: { _id: string; name: string };
}

export interface FacultyProjectSummary {
  _id: string;
  projectId: string;
  title: string;
  status: string;
  trackId: string;
}

/** Every meetings mutation invalidates both role's lists + the two home
 *  dashboard aggregates (P9A.4/9A.5 surface meeting/MoM/reschedule counts). */
const MEETING_INVALIDATES = [queryKeys.meetings.all, queryKeys.dashboard.faculty(), queryKeys.dashboard.data()];

// --- Reads ------------------------------------------------------------------

export function useStudentMeetings(enabled: boolean) {
  return useApiQuery<MeetingRecord[]>(
    queryKeys.meetings.student(),
    () => api.get('/meetings/student'),
    { enabled, staleTime: staleTimes.standard }
  );
}

export function useFacultyMeetings(enabled: boolean) {
  return useApiQuery<MeetingRecord[]>(
    queryKeys.meetings.faculty(),
    () => api.get('/meetings/faculty'),
    { enabled, staleTime: staleTimes.standard }
  );
}

export function useFacultyRescheduleRequests(status: string | undefined, enabled: boolean) {
  return useApiQuery<RescheduleRequestRecord[]>(
    queryKeys.meetings.rescheduleRequests(status),
    () => api.get('/meetings/reschedule-requests/faculty', status ? { status } : undefined),
    { enabled, staleTime: staleTimes.standard }
  );
}

export function useFacultyProjects(filters: Record<string, string> | undefined, enabled: boolean) {
  return useApiQuery<FacultyProjectSummary[]>(
    queryKeys.projects.faculty(filters),
    () => api.get('/projects/faculty', filters),
    { enabled, staleTime: staleTimes.standard }
  );
}

/** Just enough of /applications/faculty to gate the meetings page's
 *  "no students assigned" empty state — the full triage shape lives in
 *  faculty/applications/FacultyApplicationsPage.tsx. */
export function useFacultyApplicationsSummary(enabled: boolean) {
  return useApiQuery<Array<{ status: string }>>(
    queryKeys.applications.faculty(),
    () => api.get('/applications/faculty'),
    { enabled, staleTime: staleTimes.standard }
  );
}

// --- Mutations (student) -----------------------------------------------------

export function useScheduleMeeting() {
  return useApiMutation<unknown, {
    projectId?: string; meetingDate: string; meetingLink?: string; mode: 'online' | 'in-person'; location?: string; durationMinutes?: number;
  }>(
    (vars) => api.post('/meetings', vars),
    { successMessage: 'Meeting scheduled successfully', invalidates: MEETING_INVALIDATES }
  );
}

export function useScheduleInternalMeeting() {
  return useApiMutation<unknown, {
    meetingDate: string; meetingLink?: string; mode: 'online' | 'in-person'; location?: string; durationMinutes?: number;
  }>(
    (vars) => api.post('/meetings/internal', vars),
    { successMessage: 'Internal meeting scheduled', invalidates: MEETING_INVALIDATES }
  );
}

export function useSubmitMom() {
  return useApiMutation<unknown, { meetingId: string; formData: FormData }>(
    ({ meetingId, formData }) => api.post(`/meetings/${meetingId}/mom/submit`, formData),
    { successMessage: 'MoM submitted for faculty review', invalidates: MEETING_INVALIDATES }
  );
}

export function useRequestReschedule() {
  return useApiMutation<unknown, { meetingId: string; reason: string; proposedSlot: { start: string } }>(
    ({ meetingId, ...body }) => api.post(`/meetings/${meetingId}/reschedule-requests`, body),
    { successMessage: 'Reschedule request sent to faculty', invalidates: MEETING_INVALIDATES }
  );
}

// --- Mutations (shared / faculty) -------------------------------------------

export function useCancelMeeting() {
  return useApiMutation<unknown, { meetingId: string; reason?: string }>(
    ({ meetingId, reason }) => api.post(`/meetings/${meetingId}/cancel`, reason ? { reason } : {}),
    { successMessage: 'Meeting cancelled', invalidates: MEETING_INVALIDATES }
  );
}

export function useEditMeeting() {
  return useApiMutation<unknown, {
    meetingId: string; meetingDate: string; mode: 'online' | 'in-person'; location?: string; meetingLink?: string; durationMinutes?: number;
  }>(
    ({ meetingId, ...body }) => api.put(`/meetings/${meetingId}`, body),
    { successMessage: 'Meeting updated', invalidates: MEETING_INVALIDATES }
  );
}

export function useEndMeeting() {
  return useApiMutation<unknown, { meetingId: string; attendees: Array<{ studentId: string; present: boolean }> }>(
    ({ meetingId, attendees }) => api.post(`/meetings/${meetingId}/end`, { attendees }),
    { successMessage: 'Meeting ended and attendance recorded', invalidates: MEETING_INVALIDATES }
  );
}

/** Ends an internal (student-only) meeting — any attendee, no attendance step (unlike useEndMeeting). */
export function useEndInternalMeeting() {
  return useApiMutation<unknown, { meetingId: string }>(
    ({ meetingId }) => api.post(`/meetings/${meetingId}/end-internal`, {}),
    { successMessage: 'Meeting ended', invalidates: MEETING_INVALIDATES }
  );
}

export function useDecideReschedule() {
  return useApiMutation<unknown, { id: string; action: 'approve' | 'decline' }>(
    ({ id, action }) => api.post(`/meetings/reschedule-requests/${id}/${action}`, {}),
    {
      invalidates: MEETING_INVALIDATES,
      successMessage: (_data, vars) => (vars.action === 'approve' ? 'Reschedule approved' : 'Reschedule declined'),
    }
  );
}

export function useApproveMom() {
  return useApiMutation<unknown, { meetingId: string; approved: boolean; facultyNotes?: string }>(
    ({ meetingId, ...body }) => api.post(`/meetings/${meetingId}/mom/approve`, body),
    {
      invalidates: MEETING_INVALIDATES,
      successMessage: (_data, vars) => (vars.approved ? 'MoM approved and signed' : 'MoM sent back for changes'),
    }
  );
}
