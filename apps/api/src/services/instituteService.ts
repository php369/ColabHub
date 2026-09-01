import dns from 'dns';
import mongoose from 'mongoose';
import { randomBytes } from 'crypto';
import { Institute, IInstitute, IIdFormat, InstituteAccessState } from '../models/Institute';
import { User } from '../models/User';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { Project } from '../models/Project';
import { logger } from '../utils/logger';
import { matchesAnyDomain } from '../utils/emailDomain';
import { CustomError } from '../middleware/errorHandler';

/**
 * Institute (tenant) resolution — GD7's hardest mechanism: figuring out which
 * institute an email belongs to *before* any User document exists (Google
 * OAuth callback for a brand-new user, or a pre-provisioning eligibility
 * upload/admin add). Resolution is by domain match against `emailDomains` on
 * approved/active institutes only — pending/rejected/suspended institutes
 * never resolve a login.
 */

const CACHE_TTL_MS = 60_000;
/**
 * Exported so callers doing their own direct (uncached) Institute lookup —
 * e.g. admin.ts's POST /users/add validating an explicitly-selected
 * instituteId — can apply the same resolvability gate as every cached path
 * here, instead of accepting a `pending` institute that has no SystemConfig
 * yet (created at G2 approve time), which would silently no-op the domain
 * check the caller thinks it's enforcing.
 */
export const RESOLVABLE_STATUSES = ['approved', 'active'] as const;

let cachedInstitutes: IInstitute[] | null = null;
let cachedAt = 0;

export function invalidateInstituteCache(): void {
  cachedInstitutes = null;
  cachedAt = 0;
}

/**
 * Approved/active institutes only — exported so systemConfigService's
 * isEmailAllowed can scan every resolvable institute's allowlist when the
 * caller has no single resolvable institute (e.g. an allowlisted
 * non-institutional address, or config.ADMIN_EMAIL, once >1 institute exists).
 */
export async function getResolvableInstitutes(): Promise<IInstitute[]> {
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
  return institutes.find(inst => matchesAnyDomain(domain, inst.emailDomains)) ?? null;
}

export interface PendingOnboardingForPoc {
  instituteName: string;
  requestedTier: 'standard' | 'institution';
  /**
   * Institution tier only: `adminSetPrice` is stamped → the deal has been priced and the
   * tokenized payment link emailed to the POC. Unset → still awaiting the owner's pricing.
   * Always false for Standard (fixed price, paid straight from the wizard — no review step).
   */
  paymentLinkSent: boolean;
}

/**
 * The submitted-but-not-yet-provisioned onboarding request for which `email` is the exact
 * point of contact. Lets the OAuth routes replace the generic "not authorized" rejection with
 * a "your request is in review" screen for the one person legitimately caught in the window
 * between submitting the onboarding form and their institute going live — after which a real
 * institute-admin User exists and the normal login path takes over.
 *
 * Deliberately narrow:
 *  - the address must equal `pointOfContact.email` exactly (case-insensitively — the field is
 *    schema-lowercased, the regex guards any legacy row that isn't). A colleague at the same
 *    email domain is NOT the POC and still gets the generic screen.
 *  - `status: 'pending'` + `submittedAt` set + a self-serve `requestedTier`. All three live in
 *    the query so a `findOne` can only ever return a fully-qualifying row (an earlier abandoned
 *    draft for the same POC can't shadow the real one).
 *  - both tiers: Standard pays from the wizard, Institution waits on the owner's price, but in
 *    both cases a sign-in before payment should explain itself rather than read as "rejected".
 *
 * Never throws — any lookup failure resolves to `null`, leaving the caller's normal rejection
 * untouched.
 */
