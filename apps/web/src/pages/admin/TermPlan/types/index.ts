// Term Plan module types — mirrors apps/api/src/models/Term.ts and TermTrack.ts.
// Keep in sync manually; this module intentionally does not share types with
// pages/coordinator/ControlPanel (see CLAUDE.md instructions for this phase).

export interface ProjectTypeDTO {
  _id: string;
  /** Owning institute — project types are per-tenant, not a global catalog. */
  instituteId: string;
  code: string;
  label: string;
  active: boolean;
  /** Succession rank for carry-forward (P7, D6/D7) — e.g. IDP=1, UROP=2, Capstone=3. Unset = no ordering configured. */
  order?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface TermDTO {
  _id: string;
  /** Owning institute (present on every /terms payload via the model's toJSON). */
  instituteId: string;
  academicYear: string;
  name: string;
  sequence: number;
  startDate: string;
  endDate: string;
  status: 'draft' | 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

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

export interface Dom {
  components: DomComponent[];
  gradingMode: 'internal-only' | 'internal-external';
  internalSplit?: number;
  externalSplit?: number;
}

export interface GroupRules {
  allowSolo: boolean;
  minSize: number;
  maxSize: number;
  maxGroupsPerFaculty: number;
  maxApplicationsPerStudent: number;
}

export interface Visibility {
  internalMarksVisibleToStudents: boolean;
}

export interface FieldLimit {
  field: string;
  minChars?: number;
  maxChars?: number;
}

export interface PanelConfig {
  mode: 'same-as-project' | 'custom';
  eligibleDepartments: string[];
}

export interface TermTrackDTO {
  _id: string;
  termId: string;
  projectTypeId: string | ProjectTypeDTO;
  validityFrom?: string;
  validityTo?: string;
  dom: Dom;
  groupRules: GroupRules;
  visibility: Visibility;
  fieldLimits: FieldLimit[];
  panelConfig: PanelConfig;
  projectIdPattern: string;
  domLocked: boolean;
  status: 'draft' | 'finalized' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface TermWithTracksDTO extends TermDTO {
  tracks: TermTrackDTO[];
}

/**
 * Shared display label for a track's project type — was duplicated
 * identically across `TermDetailPage`, `ArchiveTermDetailPage`, and
 * `TrackWizardPage`. Fixed a real display bug while deduplicating: showing
 * `${code} — ${label}` unconditionally reads as a nonsensical duplicate
 * ("UROP — UROP") whenever an institution's project type has the same short
 * code and full label (a legitimate config, not a data-entry mistake) — only
 * append the label when it actually adds information.
 */
export function projectTypeLabel(track: TermTrackDTO): string {
  const pt = track.projectTypeId;
  if (typeof pt === 'string') return pt;
  return pt.code === pt.label ? pt.code : `${pt.code} — ${pt.label}`;
}

export const DEFAULT_GROUP_RULES: GroupRules = {
  allowSolo: true,
  minSize: 1,
  maxSize: 3,
  maxGroupsPerFaculty: 10,
  maxApplicationsPerStudent: 5,
};

export const DEFAULT_VISIBILITY: Visibility = {
  internalMarksVisibleToStudents: true,
};

export const DEFAULT_PANEL_CONFIG: PanelConfig = {
  mode: 'same-as-project',
  eligibleDepartments: [],
};

export const DEFAULT_PROJECT_ID_PATTERN = '{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}';

export const PROJECT_ID_TOKENS = [
  { token: '{TYPE}', description: "Project type code (e.g. \"CAPSTONE\")" },
  { token: '{BATCHYEAR}', description: 'Student batch year (e.g. "2022")' },
  { token: '{FACULTYID}', description: "Accepting faculty's employee ID" },
  { token: '{SEQ}', description: 'Nth group joining that faculty for this track' },
  { token: '{YEAR}', description: 'Current calendar year at generation time' },
] as const;
