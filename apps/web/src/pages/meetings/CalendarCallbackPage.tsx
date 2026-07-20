import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { api } from '../../utils/api';
import { queryKeys } from '../../lib/queryKeys';
import { useAuth } from '../../contexts/AuthContext';

/**
 * Google redirects the browser here after Calendar consent (P4, item 26).
 * Mirrors AuthCallbackPage.tsx's shape: read code/state from the URL, then
 * make an authenticated call to the backend to complete the exchange.
 *
 * Calendar connect lives inside each role's Meetings page (no standalone
 * Settings page), and this callback route now lives under /dashboard/meetings
 * too (/dashboard/meetings/settings/calendar/callback) — it hands back to
 * /meetings or /faculty/meetings depending on role once the exchange
 * completes.
 *
 * P9A.6: deliberately NOT migrated to useApiQuery/useApiMutation — an OAuth
 * code exchange is a one-shot mutation that must fire exactly once; the
 * pre-existing `hasRun` ref already guards the StrictMode double-invoke case
 * a useMutation-in-useEffect would still need. Only change: invalidate the
 * calendar-status query on success so a Meetings page that was already
 * mounted (e.g. another tab) doesn't show stale "not connected" for the rest
 * of its staleTime window.
 */
export function CalendarCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [status, setStatus] = useState<'working' | 'done'>('working');
  const hasRun = useRef(false);

  const meetingsPath = user?.role === 'faculty' || user?.role === 'coordinator'
    ? '/dashboard/faculty/meetings'
    : '/dashboard/meetings';

  useEffect(() => {
    if (hasRun.current) return;
    hasRun.current = true;

    const run = async () => {
      const code = searchParams.get('code');
      const state = searchParams.get('state');
      const error = searchParams.get('error');

      if (error || !code || !state) {
        navigate(`${meetingsPath}?calendar=denied`, { replace: true });
        return;
      }

      try {
        await api.post('/google-calendar/exchange', { code, state });
        setStatus('done');
        queryClient.invalidateQueries({ queryKey: queryKeys.settings.calendarStatus() });
        navigate(`${meetingsPath}?calendar=connected`, { replace: true });
      } catch {
        navigate(`${meetingsPath}?calendar=error`, { replace: true });
      }
    };

    run();
  }, [searchParams, navigate, queryClient, meetingsPath]);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center space-y-4">
        <Loader2 className="w-8 h-8 animate-spin mx-auto text-cyan-600" />
        <p className="text-slate-500">{status === 'working' ? 'Connecting your Google Calendar...' : 'Redirecting...'}</p>
      </div>
    </div>
  );
}
