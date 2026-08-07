import mongoose from 'mongoose';
import { SystemConfig, ISystemConfig } from '../models/SystemConfig';
import { logger } from '../utils/logger';
import { resolveInstituteByEmail, getSoleInstitute, getResolvableInstitutes } from './instituteService';
import { matchesAnyDomain } from '../utils/emailDomain';

/**
 * Cached access to per-institute SystemConfig docs (GD7).
 * All email-domain / allowlist / institution decisions must flow through here (D1, D2),
 * scoped by instituteId wherever the caller has one.
 */

const CACHE_TTL_MS = 60_000;

const cache = new Map<string, { doc: ISystemConfig | null; cachedAt: number }>();

/**
 * Bootstrap fallback used only when no SystemConfig document exists yet for
 * an institute (fresh deployment before the seed/migration script runs).
 * TODO(P1): remove once seeding is a mandatory deployment step.
 */
/**
 * Default research-area catalogue applied when the admin hasn't customised one
 * (P3). Also used by the seed script; admins edit the persisted list.
 */
export const DEFAULT_RESEARCH_AREAS = [
  'Artificial Intelligence',
  'Machine Learning',
  'Data Science',
  'Generative AI / LLMs',
  'Web Development',
  'Mobile App Development',
  'Cloud Computing',
  'Cybersecurity',
  'Blockchain & Web3',
  'IoT',
  'Robotics',
  'Computer Vision',
  'NLP',
  'Software Engineering',
  'DevOps',
  'Database Systems',
  'Computer Networks',
  'UI/UX & HCI',
  'HealthTech',
  'Other',
];

/** Values used only for the SRM-AP institute's own migration (G0) — not a global default anymore. */
export const BOOTSTRAP_DEFAULTS = {
  instituteName: 'SRM University-AP',
  instituteShortName: 'SRM-AP',
  allowedEmailDomains: ['srmap.edu.in'],
  allowlistEmails: [] as string[],
  projectIdPatternDefault: '{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}',
  researchAreas: DEFAULT_RESEARCH_AREAS,
  timezone: 'Asia/Kolkata',
};

/** Generic fallback for callers with no resolvable institute context at all (anonymous, ambiguous multi-institute). Never institution-specific. */
const GENERIC_FALLBACK_NAME = 'the university';

export interface EffectiveSystemConfig {
  instituteName: string;
  instituteShortName?: string;
  logoUrl?: string;
  timezone: string;
  supportEmail?: string;
  allowedEmailDomains: string[];
  allowlistEmails: string[];
  defaultMinCharLimits: Record<string, number>;
  projectIdPatternDefault: string;
  researchAreas: string[];
  featureToggles: Record<string, boolean>;
  notificationChannels: Record<string, { inApp: boolean; email: boolean; emailMode?: 'immediate' | 'digest' }>;
  notificationRetention: { readDays: number; allDays: number };
  /** false when serving a fallback because no document exists yet / no institute resolved */
  persisted: boolean;
}

export const DEFAULT_NOTIFICATION_RETENTION = { readDays: 90, allDays: 180 };

/** Clears one institute's cached config, or the whole cache when called with no argument. */
export function invalidateSystemConfigCache(instituteId?: string | mongoose.Types.ObjectId): void {
  if (!instituteId) {
    cache.clear();
    return;
  }
  cache.delete(instituteId.toString());
}

/** Raw per-institute document (or null if not seeded yet), cached for CACHE_TTL_MS. */
export async function getSystemConfigDoc(instituteId: string | mongoose.Types.ObjectId): Promise<ISystemConfig | null> {
  const key = instituteId.toString();
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    return cached.doc;
  }

  try {
    const doc = await SystemConfig.findOne({ instituteId: key });
    cache.set(key, { doc, cachedAt: now });
    return doc;
  } catch (error) {
    logger.error(`Failed to load SystemConfig for institute ${key}, using last known value:`, error);
    return cached?.doc ?? null;
  }
}

