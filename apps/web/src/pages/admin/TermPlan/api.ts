// Thin wrappers around the /terms API surface for the admin Term Plan module.
// Deliberately not shared with pages/coordinator/ControlPanel (different data needs,
// kept decoupled per this phase's instructions).
import { apiClient } from '../../../utils/api';
import {
  ProjectTypeDTO,
  TermDTO,
  TermWithTracksDTO,
  TermTrackDTO,
  Dom,
  GroupRules,
  Visibility,
  FieldLimit,
  PanelConfig,
} from './types';

export interface CreateTermInput {
  academicYear: string;
  name: string;
  sequence: number;
  startDate: string;
  endDate: string;
  /** G4: explicit tenant selection, filled in from the admin's picked institute. */
  instituteId?: string;
}

export interface TrackInput {
  projectTypeId?: string;
  validityFrom?: string;
  validityTo?: string;
  dom?: Dom;
  groupRules?: GroupRules;
  visibility?: Visibility;
  fieldLimits?: FieldLimit[];
  panelConfig?: PanelConfig;
  projectIdPattern?: string;
}

export const termPlanApi = {
  // instituteId is only sent by admin (Term Plan's institute picker); every
  // other role is pinned server-side to its own session institute.
  listProjectTypes: (instituteId?: string | null) =>
    apiClient.get<ProjectTypeDTO[]>('/terms/project-types', instituteId ? { instituteId } : {}),
  createProjectType: (
    data: { code: string; label: string; active?: boolean; order?: number },
    instituteId?: string | null,
  ) =>
    apiClient.post<ProjectTypeDTO>('/terms/project-types', instituteId ? { ...data, instituteId } : data),
  updateProjectType: (id: string, data: Partial<{ code: string; label: string; active: boolean; order: number }>) =>
    apiClient.patch<ProjectTypeDTO>(`/terms/project-types/${id}`, data),

  listTerms: (status?: 'draft' | 'active' | 'archived', instituteId?: string) =>
    apiClient.get<TermDTO[]>('/terms', {
      ...(status ? { status } : {}),
      ...(instituteId ? { instituteId } : {}),
    }),
  getTerm: (id: string) => apiClient.get<TermWithTracksDTO>(`/terms/${id}`),
  createTerm: (data: CreateTermInput) => apiClient.post<TermDTO>('/terms', data),
  activateTerm: (id: string) => apiClient.post<TermDTO>(`/terms/${id}/activate`),
  archiveTerm: (id: string) => apiClient.post<TermDTO>(`/terms/${id}/archive`),

  addTrack: (termId: string, data: TrackInput & { projectTypeId: string }) =>
    apiClient.post<TermTrackDTO>(`/terms/${termId}/tracks`, data),
  updateTrack: (trackId: string, data: TrackInput) =>
    apiClient.patch<TermTrackDTO>(`/terms/tracks/${trackId}`, data),
  finalizeTrack: (trackId: string) => apiClient.post<TermTrackDTO>(`/terms/tracks/${trackId}/finalize`),
  archiveTrack: (trackId: string) => apiClient.post<TermTrackDTO>(`/terms/tracks/${trackId}/archive`),
};
