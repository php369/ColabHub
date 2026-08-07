import { useEffect, useState } from 'react';
import { Navigate, Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { GOOGLE_CLIENT_ID, ROUTES } from '../../utils/constants';
import { AuthVisual } from '../../components/auth/AuthVisual';
import { ArrowLeftIcon } from '../../components/ui/Icons';
import { redirectToGoogleLogin } from '../../utils/googleOAuth';
import { copySupportEmail } from '../../utils/contact';

function GoogleGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

/** Google button + legal disclaimer + "keep me signed in" — shared between
 * the mobile bottom sheet and the desktop card so the interactive bits
 * (and their touch-target sizing) only exist in one place. */
function LoginFormBody({
  rememberMe,
  setRememberMe,
  onGoogleLogin,
}: {
  rememberMe: boolean;
  setRememberMe: (v: boolean) => void;
  onGoogleLogin: () => void;
}) {
  return (
    <div className="space-y-6">
      <button
        onClick={onGoogleLogin}
        className="group w-full min-h-[52px] flex items-center justify-center gap-3 px-6 py-3.5 bg-surface border border-border text-text rounded-full font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-primary/40 active:translate-y-0"
      >
        <GoogleGlyph className="w-6 h-6 transition-transform group-hover:scale-110 duration-200" />
        <span>Sign in with Google</span>
      </button>

      {/* Only legal disclaimer on this page — the bottom-of-page footer
          just below stays to copyright/contact only, so Terms/Privacy
          aren't linked twice. */}
      <p className="text-center text-xs text-textSecondary leading-relaxed">
        By continuing you agree to our{' '}
        <Link to="/terms" className="inline-block py-1 underline hover:text-text transition-colors">Terms of Service</Link>
        {' '}and{' '}
        <Link to="/privacy" className="inline-block py-1 underline hover:text-text transition-colors">Privacy Policy</Link>.
      </p>

      <div
        className="flex items-center justify-center gap-3 select-none group cursor-pointer -my-2 py-4"
        onClick={() => setRememberMe(!rememberMe)}
      >
        <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all shrink-0 ${rememberMe ? 'bg-primary border-primary' : 'bg-transparent border-border'}`}>
          {rememberMe && (
            <svg className="w-3.5 h-3.5 text-primary-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </div>
        <span className="text-sm font-medium text-textSecondary group-hover:text-text transition-colors">Keep me signed in</span>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const [rememberMe, setRememberMe] = useState(true);

  useEffect(() => {
    // Force-light for this route is handled centrally by
    // PublicRouteThemeGuard (R21) — nothing to do here.

    // Debug auth configuration
    if (import.meta.env.DEV) {
      console.log('🔐 Login page loaded');
      console.log('Google Client ID:', GOOGLE_CLIENT_ID ? '✅ Set' : '❌ Missing');
    }

    // Load Google Identity Services script
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);

    return () => {
      if (document.head.contains(script)) {
        document.head.removeChild(script);
      }
    };
  }, []);

  // Redirect if already authenticated
  if (isAuthenticated) {
    return <Navigate to={ROUTES.DASHBOARD} replace />;
  }

  const handleGoogleLogin = () => {
    if (!GOOGLE_CLIENT_ID) {
      console.error('Google Client ID is not configured');
      toast.error('Authentication error. Please contact support.');
      return;
    }

    const from = (location.state as { from?: string } | undefined)?.from;
    redirectToGoogleLogin({ rememberMe, returnTo: from });
  };

  return (
    <div className="min-h-screen w-full bg-background overflow-hidden relative">
      {/* ============ MOBILE (< lg): full-bleed photo + bottom sheet ============ */}
      <div className="lg:hidden min-h-screen relative flex flex-col">
        {/* Full-screen artwork behind everything — crystal clear, no wash
            (an 85%-opacity overlay made it look flat/whitish). Zoomed and
            anchored to the bottom-center, the most interesting part of the
            frame, rather than the plain sky at the top. The back-link chip
            and sheet are both opaque already, so legibility doesn't depend
            on dimming the photo. */}
        <div className="fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
          <img
            src="/branding/auth-visual.webp"
            alt=""
            className="w-full h-full object-cover object-right-bottom scale-110"
          />
        </div>

        {/* No back button here — mobile users already have their OS/browser
            back gesture (edge swipe) or hardware/nav-bar back button;
            duplicating it as an on-screen chip was redundant and looked
            out of place over the full-bleed photo. */}

        {/* Bottom-anchored sheet — full width, rounded top corners only,
            feels native rather than a small floating box mid-screen. */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 mt-auto w-full bg-surface rounded-t-[24px] shadow-[0_-8px_24px_oklch(0%_0_0/0.12)] px-6 pt-8 max-h-[88vh] overflow-y-auto"
          style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
        >
          <div className="mb-8 text-center flex flex-col items-center">
            <div className="flex items-center justify-center gap-2 mb-6">
              <img src="/branding/ColabHub-Logo.svg" alt="ColabHub" className="h-8 w-8 object-contain" />
              <span className="font-geist font-bold text-2xl tracking-tight text-text leading-none">ColabHub</span>
            </div>
            <h1 className="text-2xl font-bold text-text mb-2 tracking-tight">Welcome</h1>
            <p className="text-textSecondary">Sign in with your institution email</p>
          </div>

          <LoginFormBody rememberMe={rememberMe} setRememberMe={setRememberMe} onGoogleLogin={handleGoogleLogin} />

          <div className="pt-6 pb-2 text-center text-xs text-textSecondary">
            © {new Date().getFullYear()} ColabHub · <button type="button" onClick={copySupportEmail} className="hover:text-text transition-colors">Contact</button>
          </div>
        </motion.div>
      </div>

      {/* ============ DESKTOP (lg+): existing split layout ============ */}
      <div className="hidden lg:flex min-h-screen w-full relative">
        {/* Texture Overlay for Left Side */}
        <div
          className="absolute inset-0 opacity-[0.015] pointer-events-none z-50 mix-blend-multiply"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
          }}
        />

        <div className="w-[480px] xl:w-[560px] flex-shrink-0 flex flex-col px-16 xl:px-24 bg-background relative z-10">
          <Link
            to="/"
            className="relative z-10 inline-flex items-center gap-1.5 pt-8 text-sm font-medium text-textSecondary hover:text-text transition-colors w-fit"
          >
            <ArrowLeftIcon className="w-4 h-4" />
            Back to Home
          </Link>

          <div className="flex-1 flex flex-col justify-center">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-md mx-auto bg-surface border border-border p-10 rounded-lg shadow-[0_8px_24px_oklch(0%_0_0/0.08)]"
            >
              <div className="mb-10 text-center flex flex-col items-center">
                <div className="flex items-center justify-center gap-2 mb-8">
                  <img src="/branding/ColabHub-Logo.svg" alt="ColabHub" className="h-8 w-8 object-contain" />
                  <span className="font-geist font-bold text-2xl tracking-tight text-text leading-none">ColabHub</span>
                </div>
                <h1 className="text-3xl font-bold text-text mb-3 tracking-tight">Welcome</h1>
                <p className="text-textSecondary text-lg">Sign in with your institution email</p>
              </div>

              <LoginFormBody rememberMe={rememberMe} setRememberMe={setRememberMe} onGoogleLogin={handleGoogleLogin} />
            </motion.div>
          </div>

          {/* Single footer line — copyright + contact only; Terms/Privacy
              already linked once above, not repeated here. No institution
              branding — this portal isn't tied to any one university. */}
          <div className="pb-8 text-center text-xs text-textSecondary">
            © {new Date().getFullYear()} ColabHub · <button type="button" onClick={copySupportEmail} className="hover:text-text transition-colors">Contact</button>
          </div>
        </div>

        <div className="flex flex-1 relative bg-surfaceAlt">
          <AuthVisual />
        </div>
      </div>
    </div>
  );
}
