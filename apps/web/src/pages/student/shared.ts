/**
 * Shared types/helpers for the DOM-driven student Submission & Assessment pages (P5).
 * Both pages read the active enrollment's TermTrack (dom.components[]) instead of a
 * hardcoded CLA-1/2/3/External + IDP/UROP/CAPSTONE shape — see useStudentTrackData.ts
 * for the data-loading hook that consumes these types.
 */
import { DomComponent, TermTrack } from '../../types/track';

export interface EnrollmentWithTrack {
  _id: string;
  trackId: TermTrack;
  groupId?: string;
  projectId?: string;
  facultyId?: string;
  status: string;
  applicationPath?: 'solo' | 'group';
}

export interface GroupMember {
  _id: string;
  name?: string;
  studentId?: string;
  email?: string;
}

export interface GroupData {
  _id: string;
  groupCode: string;
  groupName?: string;
  leaderId: any;
  members: GroupMember[];
  assignedProjectId?: any;
  assignedFacultyId?: any;
}

/** A solo Submission or GroupSubmission doc, normalized to the fields both pages read. */
export interface SubmissionRecord {
  _id: string;
  componentKey: string;
  componentKind?: 'internal' | 'external';
  githubUrl?: string;
  githubLink?: string;
  reportUrl?: string;
  reportTexUrl?: string;
  pptUrl?: string;
  presentationUrl?: string;
  reportFile?: { url: string; name?: string };
  presentationFile?: { url: string; name?: string };
  comments?: string;
  submittedAt?: string;
  createdAt?: string;
  isGraded?: boolean;
  isGradeReleased?: boolean;
  facultyGrade?: number;
  facultyComments?: string;
  finalGrade?: number;
  /** Only ever set on rows returned by /submissions/my that are actually group rows — used to filter those out. */
  groupId?: string;
}

export interface EvaluationComponent {
  componentKey: string;
  name: string;
  kind: 'internal' | 'external';
  conduct?: number;
  convert?: number;
  conductedMarks?: number;
  convertedWeight?: number;
  comments?: string;
  absent?: boolean;
  absentReason?: string;
}

export interface EvaluationRecord {
  _id: string;
  project?: any;
  faculty?: any;
  trackId: string;
  components: EvaluationComponent[];
  totalInternal?: number;
  totalExternal?: number;
  total?: number;
  publishedAt?: string;
}

export const getId = (value: any): string => {
  if (!value) return '';
  return typeof value === 'object' ? (value._id || value.id || '') : String(value);
};

export const sortedComponents = (track: TermTrack | null | undefined): DomComponent[] =>
  (track?.dom.components || []).slice().sort((a, b) => a.order - b.order);

export const formatDate = (value?: string) => {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return '—';
  }
};
