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
import { PageHeader } from '../../components/layout/PageHeader';
import { NotificationRow } from '../../components/notifications/NotificationRow';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { SkeletonList } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

const PAGE_SIZE = 20;

export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [skip, setSkip] = useState(0);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const listQuery = useNotificationList({ limit: PAGE_SIZE, skip }, !!user);
  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const unread = listQuery.data?.unread ?? 0;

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
    <>
      <PageHeader
        title="Notifications"
        icon={<Bell className="h-6 w-6" />}
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
            {total > 0 && (
              <div className="mr-1 flex items-center gap-1.5">
                <Badge variant="outline" size="sm" className="tabular-nums">
                  {total} total
                </Badge>
                {unread > 0 && (
                  <Badge size="sm" className="bg-primary/10 text-primary tabular-nums">
                    {unread} unread
                  </Badge>
                )}
              </div>
            )}
            {total > 0 && unread > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => markAllRead.mutate()}
                className="gap-1.5"
              >
                <CheckCheck className="h-4 w-4" />
                Mark all read
              </Button>
            )}
            {total > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmClearOpen(true)}
                className="gap-1.5 text-error hover:border-error/30 hover:bg-error/10 hover:text-error"
              >
                <Trash2 className="h-4 w-4" />
                Clear all
              </Button>
            )}
          </div>
        }
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="mx-auto max-w-6xl space-y-4">
          <ConfirmDialog
            open={confirmClearOpen}
            onOpenChange={setConfirmClearOpen}
            title="Clear all notifications"
            description="This removes every notification from your inbox. This cannot be undone."
            confirmText="Clear all"
            destructive
            onConfirm={clearAll}
          />

          {listQuery.isLoading ? (
            <SkeletonList count={5} className="py-2" />
          ) : listQuery.isError ? (
            <EmptyState
              variant="error"
              size="md"
              title="Couldn't load notifications"
              description="Something went wrong while fetching your notifications."
              action={
                <Button size="sm" onClick={() => listQuery.refetch()} className="gap-2">
                  <RotateCw className="h-4 w-4" /> Retry
                </Button>
              }
              className="py-12"
            />
          ) : items.length === 0 ? (
            <EmptyState
              variant="empty"
              size="md"
              icon={Bell}
              title="You're all caught up"
              description="When something needs your attention — applications, meetings, grades — it'll show up here."
              className="py-14"
            />
          ) : (
            <ul className="space-y-2 sm:space-y-2.5">
              {items.map(item => (
                <li key={item._id}>
                  <NotificationRow item={item} onOpen={openItem} variant="full" />
                </li>
              ))}
            </ul>
          )}

          {total > PAGE_SIZE && (
            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-textSecondary">
                Showing{' '}
                <span className="font-medium text-text">{skip + 1}–{Math.min(skip + PAGE_SIZE, total)}</span>
                {' '}of{' '}
                <span className="font-medium text-text">{total}</span>
              </p>
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <span className="text-xs font-medium tabular-nums text-muted-foreground sm:hidden">
                  Page {page} / {pageCount}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={skip === 0}
                    onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
                    className="gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">Previous</span>
                  </Button>
                  <span className="hidden px-2 text-xs font-medium tabular-nums text-textSecondary sm:inline">
                    {page} / {pageCount}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={skip + PAGE_SIZE >= total}
                    onClick={() => setSkip(skip + PAGE_SIZE)}
                    className="gap-1"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
