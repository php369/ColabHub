import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, X, Sun, Moon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../hooks/ui/useTheme';
import { ROUTES } from '../../utils/constants';
import { RAIL, PUBLIC_NAV_LINKS } from '../../utils/publicLayout';
import { cn } from '../../utils/cn';

interface PublicNavProps {
  /** Section-link behavior differs by host page: the landing page scrolls
   * in place; every other public page (legal docs) routes to `/` with the
   * id as a hash and lets LandingPage's own mount effect finish the scroll
   * once it's rendered. */
  onSectionClick: (id: string) => void;
  /** Legal pages have no tall hero to scroll past, so their nav shows its
   * hairline + background from the start instead of only past a threshold. */
  elevated?: boolean;
  className?: string;
}

/**
 * Shared public-surface nav — brand, section links, theme toggle, Login.
 * Used by both LandingPage and LegalPageLayout (2026-08-11) so the two
 * families of public pages read as one product instead of two.
 */
export function PublicNav({ onSectionClick, elevated = false, className }: PublicNavProps) {
  const { isAuthenticated } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const loginPath = isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN;

  const go = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    e.preventDefault();
    setMenuOpen(false);
    navigate(path);
  };

  const section = (id: string) => {
    setMenuOpen(false);
    onSectionClick(id);
  };

  const themeToggle = (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="flex h-9 w-9 items-center justify-center rounded-full text-textSecondary transition-colors hover:bg-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );

  return (
    <header className={cn('relative z-40', elevated && 'border-b border-border bg-background', className)}>
      <nav className={cn(RAIL, 'flex h-20 items-center justify-between')}>
        <a href="/" onClick={(e) => go(e, '/')} className="flex items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
          <img src="/branding/ColabHub-Logo.svg" alt="" className="h-6 w-6 object-contain" />
          <span className="font-brand text-2xl font-bold leading-none tracking-tight text-text">ColabHub</span>
        </a>

        <div className="hidden items-center gap-8 md:flex">
          {PUBLIC_NAV_LINKS.map((link) => (
            <a
              key={link.id}
              href={`/#${link.id}`}
              onClick={(e) => { e.preventDefault(); section(link.id); }}
              className="rounded-sm text-[15px] font-medium text-textSecondary transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {link.label}
            </a>
          ))}
          {themeToggle}
          <a
            href={loginPath}
            onClick={(e) => go(e, loginPath)}
            className="rounded-sm text-[15px] font-semibold text-text transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            Login
          </a>
        </div>

        <div className="flex items-center gap-1 md:hidden">
          {themeToggle}
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="public-nav-mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-md text-text transition-colors hover:bg-muted"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div id="public-nav-mobile-menu" className="border-y border-border bg-background md:hidden animate-in fade-in slide-in-from-top-2 duration-200">
          <div className={cn(RAIL, 'flex flex-col gap-1 py-4')}>
            {PUBLIC_NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={`/#${link.id}`}
                onClick={(e) => { e.preventDefault(); section(link.id); }}
                className="rounded-md px-3 py-2.5 text-sm font-medium text-text transition-colors hover:bg-muted"
              >
                {link.label}
              </a>
            ))}
            <a
              href={loginPath}
              onClick={(e) => go(e, loginPath)}
              className="rounded-md px-3 py-2.5 text-sm font-semibold text-text transition-colors hover:bg-muted"
            >
              Login
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
