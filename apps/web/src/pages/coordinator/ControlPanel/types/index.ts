export type WindowType = 'proposal' | 'application' | 'submission' | 'assessment';

/** A DOM assessment component belonging to a TermTrack — replaces the old CLA-1/2/3/External enum (P2). */
export interface DomComponent {
  key: string;
  name: string;
  kind: 'internal' | 'external';
  conductedMarks: number;
  convertedWeight: number;
  order: number;
  rubricUrl?: string;
  rubricText?: string;
}

export interface ProjectType {
  _id: string;
  code: string;
  label: string;
  active: boolean;
}

export interface TermTrack {
  _id: string;
  termId: string;
  projectTypeId: string | ProjectType;
  validityFrom?: string;
  validityTo?: string;
  dom: {
    components: DomComponent[];
    gradingMode: 'internal-only' | 'internal-external';
    internalSplit?: number;
    externalSplit?: number;
  };
  groupRules: {
    allowSolo: boolean;
    minSize: number;
    maxSize: number;
    maxGroupsPerFaculty: number;
    maxApplicationsPerStudent: number;
  };
  visibility: {
    internalMarksVisibleToStudents: boolean;
  };
  fieldLimits: Array<{ field: string; minChars?: number; maxChars?: number }>;
  panelConfig: {
    mode: 'same-as-project' | 'custom';
    eligibleDepartments: string[];
  };
  projectIdPattern: string;
  domLocked: boolean;
  status: 'draft' | 'finalized' | 'archived';
}

export interface Term {
  _id: string;
  academicYear: string;
  name: string;
  sequence: number;
  startDate: string;
  endDate: string;
  status: 'draft' | 'active' | 'archived';
  /** Present on GET /terms/:id */
  tracks?: TermTrack[];
}

/** A track joined with its display label — the unit every window-management screen picks from. */
export interface TrackOption {
  track: TermTrack;
  term: Term;
  projectType: ProjectType;
  label: string; // e.g. "UROP — 2026-27 Odd Semester"
}

/** One completed open period, archived when the window was reopened. */
export interface WindowRun {
  startDate: string;
  endDate: string;
}

export interface Window {
  _id: string;
  windowType: WindowType;
  termId: string;
  trackId: string;
  componentKey?: string;
  /** The current run — startDate/endDate always describe the live interval. */
  startDate: string;
  endDate: string;
  /** Earlier runs, oldest first; absent unless the window has been reopened. */
  previousRuns?: WindowRun[];
  isActive?: boolean;
  createdBy?: { _id: string; name: string; email: string } | string;
}

/** Single-window create/edit form (ManageWindowsPage modal + IndividualWindowWizardPage). */
export interface WindowForm {
  windowType: WindowType | '';
  trackId: string;
  componentKey: string; // '' when the windowType doesn't key off a DOM component
  startDate: string;
  endDate: string;
}

export interface Stats {
  overview: {
    totalProjects: number;
    totalGroups: number;
    totalApplications: number;
    pendingApplications: number;
    activeWindows: number;
    averageGroupSize: number;
    evaluationProgress: {
      completed: number;
      total: number;
      percentage: number;
    };
    meetingCompletionRate: {
      completed: number;
      total: number;
      percentage: number;
    };
    upcomingDeadlines: Array<{
      _id: string;
      title: string;
      date: string;
      startDate: string;
      status: 'active' | 'upcoming';
      daysLeft: number;
    }>;
  };
  breakdown: {
    projectsByType: Array<{ _id: string; count: number; code?: string; label?: string }>;
    applicationsByStatus: Array<{ _id: string; count: number }>;
    submissionsByAssessment: Array<{ _id: string; count: number }>;
  };
}

export interface ValidationResult {
  disabled: boolean;
  reason?: string;
  window?: Window;
  status?: 'active' | 'upcoming';
}

export interface SequentialValidationResult {
  valid: boolean;
  reason?: string;
}

// The legacy single-evaluator types were retired in P6 — the panel engine's
// types live in PanelsPage.tsx against /api/v1/panels.
