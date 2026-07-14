export type WindowType = 'proposal' | 'application' | 'submission' | 'assessment' | 'grade_release';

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

export interface TexTemplateFieldSpec {
  key: string;
  label: string;
  minChars?: number;
  maxChars?: number;
  required?: boolean;
}

export interface TexTemplate {
  templateUrl?: string;
  fields: TexTemplateFieldSpec[];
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
  projectTypeId: string;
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
  templates: {
    mom?: TexTemplate;
    report?: TexTemplate;
  };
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

export interface Window {
  _id: string;
  windowType: WindowType;
  termId: string;
  trackId: string;
  componentKey?: string;
  startDate: string;
  endDate: string;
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
    projectsByType: Array<{ _id: string; count: number }>;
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

export interface ExternalEvaluatorValidationResult {
  isValid: boolean;
  issues: string[];
  recommendations: string[];
}

// External Evaluator Types (Phase 6 rebuilds this engine — left untouched in P2)
export interface ExternalEvaluator {
  _id: string;
  name: string;
  email: string;
  assignmentCount: number;
  isExternalEvaluator: boolean;
}

export interface ExternalEvaluatorAssignment {
  _id: string;
  submissionType: 'group' | 'solo';
  groupId?: {
    _id: string;
    groupCode: string;
    members: Array<{
      _id: string;
      name: string;
      email: string;
    }>;
    assignedProjectId?: {
      _id: string;
      title: string;
      projectId: string;
      type: string;
      brief: string;
      facultyName: string;
    };
    assignedFacultyId?: {
      _id: string;
      name: string;
      email: string;
    };
    externalEvaluatorId?: {
      _id: string;
      name: string;
      email: string;
    };
  };
  studentId?: {
    _id: string;
    name: string;
    email: string;
    assignedProjectId?: {
      _id: string;
      title: string;
      projectId: string;
      type: string;
      brief: string;
      facultyName: string;
    };
    assignedFacultyId?: {
      _id: string;
      name: string;
      email: string;
    };
  };
  projectId?: {
    _id: string;
    title: string;
    projectType: string;
  };
  internalFaculty?: {
    _id: string;
    name: string;
    email: string;
  };
  externalEvaluator?: {
    _id: string;
    name: string;
    email: string;
  };
  hasConflict?: boolean;
  isAssigned: boolean;
}
