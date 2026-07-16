/**
 * sessionStorage-backed draft persistence (P9A.2, item 7). Namespaced per
 * user + form so a shared machine / re-login as a different user never
 * cross-pollinates drafts. Files can't be persisted this way — metadata
 * (text fields, selections) only, per the plan's own note.
 */

const PREFIX = 'srm_draft';

function draftKey(userId: string, formId: string): string {
  return `${PREFIX}:${userId}:${formId}`;
}

export function saveDraft<T>(userId: string, formId: string, data: T): void {
  try {
    sessionStorage.setItem(draftKey(userId, formId), JSON.stringify({ data, savedAt: Date.now() }));
  } catch {
    // Storage full/unavailable — a draft is a courtesy, never let it throw.
  }
}

export function loadDraft<T>(userId: string, formId: string): T | null {
  try {
    const raw = sessionStorage.getItem(draftKey(userId, formId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return (parsed?.data ?? null) as T | null;
  } catch {
    return null;
  }
}

export function clearDraft(userId: string, formId: string): void {
  try {
    sessionStorage.removeItem(draftKey(userId, formId));
  } catch {
    // ignore
  }
}
