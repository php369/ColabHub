import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

/**
 * Presentation-only lockout while accessState is suspended-non-payment or cancelled.
 * The server gate in middleware/auth.ts is the real boundary.
 */
export function InstituteBillingLockout() {
  const { user } = useAuth();
  const isInstituteAdmin = user?.role === 'institute-admin';
  const deskOpen = !!user?.billingDeskOpen;

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md text-center">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-textSecondary">Access paused</p>
        <h1 className="mt-3 font-heading text-2xl font-bold tracking-tight text-text">
          {user?.accessState === 'cancelled' ? 'This subscription has ended' : 'Payment is overdue'}
        </h1>
        {isInstituteAdmin && deskOpen ? (
          <>
            <p className="mt-3 text-sm leading-relaxed text-textSecondary">
              Other pages are locked. You can request restore or a data export from billing for seven days.
            </p>
            <Link
              to="/billing"
              className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Open billing
            </Link>
          </>
        ) : isInstituteAdmin ? (
          <p className="mt-3 text-sm leading-relaxed text-textSecondary">
            The request window has ended. Contact ColabHub if you need to restore this institute or export remaining data.
          </p>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-textSecondary">
            Contact your institute administrator to restore access.
          </p>
        )}
      </div>
    </div>
  );
}
