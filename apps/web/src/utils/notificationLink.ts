/**
 * Best-effort deep link for a notification's source entity, derived from its
 * templateKey prefix (services/notifications/templates.ts on the API side)
 * plus the viewer's role (student/faculty meeting and panel routes differ).
 * Falls back to the dashboard root when a prefix isn't mapped — every
 * template is still readable from its own text, so an unmapped link is a
 * missed convenience, not a broken one.
 */
export function notificationDeepLink(templateKey: string, role?: string): string {
  const prefix = templateKey.split('.')[0];
  const isFaculty = role === 'faculty' || role === 'coordinator';

  switch (prefix) {
    case 'join-request':
      // Land the student straight on the Requests sub-tab.
      return isFaculty ? '/dashboard/faculty/applications' : '/dashboard/application?tab=requests';
    case 'group':
      return isFaculty ? '/dashboard/faculty/applications' : '/dashboard/application?tab=group';
    case 'application':
    case 'extension':
    case 'carry-forward':
      return isFaculty ? '/dashboard/faculty/applications' : '/dashboard/application';
    case 'meeting-request':
    case 'meeting':
      return isFaculty ? '/dashboard/faculty/meetings' : '/dashboard/meetings';
    case 'submission':
      return isFaculty ? '/dashboard/faculty/assessment' : '/dashboard/submission';
    case 'panel':
      return isFaculty ? '/dashboard/faculty/panels' : '/dashboard';
    default:
      return '/dashboard';
  }
}

/**
 * Domain query-key prefixes to invalidate when a notification of this kind is
 * opened, so the destination page shows fresh data even when the user is
 * already sitting on it (a same-route navigate() is a no-op on its own). Keys
 * are kept as literals here to match this file's dependency-free style; they
 * mirror `queryKeys` in lib/queryKeys.ts.
 */
export function notificationDomainKeys(templateKey: string): string[][] {
  const prefix = templateKey.split('.')[0];
  switch (prefix) {
    case 'application':
    case 'join-request':
    case 'group':
    case 'extension':
    case 'carry-forward':
      return [['application-phase']];
    case 'meeting-request':
    case 'meeting':
      return [['meetings'], ['application-phase']];
    case 'submission':
      return [['submissions']];
    default:
      return [];
  }
}
