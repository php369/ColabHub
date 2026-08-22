import type { TrackPathStep, TrackSummary, TrackWindow } from './types';
import {
    getStudentWorkflowSlots,
    workflowSlotKey,
} from '../../../utils/trackWorkflow';

export const WINDOW_TYPE_LABEL: Record<TrackWindow['windowType'], string> = {
    proposal: 'Proposal',
    application: 'Application',
    submission: 'Submission',
    assessment: 'Assessment',
};

export function windowLabel(w: TrackWindow): string {
    const base = WINDOW_TYPE_LABEL[w.windowType];
    return w.componentName && (w.windowType === 'submission' || w.windowType === 'assessment')
        ? `${w.componentName} — ${base}`
        : base;
}

export function getLeaderId(leaderId: unknown): string | null {
    if (!leaderId) return null;
    if (typeof leaderId === 'object' && leaderId !== null && '_id' in leaderId) {
        return String((leaderId as { _id: string })._id);
    }
    return String(leaderId);
}

/**
 * Full term-plan path merged with scheduled windows.
 * Every slot from the track DOM is shown; dates/state come from windows when set.
 */
export function buildTrackPathSteps(
    track: Pick<TrackSummary, 'windows' | 'dom'>
): TrackPathStep[] {
    const slots = getStudentWorkflowSlots(track.dom.components);
    const windowByKey = new Map(
        track.windows
            .filter(w => w.windowType !== 'proposal')
            .map(w => [workflowSlotKey(w.windowType as TrackPathStep['windowType'], w.componentKey), w])
    );

    return slots.map(slot => {
        const id = workflowSlotKey(slot.windowType, slot.componentKey);
        const scheduled = windowByKey.get(id);

        if (scheduled) {
            return {
                id,
                label: slot.label,
                windowType: slot.windowType,
                componentKey: slot.componentKey,
                componentName: scheduled.componentName ?? slot.componentName,
                startDate: scheduled.startDate,
                endDate: scheduled.endDate,
                state: scheduled.state,
                scheduled: true,
            };
        }

        return {
            id,
            label: slot.label,
            windowType: slot.windowType,
            componentKey: slot.componentKey,
            componentName: slot.componentName,
            state: 'unscheduled',
            scheduled: false,
        };
    });
}

const GROUP_LOCKED_STATUSES = new Set(['applied', 'approved', 'frozen']);

/** Leaders may remove members only while the group is still forming (pre-application). */
export function canRemoveGroupMembers(
    group: NonNullable<TrackSummary['group']>,
    track: Pick<TrackSummary, 'project'>
): boolean {
    if (track.project) return false;
    return !GROUP_LOCKED_STATUSES.has(group.status);
}

export function getPriorityAction(tracks: TrackSummary[]): {
    label: string;
    description: string;
    href: string;
    actionLabel: string;
} | null {
    for (const track of tracks) {
        const openSubmission = track.windows.find(w => w.windowType === 'submission' && w.state === 'open');
        if (openSubmission) {
            return {
                label: 'Submit your work',
                description: `${windowLabel(openSubmission)} is open — head to Submissions before it closes.`,
                href: '/dashboard/submission',
                actionLabel: 'Open submissions',
            };
        }
        const openAssessment = track.windows.find(w => w.windowType === 'assessment' && w.state === 'open');
        if (openAssessment) {
            return {
                label: 'View assessment',
                description: `${windowLabel(openAssessment)} is open — check your grades and feedback.`,
                href: '/dashboard/assessment',
                actionLabel: 'View assessment',
            };
        }
        const openApplication = track.windows.find(w => w.windowType === 'application' && w.state === 'open');
        if (openApplication && !track.applicationPath && !track.group) {
            const name = track.trackLabel || track.trackCode || 'your track';
            return {
                label: 'Start your application',
                description: `The application window for ${name} is open — choose solo or team up.`,
                href: '/dashboard/application',
                actionLabel: 'Start application',
            };
        }
    }
    return null;
}
