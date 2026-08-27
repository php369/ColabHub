import { User } from '../models/User';
import { getEffectiveSystemConfig } from './systemConfigService';
import { resolveInstituteByEmail } from './instituteService';
import { logger } from '../utils/logger';
import { matchesAnyDomain } from '../utils/emailDomain';
import { isGlobalAdminEmail } from '../utils/globalAdmin';

/**
 * Effective roles (P1): base User.role plus 'coordinator', which is a faculty
 * flag (isCoordinator) surfaced as an effective role for RBAC convenience.
 * Project-type membership is NOT a role — it resolves through Enrollment.
 */
export type EffectiveRole = 'student' | 'faculty' | 'coordinator' | 'admin' | 'view-only' | 'institute-admin';

export interface AuthResult {
  isAuthorized: boolean;
  role: EffectiveRole;
  /** Absent for admin — cross-institute by design (GD8). Set for every other role. */
  instituteId?: string;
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
    // Check if user is the global (cross-institute, GD8) admin. This branch stays
    // ABOVE the User lookup: if a tenant-scoped User doc ever exists for this
    // address, global-admin still wins. isGlobalAdminEmail trims + lower-cases,
    // so a differently-cased Google email claim still matches. See utils/globalAdmin.ts.
    if (isGlobalAdminEmail(email)) {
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

      // G0: resolve institute if the existing doc predates institute provisioning
      // (pre-migration pending user, or a pre-G1 write path) — the auth.ts caller
      // persists this back onto the User doc so it's a one-time resolution.
      let instituteId = user.instituteId?.toString();
      if (!instituteId && role !== 'admin') {
        const institute = await resolveInstituteByEmail(email);
        instituteId = institute?._id.toString();
      }

      logger.info(`Access granted for: ${email} (${role})`);
      return {
        isAuthorized: true,
        role,
        instituteId,
        user
      };
    }

    // G0: brand-new user — resolve their institute by email domain before
    // rejecting, so the guidance message and (via the auth.ts caller) the
    // new User doc both know which tenant this is.
    const institute = await resolveInstituteByEmail(email);

    // User not found - provide guidance sourced from SystemConfig (no hardcoded institution specifics)
    const guidance = await generateGuidanceMessage(email, institute?._id.toString());

    logger.warn(`Access denied for: ${email} - user not found in database`);
    return {
      isAuthorized: false,
      role: 'student', // Default role for error response
      instituteId: institute?._id.toString(),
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
async function generateGuidanceMessage(email: string, instituteId?: string): Promise<string> {
  try {
    const systemConfig = await getEffectiveSystemConfig(instituteId);
    const domains = systemConfig.allowedEmailDomains ?? [];
    const emailDomain = email.split('@')[1]?.toLowerCase();

    if (domains.length > 0 && emailDomain && !matchesAnyDomain(emailDomain, domains)) {
      return `Please make sure you are signing in with an authorized institutional email account. If you're looking to bring this platform to your university or campus, reach out to me directly at hello@colabhub.in.`;
    }

    return 'Your email is not currently listed on the active eligibility roster. If your institution is interested in adopting our platform or you need access granted, please reach out to me directly at hello@colabhub.in.';
  } catch {
    return 'Your email is not currently listed on the active eligibility roster. Please get in touch with me directly at hello@colabhub.in for access and onboarding.';
  }
}
