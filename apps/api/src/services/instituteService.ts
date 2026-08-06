import { Institute, IInstitute } from '../models/Institute';
import { logger } from '../utils/logger';

/**
 * Institute (tenant) resolution — GD7's hardest mechanism: figuring out which
 * institute an email belongs to *before* any User document exists (Google
 * OAuth callback for a brand-new user, or a pre-provisioning eligibility
 * upload/admin add). Resolution is by domain match against `emailDomains` on
 * approved/active institutes only — pending/rejected/suspended institutes
 * never resolve a login.
 */

const CACHE_TTL_MS = 60_000;
const RESOLVABLE_STATUSES = ['approved', 'active'] as const;

let cachedInstitutes: IInstitute[] | null = null;
let cachedAt = 0;

export function invalidateInstituteCache(): void {
  cachedInstitutes = null;
  cachedAt = 0;
}

async function getResolvableInstitutes(): Promise<IInstitute[]> {
  const now = Date.now();
  if (cachedInstitutes && now - cachedAt < CACHE_TTL_MS) {
    return cachedInstitutes;
  }

  try {
    cachedInstitutes = await Institute.find({ status: { $in: RESOLVABLE_STATUSES } });
    cachedAt = now;
    return cachedInstitutes;
  } catch (error) {
    logger.error('Failed to load Institute list for resolution, using last known value:', error);
    return cachedInstitutes ?? [];
  }
}

/** Resolves the tenant for an email by domain match. Null when no approved/active institute claims that domain. */
export async function resolveInstituteByEmail(email: string): Promise<IInstitute | null> {
  const domain = email.trim().toLowerCase().split('@')[1];
  if (!domain) return null;

  const institutes = await getResolvableInstitutes();
  return institutes.find(inst => inst.emailDomains.includes(domain)) ?? null;
}

/**
 * Bridge for write paths that need an instituteId but have no session/email
 * context yet (Term creation before G4's institute picker lands, etc.) — only
 * meaningful while exactly one institute exists. Returns null once there's
 * more than one, forcing the caller to require explicit selection instead of
 * guessing.
 */
export async function getSoleInstitute(): Promise<IInstitute | null> {
  const institutes = await getResolvableInstitutes();
  return institutes.length === 1 ? institutes[0] : null;
}

export async function getInstituteById(instituteId: string): Promise<IInstitute | null> {
  return Institute.findById(instituteId);
}
