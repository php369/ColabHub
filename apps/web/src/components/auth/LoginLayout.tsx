import { ReactNode } from 'react';

interface LoginLayoutProps {
  children: ReactNode;
}

// Force-light for this route (/auth/callback) is handled centrally by
// PublicRouteThemeGuard (R21) — this component only supplies chrome.
export function LoginLayout({ children }: LoginLayoutProps) {
  return (
    <div className="relative min-h-screen w-full flex items-center justify-center bg-background overflow-hidden">
      {/* Decorative blurred spheres — same Signal-palette motif used on the
          login page's mobile header, for visual continuity across the auth
          flow. */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div
          className="absolute -top-40 -right-40 w-80 h-80 rounded-full blur-3xl opacity-25"
          style={{ background: 'oklch(51% 0.19 262)' }}
        />
        <div
          className="absolute -bottom-40 -left-40 w-80 h-80 rounded-full blur-3xl opacity-20"
          style={{ background: 'oklch(65% 0.15 75)' }}
        />
      </div>

      {children}
    </div>
  );
}
