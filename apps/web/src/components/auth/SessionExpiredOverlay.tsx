import { useSessionExpired } from '../../stores/authStore';
import { redirectToGoogleLogin } from '../../utils/googleOAuth';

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

  const handleSignInAgain = () => {
    redirectToGoogleLogin({
      returnTo: `${window.location.pathname}${window.location.search}`,
    });
  };

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl p-6 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-full bg-amber-100 flex items-center justify-center">
          <svg className="w-6 h-6 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-2.99L13.73 4.99c-.77-1.33-2.69-1.33-3.46 0L3.34 16.01C2.57 17.33 3.53 19 5.07 19z" />
          </svg>
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">Your session has expired</h2>
          <p className="text-sm text-slate-500">
            Sign in again to continue — anything you were working on stays right here.
          </p>
        </div>
        <button
          onClick={handleSignInAgain}
          className="w-full py-2.5 px-4 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors"
        >
          Sign in again
        </button>
      </div>
    </div>
  );
}
