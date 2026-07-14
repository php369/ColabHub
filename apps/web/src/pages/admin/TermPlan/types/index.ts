// Term Plan module types — mirrors apps/api/src/models/Term.ts and TermTrack.ts.
// Keep in sync manually; this module intentionally does not share types with
// pages/coordinator/ControlPanel (see CLAUDE.md instructions for this phase).

export interface ProjectTypeDTO {
  _id: string;
  code: string;
  label: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface TermDTO {
  _id: string;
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

export interface TexTemplateField {
  key: string;
  label: string;
  minChars?: number;
  maxChars?: number;
  required?: boolean;
}

export interface TexTemplate {
  templateUrl?: string;
  fields: TexTemplateField[];
}

export interface Templates {
  mom?: TexTemplate;
  report?: TexTemplate;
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
  templates: Templates;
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
