import type { DomComponent } from '../types/track';

export type StudentWindowType = 'application' | 'submission' | 'assessment';

/** One slot in the student-visible term path (proposal is faculty-only). */
export interface StudentWorkflowSlot {
    windowType: StudentWindowType;
    componentKey?: string;
    componentName?: string;
    label: string;
}

/**
 * Full chronological path from the term plan:
 * application → (submission → assessment) per DOM component, in order.
 * Independent of whether windows have been scheduled yet.
 */
export function getStudentWorkflowSlots(components: DomComponent[]): StudentWorkflowSlot[] {
    const sorted = [...components].sort((a, b) => a.order - b.order);
    const slots: StudentWorkflowSlot[] = [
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
