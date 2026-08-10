import { Link } from 'react-router-dom';
import { copySupportEmail } from '../../utils/contact';

interface FooterProps {
  /**
   * 'minimal' — copyright + contact only (login's auth-flow footer, no
   * repeated Terms/Privacy since those are already linked once above it).
   * 'links' — adds Privacy Policy / Terms of Service ahead of Contact
   * (landing page). VD6: both variants render "ColabHub", fixing the prior
   * drift where landing said "Poojan Patel" and login said "ColabHub".
   * V2 replaces the 'links' variant with VD4's full multi-column footer.
   */
  variant?: 'minimal' | 'links';
  className?: string;
}

export function Footer({ variant = 'links', className }: FooterProps) {
  const year = new Date().getFullYear();

  if (variant === 'minimal') {
    return (
      <div className={className ?? 'text-center text-xs text-textSecondary'}>
        © {year} ColabHub ·{' '}
        <button type="button" onClick={copySupportEmail} className="hover:text-text transition-colors">
          Contact
        </button>
      </div>
    );
  }

  return (
    <footer className={className ?? 'relative w-full px-6 py-8 lg:px-12'}>
      <div className="flex flex-wrap gap-x-4 gap-y-2 justify-center items-center text-xs text-textSecondary font-medium text-center">
        <Link to="/privacy" className="hover:text-text transition-colors">Privacy Policy</Link>
        <span className="text-border hidden sm:inline">•</span>
        <Link to="/terms" className="hover:text-text transition-colors">Terms of Service</Link>
        <span className="text-border hidden sm:inline">•</span>
        <button type="button" onClick={copySupportEmail} className="hover:text-text transition-colors">Contact</button>
        <span className="text-border hidden sm:inline">•</span>
        <span>© {year} ColabHub</span>
      </div>
    </footer>
  );
}
