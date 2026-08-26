import { useSessionExpired } from '../../stores/authStore';
import { redirectToGoogleLogin } from '../../utils/googleOAuth';
import { Button } from '../ui/Button';

/**
 * P9A.2 (O3): rendered when a background silent refresh definitively fails
 * (refresh token itself invalid/expired) while the user is active on a page.
 * The route tree stays mounted underneath — no forced `navigate()` — so any
 * form on the page keeps its in-progress input for as long as the tab stays
 * open; sessionStorage-backed drafts (useDraftForm) additionally survive the
 * page reload that re-authenticating via Google necessarily causes, landing
 * the user back on the same route (see utils/googleOAuth's returnTo).
 */
export function SessionExpiredOverlay() {
  const sessionExpired = useSessionExpired();

  if (!sessionExpired) return null;

  const handleResumeSession = () => {
    redirectToGoogleLogin({
      returnTo: `${window.location.pathname}${window.location.search}`,
      isResume: true,
    });
  };

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm space-y-4 rounded-lg border border-border bg-surface p-6 text-center shadow-[0_16px_48px_-24px_oklch(18%_0.02_260/0.35)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-warning/10">
          <svg className="h-6 w-6 text-warning" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-2.99L13.73 4.99c-.77-1.33-2.69-1.33-3.46 0L3.34 16.01C2.57 17.33 3.53 19 5.07 19z" />
          </svg>
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-text">Session paused due to inactivity</h2>
          <p className="text-sm text-textSecondary">
            Click below to resume.
          </p>
        </div>
        <Button className="w-full" onClick={handleResumeSession}>
          Resume session
        </Button>
      </div>
    </div>
  );
}
