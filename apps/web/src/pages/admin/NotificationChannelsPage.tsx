import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Bell, Save, Loader2, Mail } from 'lucide-react';
import { api } from '../../utils/api';
import { Button } from '../../components/ui/Button';

/**
 * D19 per-event-type notification channel matrix (P8). One row per
 * registered template key — sendNotification() treats this as a constraint
 * on top of whatever channels a call site requests (never a widening
 * override), so unchecking a box here is guaranteed to suppress that
 * channel even for templates that hardcode `channels: ['in-app','email']`.
 * Email can also be routed to the once-daily digest instead of sending
 * immediately.
 */

type ChannelRule = { inApp: boolean; email: boolean; emailMode?: 'immediate' | 'digest' };

interface EmailVolume {
  monthly: Array<{ month: string; count: number }>;
  currentMonth: number;
}

export function NotificationChannelsPage() {
  const [channels, setChannels] = useState<Record<string, ChannelRule>>({});
  const [volume, setVolume] = useState<EmailVolume | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get<{ channels: Record<string, ChannelRule> }>('/admin/notification-channels'),
      api.get<EmailVolume>('/admin/email-volume'),
    ])
      .then(([channelsRes, volumeRes]) => {
        setChannels(channelsRes.data?.channels ?? {});
        setVolume(volumeRes.data ?? null);
      })
      .catch((e) => toast.error(e.message || 'Failed to load channel matrix'))
      .finally(() => setLoading(false));
  }, []);

  const toggle = (key: string, channel: 'inApp' | 'email') => {
    setChannels((prev) => ({ ...prev, [key]: { ...prev[key], [channel]: !prev[key][channel] } }));
    setDirty(true);
  };

  const setEmailMode = (key: string, emailMode: 'immediate' | 'digest') => {
    setChannels((prev) => ({ ...prev, [key]: { ...prev[key], emailMode } }));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put<{ channels: Record<string, ChannelRule> }>('/admin/notification-channels', { channels });
      if (res.success) {
        setChannels(res.data?.channels ?? channels);
        setDirty(false);
        toast.success('Notification channel matrix saved');
      } else {
        toast.error(res.error?.message || 'Save failed');
      }
    } catch (e: any) {
      toast.error(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const keys = Object.keys(channels).sort();

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Bell className="w-6 h-6" /> Notification Channels
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Per-event in-app / email delivery (D19). Unchecking a box always suppresses that
            channel for the event, even if the feature that fires it normally sends both.
          </p>
        </div>
        <Button onClick={save} disabled={!dirty || saving} className="gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
        </Button>
      </div>

      {volume && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center gap-4">
          <div className="p-2.5 rounded-lg bg-amber-50">
            <Mail className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <div className="text-xl font-black text-slate-800">{volume.currentMonth.toLocaleString()}</div>
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Emails sent this month (Resend quota watch)</div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-slate-400">Loading...</div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr className="text-left text-slate-400 text-xs uppercase">
                <th className="py-2 px-4">Event</th>
                <th className="py-2 px-4 text-center w-20">In-App</th>
                <th className="py-2 px-4 text-center w-20">Email</th>
                <th className="py-2 px-4 text-center w-32">Email Mode</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key} className="border-t border-slate-100">
                  <td className="py-2 px-4 font-mono text-xs text-slate-700">{key}</td>
                  <td className="py-2 px-4 text-center">
                    <input type="checkbox" checked={channels[key].inApp} onChange={() => toggle(key, 'inApp')} className="w-4 h-4" />
                  </td>
                  <td className="py-2 px-4 text-center">
                    <input type="checkbox" checked={channels[key].email} onChange={() => toggle(key, 'email')} className="w-4 h-4" />
                  </td>
                  <td className="py-2 px-4 text-center">
                    <select
                      value={channels[key].emailMode ?? 'immediate'}
                      onChange={(e) => setEmailMode(key, e.target.value as 'immediate' | 'digest')}
                      disabled={!channels[key].email}
                      className="text-xs rounded-lg border border-slate-200 bg-white px-2 py-1 disabled:opacity-40"
                    >
                      <option value="immediate">Immediate</option>
                      <option value="digest">Daily digest</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
