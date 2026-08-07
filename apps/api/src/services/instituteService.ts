import { Institute, IInstitute, IIdFormat } from '../models/Institute';
import { User } from '../models/User';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { logger } from '../utils/logger';
import { matchesAnyDomain } from '../utils/emailDomain';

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

export interface InstituteFleetStat {
  instituteId: string;
  name: string;
  shortName?: string;
  status: IInstitute['status'];
  userCount: number;
  activeTermCount: number;
  /** Users created in the last 7 days — a lightweight "growth" signal (G6). */
  recentSignups: number;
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
    const [userCount, activeTermCount, recentSignups] = await Promise.all([
      User.countDocuments({ instituteId: institute._id }),
      Term.countDocuments({ instituteId: institute._id, status: 'active' }),
      User.countDocuments({ instituteId: institute._id, createdAt: { $gte: sevenDaysAgo } }),
    ]);
    return {
      instituteId: institute._id.toString(),
      name: institute.name,
      shortName: institute.shortName,
      status: institute.status,
      userCount,
      activeTermCount,
      recentSignups,
    };
  }));
}
