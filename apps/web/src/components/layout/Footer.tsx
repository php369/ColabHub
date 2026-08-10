import { Link } from 'react-router-dom';
import { Linkedin, ArrowRight } from 'lucide-react';
import { ContactPopoverButton } from '../ui/ContactPopoverButton';
import { scrollToId } from '../../utils/smoothScroll';
import { ROUTES } from '../../utils/constants';

interface FooterProps {
  /**
   * 'minimal' — copyright + contact only (login's auth-flow footer, no
   * repeated Terms/Privacy since those are already linked once above it).
   * 'links' — VD4's full multi-column landing footer: a CTA row, three link
   * columns, and a bottom bar with a LinkedIn icon link. Both variants
   * render "ColabHub" (VD6: fixes the prior drift where landing said
   * "Poojan Patel" and login said "ColabHub").
   */
  variant?: 'minimal' | 'links';
  className?: string;
  /** 'links' variant only — swaps the CTA row's destination/label. */
  isAuthenticated?: boolean;
}

const LINKEDIN_URL = 'https://www.linkedin.com/in/php369/';

export function Footer({ variant = 'links', className, isAuthenticated = false }: FooterProps) {
  const year = new Date().getFullYear();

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
        {/* CTA row */}
        <div className="flex flex-col items-center gap-6 border-b border-border pb-12 text-center sm:flex-row sm:justify-between sm:text-left">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-text sm:text-2xl">
              Ready for a modern project workflow?
            </h2>
            <p className="mt-1.5 text-sm text-textSecondary">
              Set your institution up on ColabHub in a few working days.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => scrollToId('pricing')}
              className="group inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md active:translate-y-0 active:scale-[0.98]"
            >
              Enrol Now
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

        {/* Brand + link columns */}
        <div className="grid grid-cols-2 gap-8 py-12 sm:grid-cols-4 lg:grid-cols-5">
          <div className="col-span-2 sm:col-span-4 lg:col-span-2">
            <div className="flex items-center gap-1.5">
              <img src="/branding/ColabHub-Logo.svg" alt="" className="h-6 w-6 object-contain" />
              <span className="font-brand text-lg font-bold tracking-tight text-text">ColabHub</span>
            </div>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-textSecondary">
              A secure academic collaboration platform connecting universities, students, faculty,
              and administrators in a single place.
            </p>
          </div>

          <nav aria-label="Product">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-textSecondary">Product</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <button type="button" onClick={() => scrollToId('features')} className="text-textSecondary transition-colors hover:text-text">
                  Features
                </button>
              </li>
              <li>
                <button type="button" onClick={() => scrollToId('pricing')} className="text-textSecondary transition-colors hover:text-text">
                  Pricing
                </button>
              </li>
              <li>
                <button type="button" onClick={() => scrollToId('faq')} className="text-textSecondary transition-colors hover:text-text">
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
            </ul>
          </nav>
        </div>

        {/* Bottom bar */}
        <div className="flex flex-col-reverse items-center gap-4 border-t border-border pt-6 text-center sm:flex-row sm:justify-between sm:text-left">
          <span className="text-xs text-textSecondary">© {year} ColabHub. All rights reserved.</span>
          <a
            href={LINKEDIN_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="ColabHub on LinkedIn"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-textSecondary transition-colors hover:border-text/25 hover:text-text"
          >
            <Linkedin className="h-4 w-4" />
          </a>
        </div>
      </div>
    </footer>
  );
}
