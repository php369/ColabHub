import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, CheckCheck, Clock, ArrowRight, Inbox, ChevronRight, X, Sparkles } from 'lucide-react';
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
import { SkeletonList } from '../ui/skeletons';
import { TOUCH_TARGET_CLASS } from '../ui/responsive';

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * Responsive Header Bell + Realtime Notification Popover Card
 * Fully opaque solid card, floating over page content on both desktop and mobile
 * without hiding or dimming the background page content.
 */
export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  const openItem = (item: NotificationItem) => {
    if (!item.readAt) markRead.mutate(item._id);
    setOpen(false);
    navigate(notificationDeepLink(item.templateKey, user?.role));
  };

  if (!user) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`relative flex items-center justify-center rounded-full bg-surface border border-border shadow-sm hover:bg-black/5 dark:hover:bg-white/10 transition-all focus:outline-none focus:ring-2 focus:ring-primary/20 active:scale-95 ${TOUCH_TARGET_CLASS}`}
        aria-label="Notifications"
      >
        <Bell className="w-5 h-5 text-textSecondary" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center shadow-md animate-pulse">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-3 w-auto sm:w-[420px] md:w-[450px] max-h-[85vh] sm:max-h-[34rem] z-50 flex flex-col text-text"
          >
            {/* Caret anchoring the panel back to the bell trigger above it —
                desktop only: the mobile layout is a full-width sheet with no
                single anchor point to connect to. */}
            <div className="hidden sm:block absolute -top-[5px] right-5 w-3 h-3 bg-surface border-l border-t border-border rotate-45" />

            <div
              className="relative flex-1 min-h-0 overflow-hidden rounded-lg border border-border bg-surface flex flex-col"
              style={{ boxShadow: '0 20px 40px -8px oklch(0% 0 0 / 0.18), 0 8px 16px -4px oklch(0% 0 0 / 0.12)' }}
            >
            {/* Header - single surface background, bottom border separates it from the list */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-border bg-surface">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                  <Bell className="w-4 h-4" />
                </div>
                <span className="font-bold text-text text-base">Notifications</span>
                {unread > 0 ? (
                  <span className="px-2 py-0.5 text-xs font-bold bg-primary/10 text-primary rounded-full">
                    {unread} new
                  </span>
                ) : (
                  <span className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-success/10 text-success rounded-full border border-success/20">
                    <Sparkles className="w-3 h-3" /> All read
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {unread > 0 && (
                  <button
                    onClick={() => markAllRead.mutate()}
                    className="text-xs font-semibold text-primary hover:text-primary/80 transition-colors flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-primary/5 active:scale-95"
                  >
                    <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                  </button>
                )}
                <button
                  onClick={() => setOpen(false)}
                  className={`flex items-center justify-center text-textSecondary hover:text-text rounded-lg hover:bg-black/5 dark:hover:bg-white/10 sm:hidden ${TOUCH_TARGET_CLASS}`}
                  aria-label="Close notifications"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Notification List Container */}
            <div className="flex-1 overflow-y-auto divide-y divide-border bg-surface">
              {listQuery.isLoading ? (
                <SkeletonList count={3} className="p-4" />
              ) : items.length === 0 ? (
                <div className="py-12 px-6 text-center flex flex-col items-center justify-center bg-surface">
                  <div className="w-12 h-12 rounded-full bg-surfaceAlt flex items-center justify-center text-textSecondary mb-3">
                    <Inbox className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-text">No notifications yet</p>
                  <p className="text-xs text-textSecondary mt-1 max-w-[220px]">
                    We'll notify you here when updates, requests, or evaluations arrive.
                  </p>
                </div>
              ) : (
                items.map((item) => {
                  const isUnread = !item.readAt;
                  return (
                    <button
                      key={item._id}
                      onClick={() => openItem(item)}
                      className={`w-full text-left px-4 py-3.5 transition-all duration-150 relative group flex items-start justify-between gap-3 ${
                        isUnread
                          ? 'bg-primary/5 hover:bg-primary/10 font-medium'
                          : 'bg-surface hover:bg-surfaceAlt'
                      }`}
                    >
                      {/* Unread Left Border Bar */}
                      {isUnread && (
                        <span className="absolute left-0 top-0 bottom-0 w-1 bg-primary rounded-r-full" />
                      )}

                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {/* Indicator dot */}
                        <div className="mt-1 flex-shrink-0">
                          {isUnread ? (
                            <span className="w-2.5 h-2.5 rounded-full bg-primary inline-block shadow-sm shadow-primary/30" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-textSecondary inline-block opacity-40" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className={`text-sm leading-snug ${isUnread ? 'font-bold text-text' : 'font-semibold text-text/80'} line-clamp-2`}>
                            {item.subject || item.templateKey}
                          </div>
                          <div className="text-xs text-textSecondary line-clamp-3 mt-1 leading-relaxed">
                            {item.body}
                          </div>
                          <div className="flex items-center gap-1 text-[11px] text-textSecondary mt-1.5">
                            <Clock className="w-3 h-3 text-textSecondary" />
                            <span>{timeAgo(item.createdAt)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Chevron right indicator on hover */}
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 self-center text-textSecondary">
                        <ChevronRight className="w-4 h-4" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer - plain text link, not a nested button-in-a-box */}
            <div className="py-2.5 border-t border-border bg-surface">
              <button
                onClick={() => {
                  setOpen(false);
                  navigate('/dashboard/notifications');
                }}
                className="w-full text-center text-xs font-bold text-textSecondary hover:text-primary transition-colors flex items-center justify-center gap-1.5"
              >
                <span>View all notifications</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
