import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery } from './useApiQuery';

export interface FacultyDashboardTrack {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  supervisedGroupCount: number;
  supervisedSoloCount: number;
  projectCount: number;
  dom: {
    components: Array<{ key: string; name: string; kind: 'internal' | 'external'; conductedMarks: number; convertedWeight: number; order: number; rubricUrl?: string; rubricText?: string }>;
    gradingMode: 'internal-only' | 'internal-external';
    internalSplit?: number;
    externalSplit?: number;
  };
}

export interface FacultyDashboardGradingComponent {
  trackId: string;
  trackLabel?: string;
  componentKey: string;
  componentName: string;
  graded: number;
  total: number;
}

export interface FacultyDashboardProposalWindow {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  startDate: string;
  endDate: string;
  state: 'open' | 'upcoming' | 'closed';
}

export interface FacultyDashboardWindow {
  trackId: string;
  trackCode?: string;
  trackLabel?: string;
  componentKey?: string;
  componentName?: string;
  startDate: string;
  endDate: string;
  state: 'open' | 'upcoming' | 'closed';
}

export interface FacultyDashboardMeeting {
  _id: string;
  meetingDate: string;
  mode: string;
  groupName?: string;
  studentName?: string;
  projectTitle?: string;
}

/** One accepted application (group or solo student) under this faculty. */
export interface FacultyStaleUnit {
  unitId: string;
  trackId: string;
  label: string;
  lastMeetingDate: string | null;
}

export interface FacultyDashboardData {
  tracks: FacultyDashboardTrack[];
  proposalWindows: FacultyDashboardProposalWindow[];
  applicationWindows: FacultyDashboardWindow[];
  submissionWindows: FacultyDashboardWindow[];
  assessmentWindows: FacultyDashboardWindow[];
  pendingApplications: { total: number; byTrack: Array<{ trackId: string; count: number }> };
  pendingMomApprovals: { total: number; recent: FacultyDashboardMeeting[] };
  gradingProgress: FacultyDashboardGradingComponent[];
  panelDuties: { assignmentCount: number; nextDate: string | null; publishedPanelCount: number };
  meetings: { upcoming: FacultyDashboardMeeting[]; upcomingCount: number };
  pendingRescheduleCount: number;
  pendingMeetingRequestCount: number;
  staleSupervision: { count: number; total: number; units: FacultyStaleUnit[] };
}

/** /users/faculty-dashboard (P9A.5) — the faculty home action-queue aggregate. */
export function useFacultyDashboard(enabled: boolean) {
  return useApiQuery<FacultyDashboardData>(
    queryKeys.dashboard.faculty(),
    () => api.get('/users/faculty-dashboard'),
    { enabled, staleTime: staleTimes.standard }
  );
}
