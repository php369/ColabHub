import { describe, it, expect } from 'vitest';
import { formGuardReducer, isAnyDirty, isFormDirty, FormGuardState } from './formGuard';

describe('formGuardReducer', () => {
  it('registers a form as clean by default', () => {
    const state = formGuardReducer({}, { type: 'register', formId: 'a' });
    expect(state).toEqual({ a: false });
  });

  it('does not clobber an already-dirty form on re-register', () => {
    const dirty: FormGuardState = { a: true };
    const state = formGuardReducer(dirty, { type: 'register', formId: 'a' });
    expect(state).toBe(dirty); // same reference — no-op
  });

  it('tracks dirty state per form independently', () => {
    let state: FormGuardState = {};
    state = formGuardReducer(state, { type: 'register', formId: 'a' });
    state = formGuardReducer(state, { type: 'register', formId: 'b' });
    state = formGuardReducer(state, { type: 'set-dirty', formId: 'a', dirty: true });

    expect(isFormDirty(state, 'a')).toBe(true);
    expect(isFormDirty(state, 'b')).toBe(false);
    expect(isAnyDirty(state)).toBe(true);
  });

  it('unregister removes the form and stops counting it as dirty', () => {
    let state: FormGuardState = { a: true, b: false };
    state = formGuardReducer(state, { type: 'unregister', formId: 'a' });

    expect(state).toEqual({ b: false });
    expect(isAnyDirty(state)).toBe(false);
  });

  it('is a no-op unregistering a form that was never registered', () => {
    const state: FormGuardState = { a: false };
    const next = formGuardReducer(state, { type: 'unregister', formId: 'z' });
    expect(next).toBe(state);
  });

  it('is a no-op setting dirty to its current value (referential stability)', () => {
    const state: FormGuardState = { a: false };
    const next = formGuardReducer(state, { type: 'set-dirty', formId: 'a', dirty: false });
    expect(next).toBe(state);
  });

  it('isAnyDirty is false for an empty registry', () => {
    expect(isAnyDirty({})).toBe(false);
  });
});
