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
 * Calendar connection is now also a mandatory onboarding step (before
 * `user.name` is set, so the dashboard is still gated) — this page can mount
 * mid-onboarding via a narrow bypass in AppLayout.tsx. When that's the case,
 * redirect to /dashboard instead of the Meetings page: AppLayout's
 * `needsOnboarding` gate is still true, so the onboarding modal reopens and
 * resumes on the 'calendar' step via its persisted draft — not the Meetings
 * page, which isn't reachable yet.
 *
 * P9A.6: deliberately NOT migrated to useApiQuery/useApiMutation — an OAuth
 * code exchange is a one-shot mutation that must fire exactly once; the
 * pre-existing `hasRun` ref already guards the StrictMode double-invoke case
 * a useMutation-in-useEffect would still need. Only change: invalidate the
 * calendar-status query on success so a Meetings page that was already
 * mounted (e.g. another tab) doesn't show stale "not connected" for the rest
 * of its staleTime window.
 */
/**
 * When the onboarding modal starts the connect flow it opens this route in a
 * named popup (`window.open(url, 'cal_oauth', 'popup')`) instead of a full-page
 * redirect. `window.name` survives the cross-origin bounce through Google, so
 * that name (plus a live `window.opener`) is how we know we're the popup: hand
 * `code`+`state` back to the opener and close — the opener runs the exchange in
 * its own authenticated window. The full-redirect callers (CalendarConnectCard)
 * are unaffected and fall through to the normal path below.
 */
function runningAsOAuthPopup(): boolean {
  try {
    return typeof window !== 'undefined'
      && window.opener != null
      && window.opener !== window
      && window.name === 'cal_oauth';
  } catch {
    return false;
  }
}

export function CalendarCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [status, setStatus] = useState<'working' | 'done'>('working');
  const hasRun = useRef(false);
  const isPopup = runningAsOAuthPopup();

  useEffect(() => {
    if (!isPopup || hasRun.current) return;
    hasRun.current = true;
    try {
      window.opener.postMessage(
        {
          source: 'cal_oauth',
          code: searchParams.get('code'),
          state: searchParams.get('state'),
          error: searchParams.get('error'),
        },
        window.location.origin,
      );
    } catch {
      /* opener gone — the poll in the modal falls back to the idle state */
    }
    window.close();
  }, [isPopup, searchParams]);

  const meetingsPath = user?.role === 'faculty' || user?.role === 'coordinator'
    ? '/dashboard/faculty/meetings'
    : '/dashboard/meetings';
  // Mid-onboarding, `user.name` isn't set yet — the dashboard/Meetings page
  // isn't reachable, so send the browser back to /dashboard and let
  // AppLayout's onboarding gate reopen the modal on the calendar step.
  const returnPath = user?.name ? meetingsPath : '/dashboard';

  useEffect(() => {
    if (isPopup || hasRun.current) return;
    hasRun.current = true;
    let cancelled = false;

    const run = async () => {
      const code = searchParams.get('code');
      const state = searchParams.get('state');
      const error = searchParams.get('error');

      if (error || !code || !state) {
        if (!cancelled) navigate(`${returnPath}?calendar=denied`, { replace: true });
        return;
      }

      try {
        await api.post('/google-calendar/exchange', { code, state });
        if (cancelled) return;
        setStatus('done');
        queryClient.invalidateQueries({ queryKey: queryKeys.settings.calendarStatus() });
        navigate(`${returnPath}?calendar=connected`, { replace: true });
      } catch {
        if (!cancelled) navigate(`${returnPath}?calendar=error`, { replace: true });
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [isPopup, searchParams, navigate, queryClient, returnPath]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="space-y-4 text-center">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-textSecondary">
          {isPopup
            ? 'You can close this window.'
            : status === 'working'
              ? 'Connecting your Google Calendar…'
              : 'Redirecting…'}
        </p>
      </div>
    </div>
  );
}
