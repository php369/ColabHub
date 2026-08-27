import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, extractTokenFromHeader } from '../services/jwtService';
import { getAuthContext } from '../services/roleService';
import { touchLastSeen } from '../services/activityTracker';
import type { EffectiveRole } from '../services/authService';
import { getInstituteByIdCached, getEffectiveAccessState } from '../services/instituteService';
import { isBillingDeskOpen, isExportGrantActive } from '../services/paymentGateway/billingLifecycle';
import { logger } from '../utils/logger';

// Extend Request interface to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string;
        role: EffectiveRole;
        isGroupLeader?: boolean;
        isCoordinator?: boolean;
        /** Absent for admin — cross-institute by design (GD8). */
        instituteId?: string;
      };
    }
  }
}

/**
 * Authentication middleware
 * Verifies JWT token and attaches user to request
 */
export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const token = extractTokenFromHeader(req.headers.authorization);

    if (!token) {
      res.status(401).json({
        success: false,
        error: {
          code: 'NO_TOKEN',
          message: 'Authorization token required',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Verify token
    const payload = verifyAccessToken(token);

    // Single cached resolver (9B.1): ≤2 queries cold, 0 warm — replaces the
    // former User re-fetch + per-request dynamic import + probe cascade.
    const ctx = await getAuthContext(payload.userId);
    if (!ctx) {
      res.status(401).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: 'User not found',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    req.user = { ...ctx };

    // Bookkeeping only — heavily throttled in-process, never awaited, and it
    // must never affect whether this request succeeds. Hooked here rather than
    // in optionalAuth: this path means the caller deliberately used the app.
    touchLastSeen(ctx.id);

    // M1/MD2: re-derived every request, never trusted from a client claim or
    // a stale value — same discipline as G14's isDnsVerificationComplete.
    // Admin has no instituteId (GD8) and is never gated. A missing/unset
    // accessState (every legacy institute) grandfathers in as 'active'.
    // 'overdue' deliberately blocks nothing (MD4) — only these two states do.
    if (ctx.instituteId) {
      const institute = await getInstituteByIdCached(ctx.instituteId);
      const accessState = getEffectiveAccessState(institute);
      // MD2: institute-admin keeps billing only while the 7-day desk is open (or a live
      // export grant for the exports routes). After the desk, billing is locked too.
      const isBillingRoute = req.originalUrl.startsWith('/api/v1/billing') && !req.originalUrl.startsWith('/api/v1/billing/webhook');
      const isExportRoute = req.originalUrl.startsWith('/api/v1/exports');
      if ((accessState === 'suspended-non-payment' || accessState === 'cancelled') && isBillingRoute) {
        if (ctx.role === 'institute-admin' && isBillingDeskOpen(institute)) {
          next();
          return;
        }
        if (ctx.role === 'admin') {
          next();
          return;
        }
        res.status(403).json({
          success: false,
          error: {
            code: 'BILLING_DESK_CLOSED',
            message: 'The billing request window for this institute has ended. Contact ColabHub.',
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }
      if ((accessState === 'suspended-non-payment' || accessState === 'cancelled') && isExportRoute) {
        if (ctx.role === 'admin' || (ctx.role === 'institute-admin' && isExportGrantActive(institute))) {
          next();
          return;
        }
      }
      // M2: the frozen-dashboard modal's own DNS-check routes must stay reachable while frozen —
      // otherwise the institute-admin has no way to ever clear frozen-pending-dns. Keyed to these
      // two exact routes (not a router prefix) so nothing else on /institutes/* is unlocked.
      const isFrozenDnsRoute = req.originalUrl.startsWith('/api/v1/institutes/me/dns-status')
        || req.originalUrl.startsWith('/api/v1/institutes/me/verify-dns');
      if (accessState === 'frozen-pending-dns' && isFrozenDnsRoute) {
        next();
        return;
      }
      // MD15: the frozen-pending-dns dashboard is a real shell, not a blocking overlay — an
      // institute-admin keeps their Billing page (cancel / re-subscribe same tier per MD16)
      // and their own Profile while frozen. Exact paths only — never a bare `/api/v1/users`
      // prefix, which would also unlock the roster and the scoped user-management routes.
      if (accessState === 'frozen-pending-dns' && ctx.role === 'institute-admin') {
        const pathOnly = req.originalUrl.split('?')[0];
        const isOwnProfileRoute = pathOnly === '/api/v1/users/me';
        const isMobileVerifyRoute = pathOnly.startsWith('/api/v1/mobile-verification/');
        if (isBillingRoute || isOwnProfileRoute || isMobileVerifyRoute) {
          next();
          return;
        }
      }
      if (accessState === 'frozen-pending-dns' || accessState === 'suspended-non-payment' || accessState === 'cancelled') {
        const codeByState = {
          'frozen-pending-dns': 'INSTITUTE_FROZEN_PENDING_DNS',
          'suspended-non-payment': 'INSTITUTE_SUSPENDED_NON_PAYMENT',
          cancelled: 'INSTITUTE_SUBSCRIPTION_CANCELLED',
        } as const;
        const messageByState = {
          'frozen-pending-dns': 'Your institute is pending DNS verification.',
          'suspended-non-payment': "Your institute's access is suspended due to non-payment. Contact your institute admin.",
          cancelled: "Your institute's subscription has ended. Contact your institute admin to resubscribe.",
        } as const;
        res.status(403).json({
          success: false,
          error: {
            code: codeByState[accessState],
            message: messageByState[accessState],
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }
    }

    next();

  } catch (error) {
    logger.error('Authentication failed:', error);

    if (error instanceof Error) {
      if (error.message.includes('expired')) {
        res.status(401).json({
          success: false,
          error: {
            code: 'TOKEN_EXPIRED',
            message: 'Access token has expired',
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }

      if (error.message.includes('Invalid')) {
        res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_TOKEN',
            message: 'Invalid access token',
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'AUTHENTICATION_ERROR',
        message: 'Authentication failed',
        timestamp: new Date().toISOString(),
      },
    });
  }
};

/**
 * Authorization middleware factory
 * Creates middleware that checks if user has required role(s)
 */
export const authorize = (...allowedRoles: EffectiveRole[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: {
          code: 'NOT_AUTHENTICATED',
          message: 'User not authenticated',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Check if user's role is in allowed roles
    let hasAccess = allowedRoles.includes(req.user.role);

    // If coordinator is in allowed roles and user has isCoordinator flag, grant access
    if (!hasAccess && allowedRoles.includes('coordinator') && req.user.isCoordinator) {
      hasAccess = true;
    }

    if (!hasAccess) {
      logger.warn(`Unauthorized access attempt by ${req.user.email} (${req.user.role}) to ${req.path}`);

      res.status(403).json({
        success: false,
        error: {
          code: 'INSUFFICIENT_PERMISSIONS',
          message: 'Insufficient permissions to access this resource',
          details: {
            requiredRoles: allowedRoles,
            userRole: req.user.role,
          },
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    next();
  };
};

/**
 * Permission-based authorization middleware
 * Checks if user has specific permission
 */
export const requirePermission = (permission: string) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: {
          code: 'NOT_AUTHENTICATED',
          message: 'User not authenticated',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const userPermissions = getUserPermissions(req.user.role, req.user.isCoordinator);

    if (!userPermissions.includes(permission)) {
      logger.warn(`Permission denied for ${req.user.email}: ${permission}`);

      res.status(403).json({
        success: false,
        error: {
          code: 'PERMISSION_DENIED',
          message: `Permission denied: ${permission}`,
          details: {
            requiredPermission: permission,
            userPermissions,
          },
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    next();
  };
};

/**
 * Optional authentication middleware
 * Attaches user to request if token is valid, but doesn't fail if no token
 */
export const optionalAuth = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  try {
    const token = extractTokenFromHeader(req.headers.authorization);

    if (!token) {
      next();
      return;
    }

    // Verify token
    const payload = verifyAccessToken(token);

    const ctx = await getAuthContext(payload.userId);
    if (ctx) {
      req.user = { ...ctx };
    }

    next();

  } catch (error) {
    // Don't fail on optional auth errors, just continue without user
    logger.debug('Optional auth failed:', error);
    next();
  }
};

/**
 * Resource ownership middleware
 * Checks if user owns the resource or has admin privileges
 */
export const requireOwnership = (resourceUserIdField: string = 'userId') => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: {
          code: 'NOT_AUTHENTICATED',
          message: 'User not authenticated',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Admin can access any resource
    if (req.user.role === 'admin') {
      next();
      return;
    }

    // Check ownership based on request parameters or body
    const resourceUserId = req.params[resourceUserIdField] || req.body[resourceUserIdField];

    if (!resourceUserId) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_RESOURCE_ID',
          message: `Missing ${resourceUserIdField} in request`,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    if (resourceUserId !== req.user.id) {
      logger.warn(`Ownership check failed for ${req.user.email}: ${resourceUserId} !== ${req.user.id}`);

      res.status(403).json({
        success: false,
        error: {
          code: 'NOT_RESOURCE_OWNER',
          message: 'You can only access your own resources',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    next();
  };
};

/**
 * Get user permissions based on role. MD14: an institute-admin who also
 * holds the coordinator flag gets the union of both lists — the base role
 * is never coerced to 'coordinator' (see roleService.ts), so without this
 * the coordinator-only permissions (projects:approve, grades:publish, etc.)
 * would be unreachable through this helper for a dual-role user.
 */
function getUserPermissions(role: string, isCoordinator?: boolean): string[] {
  const permissions: { [key: string]: string[] } = {
    student: [
      'assessments:read',
      'submissions:create',
      'submissions:read:own',
      'grades:read:own',
    ],
    faculty: [
      'assessments:create',
      'assessments:read',
      'assessments:update:own',
      'assessments:delete:own',
      'submissions:read',
      'grades:create',
      'grades:update',
      'grades:read',
    ],
    coordinator: [
      'assessments:create',
      'assessments:read',
      'assessments:update',
      'assessments:delete',
      'submissions:read',
      'grades:create',
      'grades:update',
      'grades:read',
      'grades:publish',
      'projects:approve',
      'projects:reject',
      'windows:manage',
      'evaluations:publish',
    ],
    admin: [
      'users:read',
      'users:update',
      'users:delete',
      'assessments:read',
      'assessments:delete',
      'submissions:read',
      'grades:read',
      'reports:read',
      'system:manage',
      'eligibility:import',
      'faculty:manage',
    ],
    // M1/MD7: institute-locked subset of admin's surfaces — term plan,
    // eligibility upload, control panel. No 'system:manage' (that's
    // SystemConfig, not granted per MD7) and no 'users:delete'
    // (institute-admin's user management is M3's scoped view, not this
    // generic admin permission set).
    'institute-admin': [
      'users:read',
      'users:update',
      'assessments:read',
      'submissions:read',
      'grades:read',
      'reports:read',
      'eligibility:import',
      'faculty:manage',
    ],
  };

  const base = permissions[role] || [];
  if (role === 'institute-admin' && isCoordinator) {
    return Array.from(new Set([...base, ...permissions.coordinator]));
  }
  return base;
}