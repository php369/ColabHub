import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { apiClient } from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';
import { useNotificationStream } from '../../hooks/useNotificationStream';
import { notificationDeepLink } from '../../utils/notificationLink';

interface NotificationItem {
  _id: string;
  templateKey: string;
  subject?: string;
  body: string;
  readAt?: string;
  createdAt: string;
}

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/**
 * Header bell + unread badge + dropdown (recent ~15) — D23. Realtime via
 * useNotificationStream (SSE nudge -> refetch); also polls-on-focus as a
 * belt-and-suspenders backstop for tabs backgrounded through a stream drop.
 */
export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const refetch = useCallback(() => {
    if (!user) return;
    setLoading(true);
    apiClient.get<{ items: NotificationItem[]; unread: number }>('/notifications', { limit: 15 })
      .then((res) => {
        setItems(res.data?.items ?? []);
        setUnread(res.data?.unread ?? 0);
      })
      .finally(() => setLoading(false));
  }, [user]);

  useEffect(() => { refetch(); }, [refetch]);
  useNotificationStream(!!user, refetch);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refetch(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refetch]);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  const markRead = async (id: string) => {
    await apiClient.patch(`/notifications/${id}/read`, {});
    setItems((prev) => prev.map((n) => (n._id === id ? { ...n, readAt: new Date().toISOString() } : n)));
    setUnread((prev) => Math.max(0, prev - 1));
  };

  const markAllRead = async () => {
    await apiClient.patch('/notifications/read-all', {});
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    setUnread(0);
  };

  const openItem = (item: NotificationItem) => {
    if (!item.readAt) markRead(item._id);
    setOpen(false);
    navigate(notificationDeepLink(item.templateKey, user?.role));
  };

  if (!user) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative p-2.5 rounded-full bg-white/80 backdrop-blur-md border border-slate-200/60 shadow-sm hover:bg-white transition-colors"
        aria-label="Notifications"
      >
        <Bell className="w-5 h-5 text-slate-600" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-h-[28rem] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl z-50 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="font-bold text-slate-800 text-sm">Notifications</span>
            {unread > 0 && (
              <button onClick={markAllRead} className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1">
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">No notifications yet.</div>
            ) : (
              items.map((item) => (
                <button
                  key={item._id}
                  onClick={() => openItem(item)}
                  className={`w-full text-left px-4 py-3 border-b border-slate-50 hover:bg-slate-50 transition-colors ${!item.readAt ? 'bg-blue-50/50' : ''}`}
                >
                  <div className="flex items-start gap-2">
                    {!item.readAt && <span className="w-2 h-2 mt-1.5 rounded-full bg-blue-500 flex-shrink-0" />}
                    <div className={item.readAt ? 'ml-4' : ''}>
                      <div className="text-sm font-semibold text-slate-800 line-clamp-1">{item.subject || item.templateKey}</div>
                      <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">{item.body}</div>
                      <div className="text-[10px] text-slate-400 mt-1">{timeAgo(item.createdAt)}</div>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          <button
            onClick={() => { setOpen(false); navigate('/dashboard/notifications'); }}
            className="px-4 py-2.5 text-center text-xs font-bold text-slate-500 hover:bg-slate-50 border-t border-slate-100"
          >
            View all notifications
          </button>
        </div>
      )}
    </div>
  );
}
