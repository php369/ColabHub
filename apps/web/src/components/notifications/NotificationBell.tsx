import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Inbox, ArrowUpRight, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotificationStream } from '../../hooks/useNotificationStream';
import {
  NotificationItem,
  useNotificationList,
  useInvalidateNotifications,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
} from '../../hooks/api/useNotifications';
import { notificationDeepLink } from '../../utils/notificationLink';
import { NotificationRow } from './NotificationRow';
import { SkeletonList } from '../ui/skeletons';
import { TOUCH_TARGET_CLASS } from '../ui/responsive';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { cn } from '../../utils/cn';

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const listQuery = useNotificationList({ limit: 15 }, !!user);
  const items = listQuery.data?.items ?? [];
  const unread = listQuery.data?.unread ?? 0;

  const invalidateNotifications = useInvalidateNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  useNotificationStream(!!user, invalidateNotifications);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') invalidateNotifications();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [invalidateNotifications]);

  const openItem = (item: NotificationItem) => {
    if (!item.readAt) markRead.mutate(item._id);
    setOpen(false);
    navigate(notificationDeepLink(item.templateKey, user?.role));
  };

  if (!user) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'relative flex items-center justify-center rounded-full',
            'text-textSecondary transition-colors duration-200',
            'hover:bg-black/5 hover:text-text dark:hover:bg-white/10',
            'data-[state=open]:bg-primary/10 data-[state=open]:text-primary',
            TOUCH_TARGET_CLASS
          )}
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        >
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-error px-1 text-[10px] font-bold leading-none text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={10}
        collisionPadding={{ top: 64, right: 12, bottom: 12, left: 12 }}
        className={cn(
          'z-50 flex flex-col overflow-hidden rounded-lg border-border bg-surface p-0 text-text shadow-[0_20px_48px_-16px_oklch(0%_0_0/0.22)]',
          'w-[min(calc(100vw-1.5rem),22rem)] sm:w-[min(calc(100vw-2rem),24rem)]',
          'h-[min(32rem,calc(100dvh-4.5rem))]'
        )}
        onOpenAutoFocus={e => e.preventDefault()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <p className="font-heading text-base font-bold tracking-tight text-text">
              Notifications
            </p>
            <p className="mt-0.5 text-xs text-textSecondary">
              {unread > 0 ? `${unread} unread` : 'You\'re all caught up'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                className="hidden items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10 sm:flex"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={cn(
                'flex items-center justify-center rounded-full text-textSecondary hover:bg-black/5 hover:text-text dark:hover:bg-white/10 sm:hidden',
                TOUCH_TARGET_CLASS
              )}
              aria-label="Close notifications"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {unread > 0 && (
          <div className="border-b border-border px-4 py-2 sm:hidden">
            <button
              type="button"
              onClick={() => markAllRead.mutate()}
              className="flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all as read
            </button>
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2">
          {listQuery.isLoading ? (
            <SkeletonList count={3} className="px-1 py-2" />
          ) : items.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-surfaceAlt text-textSecondary">
                <Inbox className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-text">Nothing here yet</p>
              <p className="mt-1 max-w-[200px] text-xs leading-relaxed text-textSecondary">
                Updates about applications, deadlines, and grades will show up here.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {items.map(item => (
                <li key={item._id}>
                  <NotificationRow item={item} onOpen={openItem} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-border bg-surfaceAlt/30 px-4 py-2.5">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate('/dashboard/notifications');
            }}
            className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-textSecondary transition-colors hover:text-primary"
          >
            View all notifications
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
