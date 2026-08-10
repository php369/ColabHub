import { ReactNode } from 'react';

interface LoginLayoutProps {
  children: ReactNode;
}

// Force-light for this route (/auth/callback) is handled centrally by
// PublicRouteThemeGuard (R21) — this component only supplies chrome.
// Backdrop matches the landing page's hero treatment (radial brand tint +
// grid fade, pure CSS) so the auth flow reads as the same product.
export function LoginLayout({ children }: LoginLayoutProps) {
  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-background">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[480px]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,oklch(51%_0.19_262/0.06),transparent_70%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,oklch(89%_0.008_250/0.5)_1px,transparent_1px),linear-gradient(to_bottom,oklch(89%_0.008_250/0.5)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent_78%)]" />
      </div>

      {children}
    </div>
  );
}
