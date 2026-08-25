export interface TrackWindow {
    windowType: 'proposal' | 'application' | 'submission' | 'assessment';
    componentKey?: string;
    componentName?: string;
    startDate: string;
    endDate: string;
    state: 'open' | 'upcoming' | 'closed';
}

export interface TrackSummary {
    enrollmentId: string;
    trackId: string;
    trackCode?: string;
    trackLabel?: string;
    dom: {
        components: Array<{ key: string; name: string; kind: 'internal' | 'external'; conductedMarks: number; convertedWeight: number; order: number }>;
        gradingMode: 'internal-only' | 'internal-external';
        internalSplit?: number;
        externalSplit?: number;
    };
    groupRules: { maxSize: number; allowSolo: boolean };
    applicationPath?: 'solo' | 'group';
    group: {
        _id: string;
        groupCode: string;
        groupName?: string;
        status: string;
        leaderId: unknown;
        members: Array<{ _id: string; name?: string; email?: string; studentId?: string }>;
        effectiveMaxSize: number;
    } | null;
    faculty: { _id: string; name: string; email: string; cabinLocation?: string } | null;
    project: { _id: string; projectId: string; title: string; brief: string } | null;
    windows: TrackWindow[];
}

export interface TrackPathStep {
    id: string;
    label: string;
    windowType: 'proposal' | 'application' | 'submission' | 'assessment';
    componentKey?: string;
    componentName?: string;
    /** Present only when the coordinator has scheduled this window. */
    startDate?: string;
    endDate?: string;
    state: 'open' | 'upcoming' | 'closed' | 'unscheduled';
    scheduled: boolean;
}