export async function findPendingOnboardingForPoc(email: string): Promise<PendingOnboardingForPoc | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return null;
  const exact = new RegExp(`^${escapeRegExp(normalized)}$`, 'i');

  try {
    const institute = await Institute.findOne({
      status: 'pending',
      submittedAt: { $ne: null },
      requestedTier: { $in: ['standard', 'institution'] },
      'pointOfContact.email': exact,
    })
      .select('name requestedTier adminSetPrice')
      .lean();

    if (institute && (institute.requestedTier === 'standard' || institute.requestedTier === 'institution')) {
      return {
        instituteName: (institute.name || '').trim() || 'your institute',
        requestedTier: institute.requestedTier,
        paymentLinkSent: institute.requestedTier === 'institution' && typeof institute.adminSetPrice === 'number',
      };
    }

    // Miss — say why, so the login screen behaviour is debuggable from the API log alone.
    const anyByPoc = await Institute.findOne({ 'pointOfContact.email': exact })
      .select('status requestedTier submittedAt')
      .lean();
    if (anyByPoc) {
      logger.info(
        `[onboarding-in-review] ${normalized} is a POC of institute ${anyByPoc._id}, but it does not qualify `
        + `(status=${anyByPoc.status} requestedTier=${anyByPoc.requestedTier ?? 'unset'} submitted=${!!anyByPoc.submittedAt})`,
      );
    } else {
      const domain = normalized.split('@')[1];
      const byDomain = await Institute.findOne({ status: 'pending', emailDomains: domain })
        .select('pointOfContact.email requestedTier submittedAt')
        .lean();
      logger.info(
        `[onboarding-in-review] no institute has pointOfContact.email=${normalized}. `
        + (byDomain
          ? `A pending institute (${byDomain._id}) registers @${domain} with POC ${byDomain.pointOfContact?.email ?? 'unset'} `
            + `(requestedTier=${byDomain.requestedTier ?? 'unset'} submitted=${!!byDomain.submittedAt}).`
          : `No pending institute registers @${domain} either.`),
      );
    }
    return null;
  } catch (err) {
    logger.warn(
      `[onboarding-in-review] lookup for ${normalized} failed: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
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

/**
 * Same lookup, but served from getResolvableInstitutes()'s 60s cache when
 * possible — a caller's own instituteId is virtually always in that list
 * (approved/active is a prerequisite for having logged in at all). Falls back
 * to an uncached read only for the rare case it isn't (a since-suspended
 * institute, or a status this list deliberately excludes). Use this on
 * request-hot paths (e.g. /public/institute-info, hit on every page load);
 * use getInstituteById directly where correctness against the latest write
 * matters more than avoiding a query (e.g. right after G2's approve).
 */
export async function getInstituteByIdCached(instituteId: string): Promise<IInstitute | null> {
  const cached = (await getResolvableInstitutes()).find(inst => inst._id.toString() === instituteId);
  if (cached) return cached;
  return getInstituteById(instituteId);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** `#` = digit, `@` = letter, `*` = digit-or-letter — anything else is a literal. */
const MASK_PLACEHOLDERS: Record<string, string> = {
  '#': '\\d',
  '@': '[A-Za-z]',
  '*': '[A-Za-z0-9]',
};

/**
 * A placeholder may be immediately followed by a `{min,max}` (or exact
 * `{n}`) quantifier to express a variable-length run — registration/employee
 * IDs aren't always a fixed length (e.g. "AP#{8,9}" for "AP" then 8 or 9
 * digits). A bounded quantifier on a single character class is not a ReDoS
 * vector (no nested/ambiguous repetition), so this is safe to derive
 * straight from unauthenticated input same as the rest of the mask.
 */
const QUANTIFIER_RE = /^\{(\d+)(?:,(\d+))?\}/;

/**
 * Derives an anchored ^…$ regex string from an institute's own ID mask —
 * never from a client-supplied `pattern` (G2's public form is unauthenticated;
 * a submitted regex string would be a ReDoS vector). This is the single
 * source of truth `IIdFormat.pattern` is populated from, both at G2
 * submission time and here for runtime validation. Mask characters other
 * than the three placeholders above are literal and escaped, so a mask can
 * express a prefix, suffix, interleaved letters/digits, a fixed separator
 * (e.g. "AP###########", "##@@####@", "2024/CS-###"), or a variable-length
 * run via a trailing `{min,max}` quantifier on any placeholder.
 */
export function buildIdFormatPattern(mask: string): string {
  let body = '';
  let i = 0;
  while (i < mask.length) {
    const ch = mask[i];
    const cls = MASK_PLACEHOLDERS[ch];
    if (cls) {
      i++;
      const match = mask.slice(i).match(QUANTIFIER_RE);
      if (match) {
        body += cls + match[0];
        i += match[0].length;
      } else {
        body += cls;
      }
    } else {
      body += escapeRegExp(ch);
      i++;
    }
  }
  return `^${body}$`;
}

/** Tests a value against an institute's configured ID format. No format configured = no constraint (caller decides what that means). */
export function testIdFormat(value: string, format: IIdFormat | undefined | null): boolean {
  if (!format) return true;
  return new RegExp(format.pattern).test(value);
}

/**
 * G8: every `termId`-keyed collection's institute-scope join point — `Term`
 * is the one place `instituteId` is authoritative, so scoping `Window`/
 * `Panel`/`StudentEvaluation`/etc (none of which carry `instituteId`
 * themselves, unlike the G1-denormalized `Project`/`Group`/`Application`/
 * `MeetingLog`) means resolving "this institute's term ids" first, then an
 * `$in` filter. No caching (deliberately, per G1's cache-staleness incident)
 * — one indexed query, cheap enough to pay per request.
 */
export async function getTermIdsForInstitute(instituteId: string): Promise<string[]> {
  const ids = await Term.find({ instituteId }).distinct('_id');
  return ids.map(id => id.toString());
}

/**
 * G8: resolves a `TermTrack` id to its owning institute via `termId` — the
 * join point for validating a route param (`:trackId`) belongs to the
 * caller's institute, since `TermTrack` itself carries no `instituteId`.
 * Null when the track or its term doesn't exist (caller should treat that
 * the same as "not this caller's").
 */
export async function getInstituteIdForTrack(trackId: string): Promise<string | null> {
  const track = await TermTrack.findById(trackId).select('termId').lean();
  if (!track) return null;
  const term = await Term.findById(track.termId).select('instituteId').lean();
  return term?.instituteId ? term.instituteId.toString() : null;
}

/**
 * G14/GD12: TXT record host prefix for domain-ownership verification. One
 * exported constant, not a literal duplicated between this file and the
 * frontend's instruction text — those must never drift from each other.
 */
export const DNS_VERIFICATION_TXT_PREFIX = '_colabhub-verify';

const DNS_LOOKUP_TIMEOUT_MS = 5_000;
const DNS_LOOKUP_TRIES = 2;

export function generateDnsVerificationToken(): string {
  return randomBytes(20).toString('hex');
}

/**
 * Resolves `_colabhub-verify.<domain>` and checks whether any TXT record
 * matches `token` exactly. A record's value may be split into multiple
 * chunked strings by the resolver (values over 255 chars) — each record's
 * chunks are joined before comparing, against every returned record (not
 * just the first). A short timeout + limited retries on a scoped Resolver
 * (not the module-level default, which has no timeout) protect this
 * unauthenticated, network-triggering endpoint from hanging on a slow/
 * unresponsive nameserver. Never throws: ENOTFOUND/ENODATA/timeout are all
 * the normal "not published yet" outcome, not an error condition.
 */
export async function checkDnsTxtRecord(domain: string, token: string): Promise<boolean> {
  const resolver = new dns.promises.Resolver({ timeout: DNS_LOOKUP_TIMEOUT_MS, tries: DNS_LOOKUP_TRIES });
  try {
    const records = await resolver.resolveTxt(`${DNS_VERIFICATION_TXT_PREFIX}.${domain}`);
    return records.some(chunks => chunks.join('').trim() === token);
  } catch (error) {
    logger.info(`DNS TXT lookup for ${domain} did not resolve yet: ${(error as Error).message}`);
    return false;
  }
}

export interface DnsDomainStatus {
  domain: string;
  verified: boolean;
  verifiedAt?: Date;
}

/** Per-domain status for every domain currently on the institute — the display/API shape. */
export function getDnsVerificationStatus(institute: IInstitute): DnsDomainStatus[] {
  const verifiedMap = new Map((institute.dnsVerifications ?? []).map(v => [v.domain, v.verifiedAt]));
  return institute.emailDomains.map(domain => {
    const verifiedAt = verifiedMap.get(domain);
    return verifiedAt ? { domain, verified: true, verifiedAt } : { domain, verified: false };
  });
}

/**
 * The actual enforcement boundary for `approve` (GD12): set-coverage against
 * `emailDomains`, never the `dnsVerifiedAt` scalar alone — that field is a
 * convenience timestamp that could otherwise go stale if domains changed
 * after it was set. requireDnsVerification=false always passes (untouched
 * G2 behavior); an institute with no domains yet never passes.
 */
export function isDnsVerificationComplete(institute: IInstitute): boolean {
  if (!institute.requireDnsVerification) return true;
  if (institute.emailDomains.length === 0) return false;
  return getDnsVerificationStatus(institute).every(s => s.verified);
}

/**
 * Re-checks every not-yet-verified domain on the institute and appends any
 * newly-passing ones. Monotonic: an already-verified domain is never
 * re-checked, so a transient resolver failure on a later call can't
 * un-verify it ("domains that already passed stay passed"). Persists the
 * institute only when something actually changed, and returns the current
 * per-domain status either way.
 */
export async function runDnsVerificationCheck(institute: IInstitute): Promise<DnsDomainStatus[]> {
  if (!institute.dnsVerificationToken) return getDnsVerificationStatus(institute);

  const alreadyVerified = new Set((institute.dnsVerifications ?? []).map(v => v.domain));
  const toCheck = institute.emailDomains.filter(d => !alreadyVerified.has(d));

  const results = await Promise.all(
    toCheck.map(async domain => ({
      domain,
      verified: await checkDnsTxtRecord(domain, institute.dnsVerificationToken as string),
    }))
  );

  const newlyVerified = results.filter(r => r.verified);
  let changed = false;
  if (newlyVerified.length > 0) {
    institute.dnsVerifications = [
      ...(institute.dnsVerifications ?? []),
      ...newlyVerified.map(r => ({ domain: r.domain, verifiedAt: new Date() })),
    ];
    changed = true;
  }

  if (isDnsVerificationComplete(institute) && !institute.dnsVerifiedAt) {
    institute.dnsVerifiedAt = new Date();
    changed = true;
  }

  if (changed) {
    await institute.save();
  }

  return getDnsVerificationStatus(institute);
}

/**
 * M1/MD2: a missing/unset `accessState` (every legacy, pre-monetization
 * institute) is grandfathered in as 'active' — never gated. Never trust a
 * cached scalar for the gate itself; callers pass the freshest Institute doc
 * they have (authenticate uses the 60s institute cache, invalidated on every
 * write via invalidateInstituteCache(), same discipline as G14's DNS gate).
 */
/**
 * M4/MD4: the lazy half of the grace-expiry transition — re-derives `suspended-non-payment` from
 * a past-due `gracePeriodEndsAt` on every read, so the lockout is correct even if the worker job
 * (gracePeriodJob.ts) never runs. The stored `accessState` field itself stays `'overdue'` until a
 * webhook or the job actually writes `'suspended-non-payment'` — this function is the enforcement
 * authority for read paths (the gate in middleware/auth.ts), not a substitute for the write.
 */
export function getEffectiveAccessState(
  institute: Pick<IInstitute, 'accessState' | 'gracePeriodEndsAt' | 'cancelAtCycleEnd' | 'nextBillingDate' | 'continuationSubscriptionId' | 'continuationStartsAt' | 'razorpaySubscriptionId'> | null | undefined
): InstituteAccessState {
  const stored = institute?.accessState ?? 'active';
  if (stored === 'cancelled' || stored === 'suspended-non-payment') return stored;
  if (stored === 'overdue' && institute?.gracePeriodEndsAt && institute.gracePeriodEndsAt.getTime() < Date.now()) {
    return 'suspended-non-payment';
  }
  // Replacement Autopay already authorized — never treat the dying old sub as "ended".
  const continuationAuthorized = !!institute?.continuationStartsAt
    && !institute.continuationSubscriptionId
    && !!institute.razorpaySubscriptionId
    && !institute.cancelAtCycleEnd;
  if (continuationAuthorized) return stored;
  if (
    institute?.cancelAtCycleEnd
    && institute.continuationStartsAt
    && !institute.continuationSubscriptionId
    && institute.razorpaySubscriptionId
  ) {
    return stored;
  }
  if (
    institute?.cancelAtCycleEnd
    && institute.nextBillingDate
    && institute.nextBillingDate.getTime() <= Date.now()
  ) {
    return 'cancelled';
  }
  return stored;
}

/** M1/MD6: thrown by assertSeatAvailable — every user-creation path catches
 * this by class, never by string-matching a message. */
export class SeatLimitError extends CustomError {
  constructor(seatLimit: number) {
    super(
      `This institute has reached its seat limit of ${seatLimit}. Contact your institute admin to request more seats.`,
      403,
      'SEAT_LIMIT_REACHED'
    );
  }
}

/**
 * M1/MD6: the single seat-cap enforcement point, called immediately before
 * every genuinely-new User document is created (eligibility upload, admin
 * add-user, domain-match auto-provisioning at first Google login) — never
 * only displayed client-side. `seatLimit` unset (legacy institutes) means
 * uncapped. Standard is capped at 3,000; Institution is capped at the
 * seats-required figure collected at enrollment (must be > 3,000). Counts every
 * non-admin-role user on the institute — 'coordinator' isn't a separate
 * stored role (it's a flag on 'faculty', D10) so it needs no separate term;
 * 'admin' is cross-institute (GD8) and never carries this instituteId anyway.
 */
/**
 * MD6: the canonical "seats used" count — every non-`admin` user on the institute
 * (students + faculty + coordinators + view-only). The single definition shared by
 * `assertSeatAvailable` (user-creation gate) and the MD19 plan-change seat checks, so
 * a downgrade can never be evaluated against a different number than the cap enforces.
 */
export async function countInstituteSeats(instituteId: string | mongoose.Types.ObjectId): Promise<number> {
  return User.countDocuments({ instituteId, role: { $ne: 'admin' } });
}

export async function assertSeatAvailable(instituteId: string | mongoose.Types.ObjectId): Promise<void> {
  const institute = await Institute.findById(instituteId).select('seatLimit').lean();
  if (!institute?.seatLimit) return;

  const count = await countInstituteSeats(instituteId);
  if (count >= institute.seatLimit) {
    throw new SeatLimitError(institute.seatLimit);
  }
}

export interface InstituteFleetStat {
  instituteId: string;
  name: string;
  shortName?: string;
  status: IInstitute['status'];
  userCount: number;
  activeTermCount: number;
  /** Users created in the last 7 days — a lightweight "growth" signal (G6). */
  recentSignups: number;
  /** Finalized tracks on active terms. */
  activeTrackCount: number;
  /** All projects for this institute. */
  projectCount: number;
  plan?: IInstitute['plan'];
  seatLimit?: number;
  accessState?: InstituteAccessState;
}

/**
 * G6: per-institute breakdown for the admin fleet view — every institute
 * regardless of status (a `pending` request with no users yet still needs to
 * show up as 0/0/0, distinct from an `active` institute that's actually
 * empty). Deliberately separate from `/control/stats`, which stays a single
 * cross-institute total (unchanged, still useful as a system-wide number) —
 * this is the breakdown that number doesn't give you.
 */
export async function getInstituteFleetStats(): Promise<InstituteFleetStat[]> {
  const institutes = await Institute.find({}).sort({ createdAt: -1 });
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  return Promise.all(institutes.map(async (institute) => {
    const activeTermIds = await Term.find({ instituteId: institute._id, status: 'active' }).distinct('_id');
    const [userCount, activeTermCount, recentSignups, activeTrackCount, projectCount] = await Promise.all([
      User.countDocuments({ instituteId: institute._id }),
      activeTermIds.length,
      User.countDocuments({ instituteId: institute._id, createdAt: { $gte: sevenDaysAgo } }),
      activeTermIds.length > 0
        ? TermTrack.countDocuments({ termId: { $in: activeTermIds }, status: 'finalized' })
        : 0,
      Project.countDocuments({ instituteId: institute._id }),
    ]);
    return {
      instituteId: institute._id.toString(),
      name: institute.name,
      shortName: institute.shortName,
      status: institute.status,
      userCount,
      activeTermCount,
      recentSignups,
      activeTrackCount,
      projectCount,
      plan: institute.plan,
      seatLimit: institute.seatLimit,
      accessState: institute.accessState,
    };
  }));
}
