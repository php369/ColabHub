import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Loader2, Unlink } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';
import { ConfirmDialog } from '../ui/ConfirmDialog';

/**
 * Google Calendar connect/disconnect — was the standalone SettingsPage, now
 * embedded directly in each role's Meetings page (settings and meetings are
 * the same feature area; there's no reason for a separate destination).
 */
export function CalendarConnectCard() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const calendarStatusQuery = useApiQuery<{ connected: boolean }>(
    queryKeys.settings.calendarStatus(),
    () => api.get('/google-calendar/status'),
    { staleTime: staleTimes.standard }
  );
  const calendarConnected = calendarStatusQuery.data?.connected ?? null;

  useEffect(() => {
    const calendarParam = searchParams.get('calendar');
    if (!calendarParam) return;
    if (calendarParam === 'connected') toast.success('Google Calendar connected');
    if (calendarParam === 'error') toast.error('Failed to connect Google Calendar');
    if (calendarParam === 'denied') toast('Google Calendar connection was cancelled');
    navigate(location.pathname, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connectCalendar = useApiMutation<{ url: string }, void>(
    () => api.get('/google-calendar/connect'),
    {
      onSuccess: (data) => {
        if (data?.url) window.location.href = data.url;
        else toast.error('Failed to start Google Calendar connection');
      },
    }
  );

  const disconnectCalendar = useApiMutation<unknown, void>(
    () => api.delete('/google-calendar/disconnect'),
    { successMessage: 'Google Calendar disconnected', invalidates: [queryKeys.settings.calendarStatus()] }
  );

  return (
    <Card>
      <CardContent className="p-4 md:p-6 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="p-3 bg-cyan-50 text-cyan-600 rounded-xl border border-cyan-100 shrink-0">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Google Calendar</h3>
            <p className="text-sm text-slate-500">
              {calendarConnected === null ? 'Checking status...' : calendarConnected
                ? 'Connected — meetings sync automatically to your calendar.'
                : 'Not connected — reconnect to keep meeting invites and sync working.'}
            </p>
          </div>
        </div>
        {calendarConnected ? (
          <Button variant="outline" className="shrink-0 ml-auto text-red-600 border-red-200 hover:bg-red-50" onClick={() => setConfirmDisconnect(true)}>
            <Unlink className="w-4 h-4 mr-2" /> Disconnect
          </Button>
        ) : (
          <Button className="shrink-0 ml-auto bg-cyan-600 hover:bg-cyan-700 text-white" onClick={() => connectCalendar.mutate()} disabled={connectCalendar.isPending || calendarConnected === null}>
            {connectCalendar.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
            Connect
          </Button>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect Google Calendar?"
        description="Google Calendar is an integral part of the meetings feature — while disconnected, you won't be able to receive or schedule meetings, either with your group or with your faculty mentor, until you reconnect it."
        confirmText="Disconnect"
        destructive
        onConfirm={() => disconnectCalendar.mutate(undefined, { onSettled: () => setConfirmDisconnect(false) })}
      />
    </Card>
  );
}
