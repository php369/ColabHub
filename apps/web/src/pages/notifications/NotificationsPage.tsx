import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotificationStream } from '../../hooks/useNotificationStream';
import {
  NotificationItem,
  useNotificationList,
  useInvalidateNotifications,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
  useClearNotifications,
} from '../../hooks/api/useNotifications';
import { notificationDeepLink } from '../../utils/notificationLink';
import { Button } from '../../components/ui/Button';
import { SkeletonList } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

const PAGE_SIZE = 20;

/**
 * Full paginated notifications page (D23). P9A.1: pages are cached per skip
 * offset (back/forward pagination is instant within staleTime); mark-read /
 * mark-all / clear are optimistic across every cached notification list
 * (bell included) with rollback on failure.
 */
export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [skip, setSkip] = useState(0);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const listQuery = useNotificationList({ limit: PAGE_SIZE, skip }, !!user);
  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;

  const invalidateNotifications = useInvalidateNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const clearNotifications = useClearNotifications();

  useNotificationStream(!!user, () => { if (skip === 0) invalidateNotifications(); });

  const clearAll = () => {
    clearNotifications.mutate(undefined, { onSuccess: () => setSkip(0) });
    setConfirmClearOpen(false);
  };

  const openItem = (item: NotificationItem) => {
    if (!item.readAt) markRead.mutate(item._id);
    navigate(notificationDeepLink(item.templateKey, user?.role));
  };

  const page = Math.floor(skip / PAGE_SIZE) + 1;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-in fade-in duration-500">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Bell className="w-6 h-6" /> Notifications
        </h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => markAllRead.mutate()} className="gap-2">
            <CheckCheck className="w-4 h-4" /> Mark all read
          </Button>
          <Button variant="outline" size="sm" onClick={() => setConfirmClearOpen(true)} className="gap-2 text-rose-600 hover:bg-rose-50">
            <Trash2 className="w-4 h-4" /> Clear all
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        onOpenChange={setConfirmClearOpen}
        title="Clear all notifications"
        description="This cannot be undone."
        confirmText="Clear all"
        destructive
        onConfirm={clearAll}
      />

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {listQuery.isLoading ? (
          <SkeletonList count={5} className="p-4" />
        ) : listQuery.isError ? (
          <EmptyState
            variant="error"
            size="sm"
            title="Couldn't load notifications"
            description="Something went wrong while fetching your notifications."
            action={
              <Button size="sm" onClick={() => listQuery.refetch()} className="gap-2">
                <RotateCw className="w-4 h-4" /> Retry
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            variant="empty"
            size="sm"
            icon={Bell}
            title="No notifications"
            description="You're all caught up."
          />
        ) : (
          items.map((item) => (
            <button
              key={item._id}
              onClick={() => openItem(item)}
              className={`w-full text-left px-5 py-4 border-b border-slate-100 last:border-b-0 hover:bg-slate-50 transition-colors ${!item.readAt ? 'bg-blue-50/40' : ''}`}
            >
              <div className="flex items-start gap-3">
                {!item.readAt && <span className="w-2 h-2 mt-1.5 rounded-full bg-blue-500 flex-shrink-0" />}
                <div className={!item.readAt ? '' : 'ml-5'}>
                  <div className="font-semibold text-slate-800">{item.subject || item.templateKey}</div>
                  <div className="text-sm text-slate-500 mt-0.5">{item.body}</div>
                  <div className="text-xs text-slate-400 mt-1.5">{new Date(item.createdAt).toLocaleString()}</div>
                </div>
              </div>
            </button>
          ))
        )}
      </div>

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-400">Page {page} of {pageCount}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="sm" disabled={skip + PAGE_SIZE >= total} onClick={() => setSkip(skip + PAGE_SIZE)}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
