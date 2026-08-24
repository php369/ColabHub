import { GOOGLE_CLIENT_ID, GOOGLE_REDIRECT_URI, ROUTES } from './constants';
import { sessionAuthority } from '../lib/sessionAuthority';

/**
 * Shared Google OAuth redirect builder (P9A.2) — previously duplicated
 * inline in LoginPage.tsx; now also used by SessionExpiredOverlay so a
 * background-triggered re-auth lands the user back on the same route
 * ("idle → re-auth → same page" per the 9A.2 verify criteria).
 */

export const AUTH_RETURN_TO_KEY = 'auth_return_to';
export const AUTH_RESUME_KEY = 'auth_is_resume';

export function redirectToGoogleLogin(options: { rememberMe?: boolean; returnTo?: string; isResume?: boolean } = {}): void {
  if (!GOOGLE_CLIENT_ID) {
    console.error('Google Client ID is not configured');
    return;
  }

  const rememberMe = options.rememberMe ?? true;
  const state = Math.random().toString(36).substring(2, 15);

  const oauthParams: Record<string, string> = {
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    state,
    include_granted_scopes: 'true',
    // 'select_account' lets the user pick an account; never 'consent' — that
    // forces password/2FA re-auth every time.
    prompt: 'select_account',
  };

  const knownEmail = sessionAuthority.getLoginHint();
  if (knownEmail) {
    oauthParams.login_hint = knownEmail;
    delete oauthParams.prompt;
  }

  sessionStorage.setItem('oauth_state', state);
  sessionStorage.setItem('remember_me', String(rememberMe));

  if (options.returnTo && options.returnTo.startsWith(ROUTES.DASHBOARD)) {
    sessionStorage.setItem(AUTH_RETURN_TO_KEY, options.returnTo);
  } else {
    sessionStorage.removeItem(AUTH_RETURN_TO_KEY);
  }

  if (options.isResume) {
    sessionStorage.setItem(AUTH_RESUME_KEY, 'true');
  } else {
    sessionStorage.removeItem(AUTH_RESUME_KEY);
  }

  const params = new URLSearchParams(oauthParams);
  window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

/** Read-and-clear the route to return to after login (falls back to null,
 *  meaning "use the default dashboard route"). */
export function consumeReturnTo(): string | null {
  const value = sessionStorage.getItem(AUTH_RETURN_TO_KEY);
  sessionStorage.removeItem(AUTH_RETURN_TO_KEY);
  return value && value.startsWith(ROUTES.DASHBOARD) ? value : null;
}

/** Read-and-clear whether this login was a "Resume session" click from the
 *  inactivity overlay, as opposed to a fresh sign-in from the login page. */
export function consumeIsResume(): boolean {
  const value = sessionStorage.getItem(AUTH_RESUME_KEY);
  sessionStorage.removeItem(AUTH_RESUME_KEY);
  return value === 'true';
}
