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
        message: 'Oops... You are not authorized to access this portal',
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
 * Guidance for unauthorized users. Directs users directly to hello@colabhub.in for access & onboarding.
 */
async function generateGuidanceMessage(email: string): Promise<string> {
  try {
    const systemConfig = await getEffectiveSystemConfig();
    const domains = systemConfig.allowedEmailDomains ?? [];
    const emailDomain = email.split('@')[1]?.toLowerCase();

    if (domains.length > 0 && emailDomain && !domains.includes(emailDomain)) {
      return `Please make sure you are signing in with an authorized institutional email account. If you're looking to bring this platform to your university or campus, reach out to me directly at hello@colabhub.in.`;
    }

    return 'Your email is not currently listed on the active eligibility roster. If your institution is interested in adopting our platform or you need access granted, please reach out to me directly at hello@colabhub.in.';
  } catch {
    return 'Your email is not currently listed on the active eligibility roster. Please get in touch with me directly at hello@colabhub.in for access and onboarding.';
  }
}
