import { AsyncLocalStorage } from 'async_hooks';

/**
 * Request-scoped flag the audit() safety net (Phase 8) uses to tell whether a
 * mutating request already called audit() explicitly. Kept separate from
 * auditService.ts to avoid a circular import (auditService -> here -> nothing).
 */
interface AuditContextStore {
  audited: boolean;
}

export const auditContextStorage = new AsyncLocalStorage<AuditContextStore>();

export function markAudited(): void {
  const store = auditContextStorage.getStore();
  if (store) store.audited = true;
}