function docToEffectiveConfig(doc: ISystemConfig): EffectiveSystemConfig {
  return {
    instituteName: doc.instituteName,
    instituteShortName: doc.instituteShortName,
    logoUrl: doc.logoUrl,
    timezone: doc.timezone || BOOTSTRAP_DEFAULTS.timezone,
    supportEmail: doc.supportEmail,
    allowedEmailDomains: doc.allowedEmailDomains,
    allowlistEmails: doc.allowlistEmails,
    defaultMinCharLimits: Object.fromEntries(doc.defaultMinCharLimits ?? new Map()),
    projectIdPatternDefault: doc.projectIdPatternDefault,
    researchAreas: doc.researchAreas?.length ? doc.researchAreas : DEFAULT_RESEARCH_AREAS,
    featureToggles: Object.fromEntries(doc.featureToggles ?? new Map()),
    notificationChannels: Object.fromEntries(
      (doc.notificationChannels ?? []).map((r) => [r.templateKey, { inApp: r.inApp, email: r.email, emailMode: r.emailMode }])
    ),
    notificationRetention: doc.notificationRetention ?? DEFAULT_NOTIFICATION_RETENTION,
    persisted: true,
  };
}

function genericFallback(): EffectiveSystemConfig {
  return {
    instituteName: GENERIC_FALLBACK_NAME,
    allowedEmailDomains: [],
    allowlistEmails: [],
    defaultMinCharLimits: {},
    projectIdPatternDefault: BOOTSTRAP_DEFAULTS.projectIdPatternDefault,
    researchAreas: DEFAULT_RESEARCH_AREAS,
    featureToggles: {},
    notificationChannels: {},
    notificationRetention: DEFAULT_NOTIFICATION_RETENTION,
    timezone: BOOTSTRAP_DEFAULTS.timezone,
    persisted: false,
  };
}

/**
 * Config with fallback applied — safe to read from any code path.
 * - With an instituteId: that institute's config, or bootstrap defaults if unseeded yet.
 * - Without one: falls back to the sole institute's config while exactly one institute
 *   exists (preserves pre-multi-tenant behavior for callers with no session, e.g. public
 *   branding pages); once a second institute is provisioned, ambiguous no-context calls
 *   get the generic, non-institution-specific fallback instead of guessing a tenant.
 */
export async function getEffectiveSystemConfig(instituteId?: string | mongoose.Types.ObjectId): Promise<EffectiveSystemConfig> {
  let resolvedId = instituteId;

  if (!resolvedId) {
    const sole = await getSoleInstitute();
    if (!sole) {
      return genericFallback();
    }
    resolvedId = sole._id;
  }

  const doc = await getSystemConfigDoc(resolvedId);
  if (!doc) {
    return { ...genericFallback(), ...BOOTSTRAP_DEFAULTS, persisted: false };
  }

  return docToEffectiveConfig(doc);
}

/**
 * An email may sign in / exist as a user when its domain is in that
 * institute's allowedEmailDomains OR the exact address is in allowlistEmails (D2).
 * When instituteId is omitted, the institute is resolved by email domain first
 * (GD7) — used by write paths that don't yet have a User document to read
 * instituteId off (pre-provisioning, first-ever login).
 */
export async function isEmailAllowed(email: string, instituteId?: string | mongoose.Types.ObjectId): Promise<boolean> {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();

  let resolvedId = instituteId;
  if (!resolvedId) {
    // Domain match first (covers the common case and multi-institute ambiguity
    // correctly). An allowlisted address can legitimately sit on a domain no
    // institute claims (that's the point of allowlistEmails) — while exactly
    // one institute exists, fall back to it rather than rejecting outright.
    const institute = await resolveInstituteByEmail(normalized);
    resolvedId = institute?._id ?? (await getSoleInstitute())?._id;

    // G2 landmine (flagged in GENERALIZATION_STATUS.md's prerequisite note):
    // once a second institute exists and the address's domain matches none of
    // them (config.ADMIN_EMAIL on a personal address is the concrete case —
    // it's on SRM-AP's allowlistEmails today), the two fallbacks above both
    // come back empty. Scan every resolvable institute's allowlist before
    // giving up, rather than failing an address that some institute has
    // explicitly allowlisted just because it's now tenant-ambiguous.
    if (!resolvedId) {
      const institutes = await getResolvableInstitutes();
      for (const inst of institutes) {
        const cfg = await getEffectiveSystemConfig(inst._id);
        if (cfg.allowlistEmails.some(e => e.toLowerCase() === normalized)) {
          return true;
        }
      }
      return false;
    }
  }

  const config = await getEffectiveSystemConfig(resolvedId);

  if (config.allowlistEmails.some(e => e.toLowerCase() === normalized)) {
    return true;
  }

  const domain = normalized.split('@')[1];
  if (!domain) return false;
  return matchesAnyDomain(domain, config.allowedEmailDomains);
}
