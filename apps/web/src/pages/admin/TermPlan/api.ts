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
  Templates,
  PanelConfig,
} from './types';

export interface CreateTermInput {
  academicYear: string;
  name: string;
  sequence: number;
  startDate: string;
  endDate: string;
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
  templates?: Templates;
}

export const termPlanApi = {
  listProjectTypes: () => apiClient.get<ProjectTypeDTO[]>('/terms/project-types'),
  createProjectType: (data: { code: string; label: string; active?: boolean }) =>
    apiClient.post<ProjectTypeDTO>('/terms/project-types', data),
  updateProjectType: (id: string, data: Partial<{ code: string; label: string; active: boolean }>) =>
    apiClient.patch<ProjectTypeDTO>(`/terms/project-types/${id}`, data),

  listTerms: (status?: 'draft' | 'active' | 'archived') =>
    apiClient.get<TermDTO[]>('/terms', status ? { status } : undefined),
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
  uploadTemplate: (trackId: string, kind: 'mom' | 'report', file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient.post<TermTrackDTO>(`/terms/tracks/${trackId}/templates/${kind}/upload`, formData);
  },
};
