import { IInstitute } from '../models/Institute';
import { SystemConfig } from '../models/SystemConfig';
import { User } from '../models/User';
import { invalidateInstituteCache, isDnsVerificationComplete } from './instituteService';
import { invalidateSystemConfigCache, DEFAULT_RESEARCH_AREAS, BOOTSTRAP_DEFAULTS } from './systemConfigService';
import { sendNotification } from './notifications/notificationService';
import { audit } from './auditService';

/**
 * M2: the two payment/DNS state-machine side-effect functions that create real login-capable
 * state (SystemConfig, institute-admin User, the frozen->active flip). Deliberately its own file
 * rather than living in instituteService.ts or notificationService.ts — both of those already
 * import from each other/one another's siblings (systemConfigService -> instituteService,
 * notificationService -> instituteService), and this needs all three, so colocating it there
 * would create an import cycle.
 */

/**
 * Called from webhookService's cycle-1 charge handler, before the accessState flip (G14 ordering:
 * dependent records before the flip). Idempotent across webhook retries: guarded on
 * `institute.status !== 'active'`, and both the SystemConfig write (upsert) and the User write
 * (find-or-create, never overwrites an existing account) are themselves safe to repeat.
 */
export async function provisionInstituteOnFirstPayment(institute: IInstitute): Promise<void> {
  if (institute.status === 'active') return;

  await SystemConfig.findOneAndUpdate(
    { instituteId: institute._id },
    {
      $setOnInsert: {
        instituteId: institute._id,
        instituteName: institute.name,
        instituteShortName: institute.shortName,
        logoUrl: institute.logoUrl,
        timezone: institute.timezone,
        supportEmail: institute.pointOfContact?.email,
        allowedEmailDomains: institute.emailDomains,
        projectIdPatternDefault: BOOTSTRAP_DEFAULTS.projectIdPatternDefault,
        researchAreas: DEFAULT_RESEARCH_AREAS,
      },
    },
    { upsert: true, setDefaultsOnInsert: true },
  );
  invalidateSystemConfigCache(institute._id);

  const pocEmail = institute.pointOfContact?.email?.toLowerCase();
  if (pocEmail) {
    const existing = await User.findOne({ email: pocEmail });
    if (!existing) {
      await User.create({
        googleId: `pending-${pocEmail}`,
        email: pocEmail,
        name: institute.pointOfContact?.name,
        role: 'institute-admin',
        instituteId: institute._id,
      });
    } else if (!existing.instituteId && existing.role !== 'admin') {
      // Same "fill only what's missing" discipline as G0's institute-resolution self-heal —
      // never clobber an existing role/institute assignment on a pre-existing account.
      existing.instituteId = institute._id;
      existing.role = 'institute-admin';
      await existing.save();
    }
  }

  // `plan` is the confirmed/paid tier (vs. `requestedTier`, set pre-payment) — this is the one
  // place it's ever assigned, matching the field's own doc comment on Institute.ts.
  if (institute.requestedTier && !institute.plan) {
    institute.plan = institute.requestedTier;
  }
  institute.status = 'active';
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'institute.provisioned-on-payment',
    entity: 'Institute',
    entityId: institute._id,
    after: { status: institute.status },
  });
}

/**
 * Shared by both the public (token-scoped) and authenticated (institute-admin-scoped) DNS-verify
 * routes — a POC who still has the original enrollment link, or the institute-admin working from
 * the frozen-dashboard modal, both need the same frozen-pending-dns -> active transition and
 * welcome email, exactly once.
 */
export async function unlockInstituteIfDnsComplete(institute: IInstitute): Promise<boolean> {
  if (institute.accessState !== 'frozen-pending-dns') return false;
  if (!isDnsVerificationComplete(institute)) return false;

  institute.accessState = 'active';
  if (!institute.firstActivatedAt) institute.firstActivatedAt = new Date();
  await institute.save();
  invalidateInstituteCache();

  await audit({
    action: 'institute.unlocked-dns-verified',
    entity: 'Institute',
    entityId: institute._id,
    after: { accessState: institute.accessState },
  });

  if (institute.pointOfContact?.email) {
    await sendNotification({
      email: institute.pointOfContact.email,
      templateKey: 'enrollment.welcome',
      data: { instituteName: institute.name },
      channels: ['email'],
    });
  }

  return true;
}
