import { WindowType, Window, DomComponent, ValidationResult, SequentialValidationResult } from '../types';
import { getPrecedingSlot } from './windowHelpers';

// Check if a (windowType, componentKey) window already exists for this track (active or upcoming)
export const isWindowCombinationDisabled = (
  windowType: WindowType,
  componentKey: string | undefined,
  trackId: string,
  windows: Window[],
  editingWindow?: Window | null
): ValidationResult => {
  const now = new Date();

  const existingWindow = windows.find(window => {
    if (editingWindow && window._id === editingWindow._id) return false;
    if (window.trackId !== trackId) return false;
    if (window.windowType !== windowType) return false;
    if ((window.componentKey ?? '') !== (componentKey ?? '')) return false;

    const end = new Date(window.endDate);
    return now <= end; // Active (now between start-end) or upcoming (now < start)
  });

  if (existingWindow) {
    const start = new Date(existingWindow.startDate);
    const end = new Date(existingWindow.endDate);
    const isActive = now >= start && now <= end;

    return {
      disabled: true,
      reason: isActive ? 'Active window exists' : 'Upcoming window exists',
      window: existingWindow,
      status: isActive ? 'active' : 'upcoming'
    };
  }

  return { disabled: false };
};

/**
 * Sequential ordering check: the workflow slot immediately preceding (windowType, componentKey)
 * must have a window that ends before `proposedStartDate`.
 */
export const validateSequentialWindows = (
  windowType: WindowType,
  componentKey: string | undefined,
  trackId: string,
  proposedStartDate: Date | undefined,
  windows: Window[],
  components: DomComponent[]
): SequentialValidationResult => {
  const precedingSlot = getPrecedingSlot(windowType, componentKey, components);
  if (!precedingSlot) return { valid: true };

  const precedingWindow = windows.find(w =>
    w.trackId === trackId &&
    w.windowType === precedingSlot.windowType &&
    (w.componentKey ?? '') === (precedingSlot.componentKey ?? '')
  );

  if (!precedingWindow) {
    return { valid: false, reason: `${precedingSlot.label} window must be created first` };
  }

  if (proposedStartDate) {
    const precedingEnd = new Date(precedingWindow.endDate);
    if (proposedStartDate <= precedingEnd) {
      return {
        valid: false,
        reason: `Must start after ${precedingSlot.label} window ends (${precedingEnd.toLocaleDateString()})`
      };
    }
  }

  return { valid: true };
};

/**
 * Full validation for creating/editing a single window: required dates, overlap against any
 * existing window on the same track, and the sequential-prerequisite check above.
 */
export const validateWindowCreation = (
  windowType: WindowType,
  componentKey: string | undefined,
  trackId: string,
  startDate: string,
  endDate: string,
  windows: Window[],
  components: DomComponent[],
  editingWindow?: Window | null
): string[] => {
  const errors: string[] = [];

  if (!startDate || !endDate) {
    errors.push('Start and end dates are required');
    return errors;
  }

  const now = new Date();
  const proposedStart = new Date(startDate);
  const proposedEnd = new Date(endDate);

  if (isNaN(proposedStart.getTime()) || isNaN(proposedEnd.getTime())) {
    errors.push('Invalid date value');
    return errors;
  }

  if (proposedEnd <= proposedStart) {
    errors.push('End date must be after start date');
  }

  const isEditingActiveOrPastWindow = !!editingWindow && new Date(editingWindow.startDate) <= now;
  if (proposedStart <= now && !isEditingActiveOrPastWindow) {
    errors.push('Start date must be in the future');
  }

  // Overlap check against every other window on this track (any windowType/component)
  const trackWindows = windows.filter(w => w.trackId === trackId);
  for (const existingWindow of trackWindows) {
    if (editingWindow && existingWindow._id === editingWindow._id) continue;

    const existingStart = new Date(existingWindow.startDate);
    const existingEnd = new Date(existingWindow.endDate);

    if (proposedStart < existingEnd && proposedEnd > existingStart) {
      errors.push(
        `Overlaps with existing ${existingWindow.windowType.replace('_', ' ')} window (${existingStart.toLocaleDateString()} - ${existingEnd.toLocaleDateString()})`
      );
    }
  }

  // Sequential prerequisite check (skip when editing — dates of an existing window are being adjusted, not created)
  if (!editingWindow) {
    const sequentialCheck = validateSequentialWindows(windowType, componentKey, trackId, proposedStart, windows, components);
    if (!sequentialCheck.valid && sequentialCheck.reason) {
      errors.push(sequentialCheck.reason);
    }
  }

  return errors;
};

/**
 * Whether a (windowType, componentKey) slot's prerequisite has already been satisfied — drives
 * which window types/components a wizard offers to create next.
 */
export const isWindowTypeAvailable = (
  windowType: WindowType,
  componentKey: string | undefined,
  trackId: string,
  windows: Window[],
  components: DomComponent[],
  editingWindow?: Window | null
): boolean => {
  if (editingWindow) return true; // Allow editing existing windows regardless of sequence

  const precedingSlot = getPrecedingSlot(windowType, componentKey, components);
  if (!precedingSlot) return true;

  return windows.some(w =>
    w.trackId === trackId &&
    w.windowType === precedingSlot.windowType &&
    (w.componentKey ?? '') === (precedingSlot.componentKey ?? '')
  );
};
