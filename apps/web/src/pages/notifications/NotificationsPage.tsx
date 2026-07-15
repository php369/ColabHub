import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { apiClient } from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';
import { useNotificationStream } from '../../hooks/useNotificationStream';
import { notificationDeepLink } from '../../utils/notificationLink';
import { Button } from '../../components/ui/Button';

interface NotificationItem {
  _id: string;
  templateKey: string;
  subject?: string;
  body: string;
  readAt?: string;
  createdAt: string;
}

const PAGE_SIZE = 20;

export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [loading, setLoading] = useState(true);

  const fetchPage = useCallback(() => {
    setLoading(true);
    apiClient.get<{ items: NotificationItem[]; total: number }>('/notifications', { limit: PAGE_SIZE, skip })
      .then((res) => {
        setItems(res.data?.items ?? []);
        setTotal(res.data?.total ?? 0);
      })
      .finally(() => setLoading(false));
  }, [skip]);

  useEffect(() => { fetchPage(); }, [fetchPage]);
  useNotificationStream(!!user, () => { if (skip === 0) fetchPage(); });

  const markRead = async (item: NotificationItem) => {
    if (item.readAt) return;
    await apiClient.patch(`/notifications/${item._id}/read`, {});
    setItems((prev) => prev.map((n) => (n._id === item._id ? { ...n, readAt: new Date().toISOString() } : n)));
  };

  const markAllRead = async () => {
    await apiClient.patch('/notifications/read-all', {});
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  };

  const clearAll = async () => {
    if (!window.confirm('Clear all notifications? This cannot be undone.')) return;
    await apiClient.delete('/notifications');
    setItems([]);
    setTotal(0);
    setSkip(0);
  };

  const openItem = (item: NotificationItem) => {
    markRead(item);
    navigate(notificationDeepLink(item.templateKey, user?.role));
  };

  const page = Math.floor(skip / PAGE_SIZE) + 1;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Bell className="w-6 h-6" /> Notifications
        </h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={markAllRead} className="gap-2">
            <CheckCheck className="w-4 h-4" /> Mark all read
          </Button>
          <Button variant="outline" size="sm" onClick={clearAll} className="gap-2 text-rose-600 hover:bg-rose-50">
            <Trash2 className="w-4 h-4" /> Clear all
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-slate-400">No notifications.</div>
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
