import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface ContactLinkProps {
  children: ReactNode;
  className?: string;
}

/** Public surfaces link to /contact instead of copying support@ to the clipboard. */
export function ContactLink({ children, className }: ContactLinkProps) {
  return (
    <Link to="/contact" className={className}>
      {children}
    </Link>
  );
}
