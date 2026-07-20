export interface ProjectTypeRef {
    _id: string;
    code: string;
    label: string;
}

export interface Project {
    _id: string;
    projectId: string;
    title: string;
    brief: string;
    prerequisites?: string;
    department: string;
    trackId: string;
    projectTypeId: string | ProjectTypeRef;
    status: 'draft' | 'published' | 'frozen' | 'assigned' | 'pending' | 'archived';
    facultyId: string;
    facultyName: string;
    facultyIdNumber: string;
    createdAt: string;
}

export function projectTypeLabel(project: Pick<Project, 'projectTypeId'>): string {
    const pt = project.projectTypeId;
    return typeof pt === 'object' && pt ? (pt.label || pt.code) : 'Track';
}

export function projectTypeCode(project: Pick<Project, 'projectTypeId'>): string {
    const pt = project.projectTypeId;
    return typeof pt === 'object' && pt ? pt.code : 'TRACK';
}
