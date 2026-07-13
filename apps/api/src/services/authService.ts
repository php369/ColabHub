import { User } from '../models/User';
import { config } from '../config/environment';
import { getEffectiveSystemConfig } from './systemConfigService';
import { logger } from '../utils/logger';

/**
 * Effective roles (P1): base User.role plus 'coordinator', which is a faculty
 * flag (isCoordinator) surfaced as an effective role for RBAC convenience.
 * Project-type membership is NOT a role — it resolves through Enrollment.
 */
export type EffectiveRole = 'student' | 'faculty' | 'coordinator' | 'admin' | 'view-only';

export interface AuthResult {
  isAuthorized: boolean;
  role: EffectiveRole;
  error?: {
    code: string;
    message: string;
    guidance?: string;
  };
  user?: any;
}

/**
 * Check if user is authorized based on User model
 * @param email - User email address
 * @returns Authorization result with role and error details
 */
export async function checkUserAuthorization(email: string): Promise<AuthResult> {
  try {
    // Check if user is admin
    if (config.ADMIN_EMAIL && email === config.ADMIN_EMAIL) {
      logger.info(`Admin access granted for: ${email}`);
      return {
        isAuthorized: true,
        role: 'admin'
      };
    }

    // Check User model for authorization
    const user = await User.findOne({ email: email.toLowerCase() });

    if (user) {
      // Coordinator is an effective role derived from the faculty flag (D10)
      let role: EffectiveRole = user.role;
      if (user.isCoordinator && user.role === 'faculty') {
        role = 'coordinator';
      }

      logger.info(`Access granted for: ${email} (${role})`);
      return {
        isAuthorized: true,
        role,
        user
      };
    }

    // User not found - provide guidance sourced from SystemConfig (no hardcoded institution specifics)
    const guidance = await generateGuidanceMessage(email);

    logger.warn(`Access denied for: ${email} - user not found in database`);
    return {
      isAuthorized: false,
      role: 'student', // Default role for error response
      error: {
        code: 'NOT_ELIGIBLE',
        message: 'You are currently not eligible to access the portal',
        guidance
      }
    };

  } catch (error) {
    logger.error('Authorization check failed:', error);
    return {
      isAuthorized: false,
      role: 'student',
      error: {
        code: 'AUTHORIZATION_ERROR',
        message: 'Failed to check user authorization'
      }
    };
  }
}

/**
 * Guidance for unauthorized users. Institution specifics (name, email domains)
 * come from SystemConfig — never hardcoded (D1).
 */
async function generateGuidanceMessage(email: string): Promise<string> {
  try {
    const systemConfig = await getEffectiveSystemConfig();
    const domains = systemConfig.allowedEmailDomains ?? [];
    const emailDomain = email.split('@')[1]?.toLowerCase();

    if (domains.length > 0 && emailDomain && !domains.includes(emailDomain)) {
      const domainList = domains.map(d => `@${d}`).join(' or ');
      return `Please use your official ${systemConfig.instituteName} email address (${domainList}) to access the portal.`;
    }

    return 'Your email is not on the eligibility list for the current term. Please contact the academic office to verify your enrollment or faculty status.';
  } catch {
    return 'Please contact the academic office to verify your eligibility for the current term.';
  }
}
