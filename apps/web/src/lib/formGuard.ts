/**
 * Dirty-form registry reducer (P9A.2, item 7) — pure so it's unit-testable
 * without rendering. FormGuardContext.tsx wraps this in a React provider.
 */

export type FormGuardState = Record<string, boolean>;

export type FormGuardAction =
  | { type: 'register'; formId: string }
  | { type: 'unregister'; formId: string }
  | { type: 'set-dirty'; formId: string; dirty: boolean };

export function formGuardReducer(state: FormGuardState, action: FormGuardAction): FormGuardState {
  switch (action.type) {
    case 'register':
      return hasForm(state, action.formId) ? state : { ...state, [action.formId]: false };
    case 'unregister': {
      if (!hasForm(state, action.formId)) return state;
      const next = { ...state };
      delete next[action.formId];
      return next;
    }
    case 'set-dirty':
      return state[action.formId] === action.dirty ? state : { ...state, [action.formId]: action.dirty };
    default:
      return state;
  }
}

function hasForm(state: FormGuardState, formId: string): boolean {
  return Object.prototype.hasOwnProperty.call(state, formId);
}

export function isAnyDirty(state: FormGuardState): boolean {
  return Object.values(state).some(Boolean);
}

export function isFormDirty(state: FormGuardState, formId: string): boolean {
  return !!state[formId];
}
