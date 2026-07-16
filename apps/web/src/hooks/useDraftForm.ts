import { useCallback, useState } from 'react';
import { useUser } from '../stores/authStore';
import { saveDraft, loadDraft, clearDraft } from '../lib/draftStore';

/**
 * sessionStorage-backed draft persistence for a form (P9A.2, item 7).
 * Restores on mount with a `restored` flag the caller can surface as a
 * "draft restored" affordance; `clear()` on successful submit.
 */
export function useDraftForm<T>(formId: string, initialValue: T) {
  const user = useUser();
  const userId = user?.id || 'anon';

  const [value, setValue] = useState<T>(() => loadDraft<T>(userId, formId) ?? initialValue);
  const [restored] = useState<boolean>(() => loadDraft<T>(userId, formId) !== null);

  const update = useCallback(
    (next: T | ((current: T) => T)) => {
      setValue((current) => {
        const resolved = typeof next === 'function' ? (next as (current: T) => T)(current) : next;
        saveDraft(userId, formId, resolved);
        return resolved;
      });
    },
    [userId, formId]
  );

  const clear = useCallback(() => {
    clearDraft(userId, formId);
    setValue(initialValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, formId]);

  return { value, setValue: update, restored, clear };
}
