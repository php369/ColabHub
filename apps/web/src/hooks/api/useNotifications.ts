import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useAuth } from '../../contexts/AuthContext';
import { notificationDeepLink, notificationDomainKeys } from '../../utils/notificationLink';
import { useApiQuery, useApiMutation } from './useApiQuery';

/**
 * Notification-center data layer (P9A.1) — shared by the header bell and the
 * full page. Lists are cached per (limit, skip) under the `notifications`
 * prefix; mark-read mutations rewrite EVERY cached list optimistically (via
 * the lib/optimistic prefix semantics), so the bell and the page never
 * disagree, then invalidate so the server's truth wins.
 */

export interface NotificationItem {
  _id: string;
  templateKey: string;
  subject?: string;
  body: string;
  readAt?: string;
  createdAt: string;
}

export interface NotificationList {
  items: NotificationItem[];
  total: number;
  unread: number;
}

export function useNotificationList(
  params: { limit: number; skip?: number },
  enabled: boolean
) {
  return useApiQuery<NotificationList>(
    queryKeys.notifications.list(params),
    () => apiClient.get<NotificationList>('/notifications', params),
    { enabled, staleTime: staleTimes.live }
  );
}

/** Invalidate every notification list (SSE nudge, tab-refocus backstop). */
export function useInvalidateNotifications() {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all }),
    [queryClient]
  );
}

/**
 * Opening a notification: mark it read, refresh the domain its templateKey
 * points at (so the target page updates even when the user is already on it —
 * a same-route navigate() alone does nothing), then navigate. Shared by the
 * header bell and the full notifications page.
 */
export function useOpenNotification() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const markRead = useMarkNotificationRead();

  return useCallback(
    (item: NotificationItem) => {
      if (!item.readAt) markRead.mutate(item._id);
      for (const key of notificationDomainKeys(item.templateKey)) {
        queryClient.invalidateQueries({ queryKey: key });
      }
      navigate(notificationDeepLink(item.templateKey, user?.role));
    },
    [navigate, user?.role, queryClient, markRead]
  );
}

export function useMarkNotificationRead() {
  return useApiMutation<unknown, string, NotificationList>(
    (id) => apiClient.patch(`/notifications/${id}/read`, {}),
    {
      errorToast: false,
      optimistic: {
        queryKey: queryKeys.notifications.all,
        update: (current, id) => {
          if (!current) return current;
          const wasUnread = current.items.some((n) => n._id === id && !n.readAt);
          return {
            ...current,
            items: current.items.map((n) =>
              n._id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n
            ),
            unread: wasUnread ? Math.max(0, current.unread - 1) : current.unread,
          };
        },
      },
    }
  );
}

export function useMarkAllNotificationsRead() {
  return useApiMutation<unknown, void, NotificationList>(
    () => apiClient.patch('/notifications/read-all', {}),
    {
      errorToast: false,
      optimistic: {
        queryKey: queryKeys.notifications.all,
        update: (current) =>
          current && {
            ...current,
            items: current.items.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
            unread: 0,
          },
      },
    }
  );
}

export function useClearNotifications() {
  return useApiMutation<unknown, void, NotificationList>(
    () => apiClient.delete('/notifications'),
    {
      optimistic: {
        queryKey: queryKeys.notifications.all,
        update: (current) => current && { items: [], total: 0, unread: 0 },
      },
    }
  );
}
