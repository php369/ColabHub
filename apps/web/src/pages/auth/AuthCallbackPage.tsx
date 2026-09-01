import { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAuthStore } from '../../stores/authStore';
import { LoginLayout } from '../../components/auth/LoginLayout';
import { UnauthorizedCharacter3D } from '../../components/auth/UnauthorizedCharacter3D';
import { ROUTES } from '../../utils/constants';
import { consumeReturnTo, consumeIsResume } from '../../utils/googleOAuth';
import { ContactLink } from '../../components/ui/ContactLink';
import { CheckCircle2, RefreshCw, Mail, Home, WifiOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';

interface AuthError {
  message: string;
  guidance?: string;
  code?: string;
  details?: any;
}

type AuthState = 'authenticating' | 'success' | 'error';

export function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useAuth();
  const [authState, setAuthState] = useState<AuthState>('authenticating');
  const [error, setError] = useState<AuthError | null>(null);
  const hasProcessed = useRef(false);

  useEffect(() => {
    // Prevent double execution in React StrictMode
    if (hasProcessed.current) return;
    hasProcessed.current = true;

    const handleCallback = async () => {
      const code = searchParams.get('code');
      const state = searchParams.get('state');
      const urlError = searchParams.get('error');

      if (urlError) {
        setAuthState('error');
        setError({
          message: 'Oops... You are not authorized to access this portal',
          guidance: 'Authentication was cancelled or failed. Please try signing in again with your official institutional account.',
          code: 'AUTH_CANCELLED'
        });
        return;
      }

      if (!code) {
        setAuthState('error');
        setError({
          message: 'Oops... You are not authorized to access this portal',
          guidance: 'No authorization code was received. Please return to the sign-in page and try again.',
          code: 'NO_CODE'
        });
        return;
      }

      try {
        await login({ code, state: state || undefined });

        // Only surface this after a "Resume session" click from the inactivity
        // overlay — a fresh sign-in has nothing to "welcome back" to yet.
        if (consumeIsResume()) {
          toast.info('Welcome back — your progress was saved.');
        }

        const returnTo = consumeReturnTo();
        const signedIn = useAuthStore.getState().user;
        const locked = signedIn?.accessState === 'cancelled' || signedIn?.accessState === 'suspended-non-payment';
        let dest = returnTo || ROUTES.DASHBOARD;
        if (locked && signedIn?.role === 'institute-admin' && signedIn.billingDeskOpen) {
          dest = '/billing';
        } else if (locked && signedIn?.exportGrantActive) {
          dest = '/dashboard/admin/control/exports';
        }

        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduceMotion) {
          navigate(dest, { replace: true });
        } else {
          setAuthState('success');
          setTimeout(() => {
            navigate(dest, { replace: true });
          }, 2000);
        }

      } catch (err) {
        console.error('Login failed:', err);
        setAuthState('error');

        // Parse error response to extract user-friendly messages
        let errorMessage = 'Oops... You are not authorized to access this portal';
        let guidance: string | undefined;
        let code: string | undefined;
        let details: any;

        // A pure network failure (request never reached the server — the
        // authorization code is still unused) is not an authorization problem.
        // Most common cause: DNS hasn't reconnected yet right after the device
        // wakes from sleep. Surface this honestly instead of the "not
        // authorized" messaging, which reads as if the account was rejected.
        const isNetworkFailure = err instanceof Error
          && (err.message.includes('Failed to fetch') || err.message.includes('NetworkError') || err.message.includes('network'));

        if (isNetworkFailure) {
          errorMessage = 'Connection problem';
          guidance = 'We couldn\'t reach the server — this usually happens right after your device wakes up and the network is still reconnecting. Please check your connection and try again.';
          code = 'NETWORK_ERROR';
        } else if (err instanceof Error) {
          // apiClient (utils/api.ts) attaches the structured fields straight onto the Error.
          const apiErr = err as Error & { code?: string; guidance?: string; details?: unknown };
          if (apiErr.code || apiErr.guidance) {
            code = apiErr.code;
            guidance = apiErr.guidance;
            details = apiErr.details;
          } else {
            // Legacy path: a few callers still throw `new Error(JSON.stringify(responseBody))`.
            try {
              const errorData = JSON.parse(err.message);
              if (errorData.error) {
                guidance = errorData.error.guidance;
                code = errorData.error.code;
                details = errorData.error.details;
              }
            } catch {
              // Not JSON and no structured fields — fall through to the generic messaging.
            }
          }
        }

        setError({
          message: errorMessage,
          guidance,
          code,
          details
        });
      }
    };

    handleCallback();
  }, [searchParams, login, navigate]);

  return (
    <LoginLayout>
      <div className="relative z-10 w-full max-w-xl mx-auto min-h-[480px] flex items-center justify-center p-4">
        <AnimatePresence mode="wait">
          {authState === 'authenticating' && (
            <motion.div
              key="authenticating"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.3 }}
              className="text-center space-y-8"
            >
              <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                <div className="absolute inset-0 rounded-full bg-primary/10 blur-xl animate-pulse" />
                <svg
                  className="absolute inset-0 h-full w-full -rotate-90 animate-spin [animation-duration:1500ms]"
                  viewBox="0 0 96 96"
                  fill="none"
                >
                  <circle cx="48" cy="48" r="40" strokeWidth="3.5" className="stroke-border/60" />
                  <circle cx="48" cy="48" r="40" strokeWidth="3.5" strokeLinecap="round" className="stroke-primary animate-loader-dash" />
                </svg>
                <img src="/branding/ColabHub-Favicon.svg" alt="ColabHub" className="w-11 h-11 object-contain" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-semibold text-text">Verifying Credentials</h2>
                <p className="text-textSecondary">Please wait while we securely sign you in...</p>
              </div>
            </motion.div>
          )}

          {authState === 'success' && (
            <motion.div
              key="success"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.4 }}
              className="text-center space-y-8"
            >
              <div className="relative w-24 h-24 mx-auto bg-success/10 rounded-full flex items-center justify-center">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                >
                  <CheckCircle2 className="w-12 h-12 text-success" />
                </motion.div>
                <motion.div
                  className="absolute inset-0 rounded-full border-2 border-success opacity-20"
                  initial={{ scale: 0.8 }}
                  animate={{ scale: 1.2, opacity: 0 }}
                  transition={{ repeat: Infinity, duration: 1.5 }}
                />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-text">Just a moment!</h2>
                <p className="text-textSecondary">Successfully authenticated. Redirecting to dashboard...</p>
              </div>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: "100%" }}
                transition={{ duration: 2 }}
                className="h-1 bg-success/15 rounded-full overflow-hidden max-w-[200px] mx-auto"
              >
                <div className="h-full bg-success w-full origin-left" />
              </motion.div>
            </motion.div>
          )}

          {authState === 'error' && error && (() => {
            const isInReview = error.code === 'ONBOARDING_IN_REVIEW';
            return (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: 15, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-sm mx-auto text-center space-y-6"
            >
              {error.code === 'NETWORK_ERROR' ? (
                <div className="w-16 h-16 mx-auto rounded-full bg-warning/10 flex items-center justify-center">
                  <WifiOff className="w-7 h-7 text-warning" />
                </div>
              ) : isInReview ? (
                <div className="w-16 h-16 mx-auto rounded-full bg-warning/10 flex items-center justify-center">
                  <Mail className="w-7 h-7 text-warning" />
                </div>
              ) : (
                <UnauthorizedCharacter3D />
              )}

              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-text tracking-tight">
                  {error.code === 'NETWORK_ERROR'
                    ? 'Connection problem'
                    : isInReview
                      ? 'Your request is in review'
                      : 'Not authorized'}
                </h2>
                <p className="text-textSecondary text-sm leading-relaxed">
                  {error.guidance
                    || (isInReview
                      ? "Your onboarding request is being reviewed. You'll get a payment link by email once it's approved; sign in here after payment to finish setup."
                      : 'Your account isn\'t on the authorized list for this portal.')}
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                {isInReview ? (
                  <button
                    onClick={() => window.location.href = ROUTES.LANDING_PAGE}
                    className="flex items-center justify-center gap-2 h-11 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold transition-colors duration-200 text-sm"
                  >
                    <Home className="w-4 h-4" />
                    Back to home
                  </button>
                ) : (
                  <button
                    onClick={() => navigate(ROUTES.LOGIN, { replace: true })}
                    className="flex items-center justify-center gap-2 h-11 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold transition-colors duration-200 text-sm"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Try again
                  </button>
                )}
                <ContactLink className="flex w-full items-center justify-center gap-2 h-11 bg-surface hover:bg-surfaceAlt text-text rounded-lg font-semibold transition-colors duration-200 border border-border text-sm">
                  <Mail className="w-4 h-4 text-primary" />
                  Contact support
                </ContactLink>
              </div>

              {!isInReview && (
                <button
                  onClick={() => window.location.href = ROUTES.LANDING_PAGE}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-textSecondary hover:text-text transition-colors"
                >
                  <Home className="w-3.5 h-3.5" />
                  Back to home
                </button>
              )}
            </motion.div>
            );
          })()}
        </AnimatePresence>
      </div>
    </LoginLayout>
  );
}
