import { createContext, useContext, ReactNode } from 'react';
import { useAuthStore } from '../stores/authStore';
import { User } from '../types';
import { getCapabilities } from '../hooks/useActiveDashboard';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: { code: string; state?: string }) => Promise<void>;
  logout: () => void;
  checkAuth: () => Promise<void>;
  updateUser: (userData: Partial<User>) => void;
  hasRole: (role: string | string[]) => boolean;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const {
    user,
    isAuthenticated,
    isLoading,
    login,
    logout,
    checkAuth,
    updateUser,
  } = useAuthStore();

  // NOTE: Auth initialization happens in App.tsx (single source of truth).
  // Cross-tab logout and background-refresh-failure handling are wired
  // directly in authStore (P9A.2 — one session authority, one set of
  // listeners; this used to be a second, duplicate 'session-expired'
  // listener racing the one in authStore.ts).

  // Role-based access control helpers.
  // MD14: matches against the user's full capability set, not just their
  // single `role` string — a dual-role institute-admin+coordinator holds both
  // capabilities at all times (the backend authorizes both regardless of
  // which dashboard is currently displayed; see useActiveDashboard.ts). For
  // every other user, getCapabilities(user) is just `[user.role]`, so this is
  // byte-identical to the old exact-match behavior.
  const hasRole = (role: string | string[]): boolean => {
    if (!user) return false;
    const capabilities = getCapabilities(user);

    if (Array.isArray(role)) {
      return role.some(r => capabilities.includes(r));
    }

    return capabilities.includes(role);
  };

  // Permission-based access control
  const hasPermission = (permission: string): boolean => {
    if (!user) return false;

    // Define role-based permissions
    const rolePermissions: Record<string, string[]> = {
      admin: [
        'users.read',
        'users.write',
        'users.delete',
        'assessments.read',
        'assessments.write',
        'assessments.delete',
        'submissions.read',
        'submissions.write',
        'grades.read',
        'grades.write',
        'reports.read',
        'system.admin',
      ],
      faculty: [
        'assessments.read',
        'assessments.write',
        'assessments.delete',
        'submissions.read',
        'grades.read',
        'grades.write',
        'reports.read',
      ],
      student: [
        'assessments.read',
        'submissions.read',
        'submissions.write',
        'grades.read',
        'profile.read',
        'profile.write',
      ],
    };

    const userPermissions = rolePermissions[user.role] || [];
    return userPermissions.includes(permission);
  };

  const contextValue: AuthContextType = {
    user,
    isAuthenticated,
    isLoading,
    login,
    logout,
    checkAuth,
    updateUser,
    hasRole,
    hasPermission,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
