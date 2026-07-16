import { createContext, useContext, useCallback, useEffect, useReducer, useRef, ReactNode } from 'react';
import { formGuardReducer, isAnyDirty, isFormDirty, FormGuardState } from '../lib/formGuard';

/**
 * Dirty-form registry (P9A.2, item 7). A background query invalidation or
 * session event must never blow away in-progress input.
 *
 * Deliberately narrow for this sub-phase: react-router-dom is on a plain
 * <BrowserRouter> here (not a data router), and `useBlocker`/`unstable_
 * usePrompt` only work with <RouterProvider>. Migrating routing to a data
 * router just to get an in-app Link-click confirmation is out of scope for
 * a session-safety sub-phase (real risk: it touches every route). Instead:
 * the native `beforeunload` prompt covers tab close/refresh/navigation away
 * from the app (including our own `window.location.href` assignments, which
 * also fire beforeunload) — the case that actually matters for "a background
 * refresh/session-expiry event must not silently discard input". Consulting
 * this registry before an in-app `navigate()` call is deferred to whichever
 * 9A.6/9A.7 surface first needs it.
 */

interface FormGuardContextValue {
  state: FormGuardState;
  registerDirty: (formId: string, dirty: boolean) => void;
}

const FormGuardContext = createContext<FormGuardContextValue | undefined>(undefined);

export function FormGuardProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(formGuardReducer, {});
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!isAnyDirty(stateRef.current)) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const registerDirty = useCallback((formId: string, dirty: boolean) => {
    dispatch({ type: 'set-dirty', formId, dirty });
  }, []);

  return (
    <FormGuardContext.Provider value={{ state, registerDirty }}>
      {children}
    </FormGuardContext.Provider>
  );
}

function useFormGuardContext(): FormGuardContextValue {
  const ctx = useContext(FormGuardContext);
  if (!ctx) throw new Error('useFormGuard must be used within a FormGuardProvider');
  return ctx;
}

/** Register a form's dirty state with the app-wide guard. Call from any form
 *  whose in-progress input must survive background refetches/session events. */
export function useFormGuard(formId: string, isDirty: boolean): void {
  const { registerDirty } = useFormGuardContext();

  useEffect(() => {
    return () => registerDirty(formId, false); // unmounting clears its dirty flag
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId]);

  useEffect(() => {
    registerDirty(formId, isDirty);
  }, [formId, isDirty, registerDirty]);
}

/** Whether any registered form anywhere in the app is currently dirty — for
 *  9A.6/9A.7 call sites deciding whether to suppress a refetch/invalidation. */
export function useAnyFormDirty(): boolean {
  const { state } = useFormGuardContext();
  return isAnyDirty(state);
}

export function useIsFormDirty(formId: string): boolean {
  const { state } = useFormGuardContext();
  return isFormDirty(state, formId);
}
