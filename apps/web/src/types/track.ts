/**
 * Shared TermTrack/DOM types (P1/P2 backend shape). Mirrors
 * pages/coordinator/ControlPanel/types/index.ts's DomComponent/TermTrack but
 * lives outside that feature folder so student/faculty pages (P5) don't reach
 * into a coordinator-scoped module for a cross-cutting concept.
 */

export type WindowType = 'proposal' | 'application' | 'submission' | 'assessment' | 'grade_release';

/** A DOM assessment component belonging to a TermTrack — replaces the old CLA-1/2/3/External enum. */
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

export interface TermTrack {
  _id: string;
  termId: string;
  projectTypeId: string;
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
  domLocked: boolean;
  status: 'draft' | 'finalized' | 'archived';
}
