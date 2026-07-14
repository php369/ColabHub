import { WindowType, Window, DomComponent } from '../types';

/**
 * A single slot in a track's chronological workflow:
 * proposal -> application -> (submission -> assessment) per DOM component, in `order` -> grade_release.
 * Replaces the old fixed CLA-1/2/3/External sequence (P2) — the sequence is now derived from
 * the track's own dom.components.
 */
export interface WorkflowSlot {
  windowType: WindowType;
  componentKey?: string;
  label: string;
}

/** Build the ordered list of workflow slots for a track's DOM components. */
export const getWorkflowSlots = (components: DomComponent[]): WorkflowSlot[] => {
  const sorted = [...components].sort((a, b) => a.order - b.order);
  const slots: WorkflowSlot[] = [
    { windowType: 'proposal', label: 'Proposal' },
    { windowType: 'application', label: 'Application' },
  ];

  sorted.forEach(component => {
    slots.push({ windowType: 'submission', componentKey: component.key, label: `${component.name} Submission` });
    slots.push({ windowType: 'assessment', componentKey: component.key, label: `${component.name} Assessment` });
  });

  slots.push({ windowType: 'grade_release', label: 'Grade Release' });
  return slots;
};

const slotMatches = (slot: WorkflowSlot, windowType: WindowType, componentKey?: string) =>
  slot.windowType === windowType && (slot.componentKey ?? '') === (componentKey ?? '');

/** Position of a (windowType, componentKey) in the track's chronological workflow — drives list sorting. */
export const getWorkflowOrder = (
  windowType: WindowType,
  componentKey: string | undefined,
  components: DomComponent[]
): number => {
  const idx = getWorkflowSlots(components).findIndex(s => slotMatches(s, windowType, componentKey));
  return idx === -1 ? 999 : idx;
};

/**
 * The single immediately-preceding slot (if any) whose window must exist and have ended before
 * this (windowType, componentKey) window may open. Because every window is validated against its
 * own preceding slot at creation time, checking only the immediate predecessor (rather than the
 * full chain) is sufficient by induction.
 */
export const getPrecedingSlot = (
  windowType: WindowType,
  componentKey: string | undefined,
  components: DomComponent[]
): WorkflowSlot | null => {
  const slots = getWorkflowSlots(components);
  const idx = slots.findIndex(s => slotMatches(s, windowType, componentKey));
  if (idx <= 0) return null;
  return slots[idx - 1];
};

/** The slot immediately after this one (if any) — used to cap end dates against the next phase. */
export const getSucceedingSlot = (
  windowType: WindowType,
  componentKey: string | undefined,
  components: DomComponent[]
): WorkflowSlot | null => {
  const slots = getWorkflowSlots(components);
  const idx = slots.findIndex(s => slotMatches(s, windowType, componentKey));
  if (idx === -1 || idx >= slots.length - 1) return null;
  return slots[idx + 1];
};

/** Find the window (if any) matching a given workflow slot among a track's windows. */
export const findWindowForSlot = (windows: Window[], slot: WorkflowSlot): Window | undefined =>
  windows.find(w => slotMatches(slot, w.windowType, w.componentKey));

// Check window status
export const getWindowStatus = (window: { startDate: string; endDate: string }) => {
  const now = new Date();
  const start = new Date(window.startDate);
  const end = new Date(window.endDate);

  const isActive = now >= start && now <= end;
  const hasEnded = now > end;
  const isUpcoming = now < start;

  return { isActive, hasEnded, isUpcoming };
};
