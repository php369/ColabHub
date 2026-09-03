import { useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNotificationStream } from './useNotificationStream';

/**
 * The app's single realtime-sync point, mounted once in AppLayout.
 *
 * Previously `useNotificationStream` was mounted by NotificationBell (twice —
 * the mobile + desktop copies) and again by NotificationsPage, so up to three
 * EventSource connections ran per session. This owns the one connection.
 *
 * The SSE nudge carries no payload, so on every nudge (and on tab-refocus) we
 * invalidate each domain another actor can change under the user: their
 * notifications, the application-phase surface (team-up / join requests, group
 * state, quota) and meetings. React Query only refetches queries that have a
 * live observer, so a page rendering none of these does no work.
 */
export function useRealtimeSync(enabled: boolean): void {
  const queryClient = useQueryClient();

  const resync = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['application-phase'] });
    queryClient.invalidateQueries({ queryKey: ['meetings'] });
  }, [queryClient]);

  useNotificationStream(enabled, resync);

  useEffect(() => {
    if (!enabled) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') resync();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [enabled, resync]);
}
