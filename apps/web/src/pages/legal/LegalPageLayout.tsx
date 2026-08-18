import { ReactNode, useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { PublicNav } from '../../components/layout/PublicNav';
import { Footer } from '../../components/layout/Footer';
import { useAuth } from '../../contexts/AuthContext';
import { scrollToId } from '../../utils/smoothScroll';
import { RAIL } from '../../utils/publicLayout';
import { cn } from '../../utils/cn';

export interface TocItem {
  id: string;
  heading: string;
}

interface LegalPageLayoutProps {
  title: string;
  lastUpdated: string;
  badge?: string;
  tocItems?: TocItem[];
  /** Opening line under the title. Defaults to the shared legal-document lede. */
  lede?: string;
  children: ReactNode;
}

/**
 * Crisp legal-document shell: ink typography on paper, hairline structure,
 * sticky TOC with scrollspy, thin reading-progress bar. Deliberately quiet —
 * a legal page earns trust by looking like a document, not a marketing
 * surface. Shares the landing page's own nav and footer (2026-08-11) so the
 * whole public surface reads as one product; native scroll throughout (see
 * ScrollProvider.tsx).
 */
export function LegalPageLayout({
  title,
  lastUpdated,
  badge = 'Official Document',
  tocItems = [],
  lede = 'Please read this document carefully. It defines institutional compliance, user expectations, and privacy parameters for portal access.',
  children,
}: LegalPageLayoutProps) {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const progressRef = useRef<HTMLDivElement>(null);

  // Reading progress — passive scroll listener driving a transform directly
  // (no React state, no re-render per frame).
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      const p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${p})`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Scrollspy for the sticky TOC.
  useEffect(() => {
    if (!tocItems || tocItems.length === 0) return;
    const onScroll = () => {
      const scrollPosition = window.scrollY + 160;
      for (let i = tocItems.length - 1; i >= 0; i--) {
        const element = document.getElementById(tocItems[i].id);
        if (element && element.offsetTop <= scrollPosition) {
          setActiveSectionId(tocItems[i].id);
          return;
        }
      }
      setActiveSectionId('');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [tocItems]);

  return (
    <div className="min-h-screen bg-background text-text">
      {/* Reading progress line */}
      <div
        ref={progressRef}
        aria-hidden="true"
        className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-primary"
        style={{ transform: 'scaleX(0)' }}
      />

      {/* Legal pages have no tall hero to scroll past, so the nav shows its
          hairline/background from the start (elevated); section links route
          to the landing page (navigate('/#id')) rather than scrolling here. */}
      <PublicNav elevated onSectionClick={(id) => navigate(`/#${id}`)} />

      <div className={cn(RAIL, 'py-10 sm:py-14 opacity-0 animate-fade-in motion-reduce:animate-none motion-reduce:opacity-100')}>
        {/* Document header — eyebrow above the title (same pattern as the
            landing page's section headers), "Updated" as a quiet meta line
            instead of a second competing pill. */}
        <div className="border-b border-border pb-10">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{badge}</p>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h1 className="text-4xl font-bold tracking-tight text-text sm:text-5xl">{title}</h1>
            <span className="flex items-center gap-1.5 text-xs font-medium text-textSecondary">
              <Clock className="h-3.5 w-3.5" />
              Updated {lastUpdated}
            </span>
          </div>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-textSecondary sm:text-base">
            {lede}
          </p>
        </div>

        {/* TOC + content */}
        <div className="grid grid-cols-1 gap-10 pt-10 lg:grid-cols-12">
          {tocItems.length > 0 && (
            <aside className="hidden lg:col-span-4 lg:block print:hidden">
              <div className="sticky top-10">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-textSecondary">
                  Contents
                </p>
                <nav className="mt-4 max-h-[calc(100vh-10rem)] space-y-0.5 overflow-y-auto border-l border-border pr-2 text-[13px]">
                  {tocItems.map((item) => {
                    const isActive = activeSectionId === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          scrollToId(item.id);
                          setActiveSectionId(item.id);
                        }}
                        className={cn(
                          '-ml-px block w-full border-l-2 py-1.5 pl-4 pr-2 text-left transition-colors duration-150',
                          isActive
                            ? 'border-primary font-semibold text-primary'
                            : 'border-transparent font-medium text-textSecondary hover:text-text'
                        )}
                      >
                        <span className="block truncate">{item.heading}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            </aside>
          )}

          <div className={cn(tocItems.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12')}>
            <div className="divide-y divide-border">{children}</div>
          </div>
        </div>
      </div>

      <Footer variant="links" isAuthenticated={isAuthenticated} className="relative border-t border-border bg-surface/60" />
    </div>
  );
}

export function LegalSection({
  id,
  heading,
  icon: Icon,
  children,
}: {
  id?: string;
  heading: string;
  icon?: any;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 py-8 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        {Icon ? <Icon className="h-[18px] w-[18px] shrink-0 text-primary" /> : null}
        <h2 className="text-lg font-semibold tracking-tight text-text sm:text-xl">{heading}</h2>
      </div>
      <div className="mt-4 space-y-3.5 text-sm leading-relaxed text-textSecondary sm:text-[15px]">
        {children}
      </div>
    </section>
  );
}
