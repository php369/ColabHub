import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { SRMPageLoader } from '../common/SRMPageLoader';
import { GlassCard } from '../ui/GlassCard';
import { UnauthorizedCharacter3D } from './UnauthorizedCharacter3D';
import { ROUTES } from '../../utils/constants';
import { ArrowLeft, Mail, Home } from 'lucide-react';

interface AuthGuardProps {
  children: ReactNode;
  requiredRole?: string | string[];
  requiredPermission?: string;
  fallbackPath?: string;
  showAccessDenied?: boolean;
}

export function AuthGuard({ 
  children, 
  requiredRole,
  requiredPermission,
  fallbackPath = ROUTES.DASHBOARD,
  showAccessDenied = true
}: AuthGuardProps) {
  const { isAuthenticated, isLoading, user, hasRole, hasPermission } = useAuth();
  const location = useLocation();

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

  // Check role-based access
  if (requiredRole && !hasRole(requiredRole)) {
    if (showAccessDenied) {
      return <AccessDeniedPage userRole={user?.role} requiredRole={requiredRole} />;
    }
    return <Navigate to={fallbackPath} replace />;
  }

  // Check permission-based access
  if (requiredPermission && !hasPermission(requiredPermission)) {
    if (showAccessDenied) {
      return <AccessDeniedPage userRole={user?.role} requiredPermission={requiredPermission} />;
    }
    return <Navigate to={fallbackPath} replace />;
  }

  return <>{children}</>;
}

// Access Denied Component
interface AccessDeniedPageProps {
  userRole?: string;
  requiredRole?: string | string[];
  requiredPermission?: string;
}

function AccessDeniedPage({ userRole, requiredRole, requiredPermission }: AccessDeniedPageProps) {
  const formatRole = (role: string | string[]) => {
    if (Array.isArray(role)) {
      return role.join(', ');
    }
    return role;
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 sm:p-6">
      <GlassCard variant="elevated" className="max-w-lg w-full p-6 sm:p-8 text-center space-y-6">
        <UnauthorizedCharacter3D />
        
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-text tracking-tight">
            Oops... You're Not Authorized to Access This Section
          </h1>
          <p className="text-textSecondary text-sm sm:text-base leading-relaxed">
            Your current account role does not have permission to view this section. If you believe your account role permissions should be updated or wish to onboard your campus, please reach out directly to <a href="mailto:hello@colabhub.in" className="font-semibold text-primary underline hover:opacity-80">hello@colabhub.in</a>.
          </p>
        </div>
        
        <div className="text-xs sm:text-sm text-textSecondary bg-surface/50 p-4 rounded-xl border border-border space-y-1 text-left">
          <p>Your Role: <span className="font-semibold text-text capitalize">{userRole || 'Guest'}</span></p>
          {requiredRole && (
            <p>Required Role: <span className="font-semibold text-primary capitalize">{formatRole(requiredRole)}</span></p>
          )}
          {requiredPermission && (
            <p>Required Permission: <span className="font-semibold text-primary">{requiredPermission}</span></p>
          )}
        </div>
        
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            onClick={() => window.history.back()}
            className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2 px-5 py-3 bg-primary text-textPrimary font-semibold rounded-xl hover:bg-primary/90 transition-all shadow-md cursor-pointer text-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Go Back</span>
          </button>

          <a
            href="mailto:hello@colabhub.in?subject=Role%20Access%20%26%20Permission%20Request"
            className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2 px-5 py-3 bg-surface hover:bg-surfaceHover text-text font-semibold rounded-xl border border-border transition-all cursor-pointer text-sm"
          >
            <Mail className="w-4 h-4 text-textSecondary" />
            <span>Contact (hello@colabhub.in)</span>
          </a>
        </div>
      </GlassCard>
    </div>
  );
}
