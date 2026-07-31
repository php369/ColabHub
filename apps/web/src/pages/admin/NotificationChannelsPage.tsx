import { useEffect, useState } from 'react';
import { Bell, Save, Loader2, Mail } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { EmptyState } from '../../components/ui/EmptyState';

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
  const channelsQuery = useApiQuery<{ channels: Record<string, ChannelRule> }>(
    queryKeys.admin.notificationChannels(),
    () => api.get('/admin/notification-channels'),
    { staleTime: staleTimes.config }
  );
  const volumeQuery = useApiQuery<EmailVolume>(
    queryKeys.admin.emailVolume(),
    () => api.get('/admin/email-volume'),
    { staleTime: staleTimes.standard }
  );
  const volume = volumeQuery.data ?? null;
  const loading = channelsQuery.isLoading;

  const [channels, setChannels] = useState<Record<string, ChannelRule>>({});
  const [dirty, setDirty] = useState(false);

  // Seed local editable state from the query once loaded — but never while
  // dirty, so a background refetch can't clobber in-progress edits.
  useEffect(() => {
    if (channelsQuery.data && !dirty) {
      setChannels(channelsQuery.data.channels ?? {});
    }
  }, [channelsQuery.data, dirty]);

  const toggle = (key: string, channel: 'inApp' | 'email') => {
    setChannels((prev) => ({ ...prev, [key]: { ...prev[key], [channel]: !prev[key][channel] } }));
    setDirty(true);
  };

  const setEmailMode = (key: string, emailMode: 'immediate' | 'digest') => {
    setChannels((prev) => ({ ...prev, [key]: { ...prev[key], emailMode } }));
    setDirty(true);
  };

  const saveMutation = useApiMutation<{ channels: Record<string, ChannelRule> }, Record<string, ChannelRule>>(
    (payload) => api.put('/admin/notification-channels', { channels: payload }),
    {
      successMessage: 'Notification channel matrix saved',
      invalidates: [queryKeys.admin.notificationChannels()],
      onSuccess: (data) => {
        setChannels(data?.channels ?? channels);
        setDirty(false);
      },
    }
  );
  const save = () => saveMutation.mutate(channels);
  const saving = saveMutation.isPending;

  const keys = Object.keys(channels).sort();

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text flex items-center gap-2">
            <Bell className="w-6 h-6" /> Notification Rules
          </h1>
          <p className="text-textSecondary text-sm mt-1">
            Per-event in-app / email delivery (D19). Unchecking a box always suppresses that
            channel for the event, even if the feature that fires it normally sends both.
          </p>
        </div>
        <Button onClick={save} disabled={!dirty || saving} className="gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
        </Button>
      </div>

      {volume && (
        <div className="rounded-xl border border-border bg-surface p-4 flex items-center gap-4">
          <div className="p-2.5 rounded-lg bg-warning/10">
            <Mail className="w-5 h-5 text-warning" />
          </div>
          <div>
            <div className="text-xl font-black text-text">{volume.currentMonth.toLocaleString()}</div>
            <div className="text-xs font-bold text-textSecondary uppercase tracking-wider">Emails sent this month (Resend quota watch)</div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-textSecondary">Loading...</div>
      ) : channelsQuery.isError ? (
        <EmptyState
          variant="error"
          title="Couldn't load the channel matrix"
          description="Something went wrong while fetching notification channel settings."
          action={<Button onClick={() => channelsQuery.refetch()}>Retry</Button>}
        />
      ) : (
        <div className="rounded-xl border border-border bg-surface overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surfaceAlt">
              <tr className="text-left text-textSecondary text-xs uppercase">
                <th className="py-2 px-4">Event</th>
                <th className="py-2 px-4 text-center w-20">In-App</th>
                <th className="py-2 px-4 text-center w-20">Email</th>
                <th className="py-2 px-4 text-center w-32">Email Mode</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key} className="border-t border-border">
                  <td className="py-2 px-4 font-mono text-xs text-text">{key}</td>
                  <td className="py-2 px-4 text-center">
                    <div className="flex justify-center">
                      <Checkbox checked={channels[key].inApp} onCheckedChange={() => toggle(key, 'inApp')} />
                    </div>
                  </td>
                  <td className="py-2 px-4 text-center">
                    <div className="flex justify-center">
                      <Checkbox checked={channels[key].email} onCheckedChange={() => toggle(key, 'email')} />
                    </div>
                  </td>
                  <td className="py-2 px-4 text-center">
                    <div className="flex justify-center">
                      <Select
                        value={channels[key].emailMode ?? 'immediate'}
                        onValueChange={(val) => setEmailMode(key, val as 'immediate' | 'digest')}
                        disabled={!channels[key].email}
                      >
                        <SelectTrigger className="w-[125px] h-8 text-xs bg-surface">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="immediate">Immediate</SelectItem>
                          <SelectItem value="digest">Daily digest</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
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
