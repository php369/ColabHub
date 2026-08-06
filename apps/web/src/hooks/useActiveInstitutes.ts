import { api } from '../utils/api';
import { useApiQuery } from './api/useApiQuery';
import { queryKeys } from '../lib/queryKeys';

export interface ActiveInstitute {
  _id: string;
  name: string;
  shortName?: string;
  emailDomains: string[];
}

interface InstituteRow extends ActiveInstitute {
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';
}

/**
 * Admin-only (GET /institutes/admin is authorize('admin')) — the picker
 * source for every institute-scoped admin surface (G4 Term Plan, G5
 * Eligibility Upload, G6 fleet view, G7 Feedback filter, later G8/G10).
 * `status` is filtered to instituteService's own `RESOLVABLE_STATUSES`
 * (`approved`/`active` — `approved` is currently unreachable in practice
 * since G2's approve route flips straight to `active`, but this stays
 * aligned with the resolver's definition rather than inventing a narrower
 * one) — `pending`/`rejected`/`suspended` institutes have no live users or
 * data to scope into.
 *
 * Pass `enabled: false` from a call site reachable by a non-admin role (only
 * G7's FeedbackPage today, since it's admin+coordinator) — otherwise every
 * non-admin page load fires a wasted 403 against this admin-only endpoint.
 */
const RESOLVABLE_STATUSES: InstituteRow['status'][] = ['approved', 'active'];

export function useActiveInstitutes(enabled = true) {
  const query = useApiQuery<{ institutes: InstituteRow[] }>(
    queryKeys.admin.institutes(),
    () => api.get('/institutes/admin'),
    { enabled }
  );

  const institutes = (query.data?.institutes ?? []).filter((i) => RESOLVABLE_STATUSES.includes(i.status));

  return { institutes, loading: query.isLoading };
}
