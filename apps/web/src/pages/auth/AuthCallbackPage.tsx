import { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { LoginLayout } from '../../components/auth/LoginLayout';
import { UnauthorizedCharacter3D } from '../../components/auth/UnauthorizedCharacter3D';
import { ROUTES } from '../../utils/constants';
import { consumeReturnTo } from '../../utils/googleOAuth';
import { CheckCircle2, AlertCircle, ArrowRight, RefreshCw, Mail, Home } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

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

        // Show success state for 2 seconds before redirecting
        setAuthState('success');

        const returnTo = consumeReturnTo();
        setTimeout(() => {
          navigate(returnTo || ROUTES.DASHBOARD, { replace: true });
        }, 2000);

      } catch (err) {
        console.error('Login failed:', err);
        setAuthState('error');

        // Parse error response to extract user-friendly messages
        let errorMessage = 'Oops... You are not authorized to access this portal';
        let guidance: string | undefined;
        let code: string | undefined;
        let details: any;

        if (err instanceof Error) {
          try {
            // Try to parse JSON error response
            const errorData = JSON.parse(err.message);
            if (errorData.error) {
              errorMessage = 'Oops... You are not authorized to access this portal';
              guidance = errorData.error.guidance;
              code = errorData.error.code;
              details = errorData.error.details;
            }
          } catch {
            // If not JSON, use the error message directly if polite, or fallback
            if (err.message.includes('authorized') || err.message.includes('eligible')) {
              errorMessage = 'Oops... You are not authorized to access this portal';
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
              <div className="relative w-24 h-24 mx-auto">
                <div className="absolute inset-0 rounded-full border-4 border-slate-100"></div>
                <div className="absolute inset-0 rounded-full border-4 border-t-primary border-r-transparent border-b-transparent border-l-transparent animate-spin"></div>
                <div className="absolute inset-0 flex items-center justify-center">
                  <img src="/branding/ColabHub-Favicon.svg" alt="ColabHub" className="w-10 h-10 opacity-50" />
                </div>
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-semibold text-slate-900">Verifying Credentials</h2>
                <p className="text-slate-500">Please wait while we securely sign you in...</p>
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
              <div className="relative w-24 h-24 mx-auto bg-green-50 rounded-full flex items-center justify-center">
                <motion.div
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.2, type: "spring", stiffness: 200, damping: 15 }}
                >
                  <CheckCircle2 className="w-12 h-12 text-green-500" />
                </motion.div>
                <motion.div
                  className="absolute inset-0 rounded-full border-2 border-green-500 opacity-20"
                  initial={{ scale: 0.8 }}
                  animate={{ scale: 1.2, opacity: 0 }}
                  transition={{ repeat: Infinity, duration: 1.5 }}
                />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-900">Just a moment!</h2>
                <p className="text-slate-500">Successfully authenticated. Redirecting to dashboard...</p>
              </div>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: "100%" }}
                transition={{ duration: 2 }}
                className="h-1 bg-green-100 rounded-full overflow-hidden max-w-[200px] mx-auto"
              >
                <div className="h-full bg-green-500 w-full origin-left" />
              </motion.div>
            </motion.div>
          )}

          {authState === 'error' && error && (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: 15, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="w-full text-center"
            >
              <div className="bg-white/90 backdrop-blur-md rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden p-6 sm:p-8 space-y-6">

                {/* 3D Animated Character Mascot */}
                <div className="my-2">
                  <UnauthorizedCharacter3D />
                </div>

                {/* Main Heading */}
                <div className="space-y-2">
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-800 tracking-tight">
                    Oops... You're Not Authorized to Access This Portal
                  </h2>
                  <p className="text-slate-600 text-sm sm:text-base leading-relaxed max-w-lg mx-auto">
                    It looks like your account is not currently on the authorized eligibility list for this portal. If your institution is interested in adopting our platform or you are looking to onboard your campus, please reach out to me directly at <a href="mailto:hello@colabhub.in" className="font-semibold text-indigo-600 underline hover:text-indigo-800">hello@colabhub.in</a>.
                  </p>
                </div>

                {/* Specific Guidance Box */}
                {error.guidance && (
                  <div className="flex items-start gap-3 p-4 bg-amber-50/80 rounded-2xl text-left border border-amber-200/60 shadow-sm">
                    <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-amber-900 uppercase tracking-wider">Helpful Tip</p>
                      <p className="text-xs sm:text-sm text-amber-800 leading-relaxed font-medium">{error.guidance}</p>
                    </div>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    onClick={() => navigate(ROUTES.LOGIN, { replace: true })}
                    className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2 px-5 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all duration-200 shadow-md shadow-indigo-200 active:scale-[0.98] cursor-pointer text-sm"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Try Signing In Again</span>
                  </button>

                  <a
                    href="mailto:hello@colabhub.in?subject=ColabHub%20Portal%20Access%20%26%20Onboarding"
                    className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2 px-5 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-semibold transition-all duration-200 border border-slate-200 active:scale-[0.98] cursor-pointer text-sm"
                  >
                    <Mail className="w-4 h-4 text-indigo-600" />
                    <span>Get in Touch (hello@colabhub.in)</span>
                  </a>

                  <button
                    onClick={() => window.location.href = ROUTES.LANDING_PAGE}
                    className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-3.5 text-slate-500 hover:text-slate-800 font-medium transition-colors text-sm"
                  >
                    <Home className="w-4 h-4" />
                    <span>Home</span>
                  </button>
                </div>

              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </LoginLayout>
  );
}
