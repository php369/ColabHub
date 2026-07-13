import { SystemConfig, ISystemConfig } from '../models/SystemConfig';
import { logger } from '../utils/logger';

/**
 * Cached access to the SystemConfig singleton.
 * All email-domain / allowlist / institution decisions must flow through here (D1, D2).
 */

const CACHE_TTL_MS = 60_000;

let cachedConfig: ISystemConfig | null = null;
let cachedAt = 0;

/**
 * Bootstrap fallback used only when no SystemConfig document exists yet
 * (fresh deployment before the seed script runs). Values match the current
 * SRM deployment so auth keeps working; the seed script persists the real config.
 * TODO(P1): remove once seeding is a mandatory deployment step.
 */
export const BOOTSTRAP_DEFAULTS = {
  instituteName: 'SRM University-AP',
  instituteShortName: 'SRM-AP',
  allowedEmailDomains: ['srmap.edu.in'],
  allowlistEmails: [] as string[],
  projectIdPatternDefault: '{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}',
};

export interface EffectiveSystemConfig {
  instituteName: string;
  instituteShortName?: string;
  logoUrl?: string;
  allowedEmailDomains: string[];
  allowlistEmails: string[];
  defaultMinCharLimits: Record<string, number>;
  projectIdPatternDefault: string;
  featureToggles: Record<string, boolean>;
  /** false when serving BOOTSTRAP_DEFAULTS because no document exists yet */
  persisted: boolean;
}

export function invalidateSystemConfigCache(): void {
  cachedConfig = null;
  cachedAt = 0;
}

/** Raw singleton document (or null if not seeded yet), cached for CACHE_TTL_MS. */
export async function getSystemConfigDoc(): Promise<ISystemConfig | null> {
  const now = Date.now();
  if (cachedConfig && now - cachedAt < CACHE_TTL_MS) {
    return cachedConfig;
  }

  try {
    cachedConfig = await SystemConfig.findOne({ key: 'system' });
    cachedAt = now;
    return cachedConfig;
  } catch (error) {
    logger.error('Failed to load SystemConfig, using last known value:', error);
    return cachedConfig;
  }
}

/** Config with bootstrap fallback applied — safe to read from any code path. */
export async function getEffectiveSystemConfig(): Promise<EffectiveSystemConfig> {
  const doc = await getSystemConfigDoc();

  if (!doc) {
    return {
      ...BOOTSTRAP_DEFAULTS,
      defaultMinCharLimits: {},
      featureToggles: {},
      persisted: false,
    };
  }

  return {
    instituteName: doc.instituteName,
    instituteShortName: doc.instituteShortName,
    logoUrl: doc.logoUrl,
    allowedEmailDomains: doc.allowedEmailDomains,
    allowlistEmails: doc.allowlistEmails,
    defaultMinCharLimits: Object.fromEntries(doc.defaultMinCharLimits ?? new Map()),
    projectIdPatternDefault: doc.projectIdPatternDefault,
    featureToggles: Object.fromEntries(doc.featureToggles ?? new Map()),
    persisted: true,
  };
}

/**
 * An email may sign in / exist as a user when its domain is in
 * allowedEmailDomains OR the exact address is in allowlistEmails (D2).
 */
export async function isEmailAllowed(email: string): Promise<boolean> {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  const config = await getEffectiveSystemConfig();

  if (config.allowlistEmails.some(e => e.toLowerCase() === normalized)) {
    return true;
  }

  const domain = normalized.split('@')[1];
  if (!domain) return false;
  return config.allowedEmailDomains.some(d => d.toLowerCase() === domain);
}
