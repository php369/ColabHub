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
    case 'application':
    case 'join-request':
    case 'group':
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
