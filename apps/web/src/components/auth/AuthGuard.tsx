import { ReactNode, useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useAuthStore } from '../../stores/authStore';
import { SRMPageLoader } from '../common/SRMPageLoader';
import { ROUTES } from '../../utils/constants';

interface AuthGuardProps {
  children: ReactNode;
  requiredRole?: string | string[];
  requiredPermission?: string;
  fallbackPath?: string;
}

export function AuthGuard({
  children,
  requiredRole,
  requiredPermission,
  fallbackPath = ROUTES.DASHBOARD,
}: AuthGuardProps) {
  const { isAuthenticated, isLoading, hasRole, hasPermission } = useAuth();
  const isLoggingOut = useAuthStore((s) => s.isLoggingOut);
  const location = useLocation();

  const isAuthorized = !requiredRole || hasRole(requiredRole);
  const isPermitted = !requiredPermission || hasPermission(requiredPermission);
  const isBlocked = !isLoading && isAuthenticated && (!isAuthorized || !isPermitted);

  // Land the user straight back on the dashboard with a toast rather than a
  // dedicated "Access Denied" page — a direct/typo'd or role-mismatched route
  // should just bounce, not stall on its own screen.
  useEffect(() => {
    if (isBlocked) {
      toast.error('Invalid route!');
    }
  }, [isBlocked, location.pathname]);

  // A user-initiated logout has already queued a full-document navigation to
  // the landing page. Render nothing for the frame before the browser tears
  // the SPA down — bouncing to /login here is what made the login page flash
  // on the way out.
  if (isLoggingOut) {
    return null;
  }

  // Show loading spinner while checking authentication
  if (isLoading) {
    return <SRMPageLoader />;
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return (
      <Navigate
        to={ROUTES.LOGIN}
        state={{ from: location.pathname }}
        replace
      />
    );
  }

  if (isBlocked) {
    return <Navigate to={fallbackPath} replace />;
  }

  return <>{children}</>;
}
