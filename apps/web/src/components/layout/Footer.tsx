import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { ContactPopoverButton } from '../ui/ContactPopoverButton';
import { scrollToId } from '../../utils/smoothScroll';
import { ROUTES } from '../../utils/constants';

/**
 * Brand marks come from Simple Icons (CC0), inlined rather than pulled from a
 * package: two paths don't justify a dependency. lucide is deliberately not
 * used for these — the installed version (0.294) predates X's rebrand and
 * ships only the old Twitter bird, and its outline style reads as a UI icon
 * next to a solid brand mark rather than alongside one.
 */
const BRAND_ICONS = {
  linkedin: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z',
  x: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z',
} as const;

function BrandIcon({ path, label, href }: { path: string; label: string; href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="text-textSecondary transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-sm"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] fill-current">
        <path d={path} />
      </svg>
    </a>
  );
}

interface FooterProps {
  /**
   * 'minimal' — copyright + contact only (login's auth-flow footer, no
   * repeated Terms/Privacy since those are already linked once above it).
   * 'links' — the full public footer: one section pairing the closing CTA
   * with the quick links, then a single-line bottom bar. Both variants
   * render "ColabHub" (VD6: fixes the prior drift where landing said
   * "Poojan Patel" and login said "ColabHub").
   */
  variant?: 'minimal' | 'links';
  className?: string;
  /** 'links' variant only — swaps the CTA row's destination/label. */
  isAuthenticated?: boolean;
}

const LINKEDIN_URL = 'https://www.linkedin.com/in/php369/';
const X_URL = 'https://x.com/php369';

export function Footer({ variant = 'links', className, isAuthenticated = false }: FooterProps) {
  const year = new Date().getFullYear();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  /** Mirrors PublicNav: the landing page scrolls in place, every other public
   * page (legal docs) routes to `/` with the id as a hash and lets
   * LandingPage's mount effect finish the scroll. Without this the footer's
   * section links — including its primary CTA — are dead clicks anywhere but
   * the landing page. */
  const section = (id: string) => {
    if (pathname === '/') scrollToId(id);
    else navigate(`/#${id}`);
  };

  if (variant === 'minimal') {
    return (
      <div className={className ?? 'text-center text-xs text-textSecondary'}>
        © {year} ColabHub ·{' '}
        <ContactPopoverButton className="transition-colors hover:text-text">
          Contact
        </ContactPopoverButton>
      </div>
    );
  }

  return (
    <footer className={className ?? 'relative w-full border-t border-border bg-background'}>
      <div className="mx-auto w-full max-w-[1400px] px-5 py-14 sm:px-8 sm:py-16 lg:px-12">
        {/* Section 1 — closing CTA (left) paired with the quick links
            (right). The standalone brand/description block that used to sit
            here was cut: the wordmark already opens every page in PublicNav,
            and repeating the positioning line at the very bottom added
            nothing a reader who got this far still needs. */}
        <div className="grid gap-12 border-b border-border pb-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-text sm:text-2xl">
              Bring your project programmes onto one system.
            </h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-textSecondary">
              Enrol your institution and have your first cohort running within days.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => section('pricing')}
                className="group inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md active:translate-y-0 active:scale-[0.98]"
              >
                Enrol your institution
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
              <Link
                to={isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN}
                className="inline-flex items-center rounded-full border border-border bg-surface px-5 py-2.5 text-sm font-semibold text-text transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-text/25 active:translate-y-0"
              >
                {isAuthenticated ? 'Dashboard' : 'Login'}
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:justify-items-end">
            <nav aria-label="Product">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-textSecondary">Product</h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <button type="button" onClick={() => section('features')} className="text-textSecondary transition-colors hover:text-text">
                    Features
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => section('pricing')} className="text-textSecondary transition-colors hover:text-text">
                    Pricing
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => section('faq')} className="text-textSecondary transition-colors hover:text-text">
                    FAQs
                  </button>
                </li>
              </ul>
            </nav>

            <nav aria-label="Support">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-textSecondary">Support</h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <ContactPopoverButton className="text-textSecondary transition-colors hover:text-text">
                    Contact
                  </ContactPopoverButton>
                </li>
              </ul>
            </nav>

            <nav aria-label="Legal">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-textSecondary">Legal</h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <Link to="/privacy" className="text-textSecondary transition-colors hover:text-text">Privacy Policy</Link>
                </li>
                <li>
                  <Link to="/terms" className="text-textSecondary transition-colors hover:text-text">Terms of Service</Link>
                </li>
                <li>
                  <Link to="/cancellation" className="text-textSecondary transition-colors hover:text-text">Cancellation Policy</Link>
                </li>
                <li>
                  <Link to="/refund" className="text-textSecondary transition-colors hover:text-text">Refund Policy</Link>
                </li>
              </ul>
            </nav>
          </div>
        </div>

        {/* Section 2 — single-line bottom bar. */}
        <div className="flex flex-col-reverse items-center gap-4 pt-6 text-center sm:flex-row sm:justify-between sm:text-left">
          <span className="text-xs text-textSecondary">© {year} ColabHub. All rights reserved.</span>
          <div className="flex items-center gap-4">
            <BrandIcon path={BRAND_ICONS.linkedin} label="ColabHub on LinkedIn" href={LINKEDIN_URL} />
            <BrandIcon path={BRAND_ICONS.x} label="ColabHub on X" href={X_URL} />
          </div>
        </div>
      </div>
    </footer>
  );
}
