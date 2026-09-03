import { PlatformOnboardingConfig } from '../models/PlatformOnboardingConfig';
import { logger } from '../utils/logger';

/**
 * The global-admin's master switch for self-serve institute onboarding
 * (PlatformOnboardingConfig singleton). One tiny indexed `findById('singleton')`
 * per call — deliberately **not** cached: the funnel routes it guards are all
 * IP-rate-limited and low-volume, and a cache would introduce a "flipped the
 * toggle, nothing happened for N seconds" gap plus an invalidation burden.
 */

export interface PlatformOnboardingConfigView {
  enabled: boolean;
  note?: string;
  updatedByEmail?: string;
  updatedAt?: string;
}

/**
 * True unless the owner has explicitly paused onboarding. **Fails open**: a
 * missing doc (fresh deployment), a malformed doc, or any DB read failure all
 * resolve to `true`. Mirrors emailAdapter.ts's "proceed as if unset" on a
 * failed override read — failing closed here would silently kill the funnel
 * platform-wide during a Mongo blip, and there is no money risk in failing
 * open because the funnel's own writes hit the same DB that just failed.
 */
export async function isOnboardingEnabled(): Promise<boolean> {
  try {
    const doc = await PlatformOnboardingConfig.findById('singleton').lean();
    if (!doc) return true;
    return doc.enabled !== false;
  } catch (error) {
    logger.error('Failed to read PlatformOnboardingConfig — proceeding as if onboarding is enabled:', error);
    return true;
  }
}

/**
 * Full config for the admin GET. Same fail-open contract: any read failure
 * resolves to the enabled default so the admin page renders rather than 500s.
 */
export async function getPlatformOnboardingConfig(): Promise<PlatformOnboardingConfigView> {
  try {
    const doc = await PlatformOnboardingConfig.findById('singleton').lean();
    if (!doc) return { enabled: true };
    return {
      enabled: doc.enabled !== false,
      note: doc.note,
      updatedByEmail: doc.updatedByEmail,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : undefined,
    };
  } catch (error) {
    logger.error('Failed to read PlatformOnboardingConfig for admin view — returning enabled default:', error);
    return { enabled: true };
  }
}
