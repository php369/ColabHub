import type { DomComponent } from '../types/track';

export type StudentWindowType = 'proposal' | 'application' | 'submission' | 'assessment';

/** One slot in the term path. */
export interface StudentWorkflowSlot {
    windowType: StudentWindowType;
    componentKey?: string;
    componentName?: string;
    label: string;
}

/**
 * Full chronological path from the term plan:
 * proposal → application → (submission → assessment) per DOM component, in order.
 * Independent of whether windows have been scheduled yet.
 *
 * Proposal leads the path for every role, students included: knowing whether
 * projects are still being proposed, or that proposals haven't opened yet, is
 * useful context when a student has agreed a project with a faculty member
 * offline and needs them to list it.
 */
export function getStudentWorkflowSlots(components: DomComponent[]): StudentWorkflowSlot[] {
    const sorted = [...components].sort((a, b) => a.order - b.order);
    const slots: StudentWorkflowSlot[] = [
        { windowType: 'proposal', label: 'Proposal' },
        { windowType: 'application', label: 'Application' },
    ];

    for (const component of sorted) {
        slots.push({
            windowType: 'submission',
            componentKey: component.key,
            componentName: component.name,
            label: `${component.name} Submission`,
        });
        slots.push({
            windowType: 'assessment',
            componentKey: component.key,
            componentName: component.name,
            label: `${component.name} Assessment`,
        });
    }

    return slots;
}

export function workflowSlotKey(windowType: StudentWindowType, componentKey?: string) {
    return `${windowType}:${componentKey ?? ''}`;
}
