import { config } from '../config/environment';

/**
 * The platform owner's login (`config.ADMIN_EMAIL`) is cross-institute by design
 * (GD8): it belongs to no tenant, `checkUserAuthorization` grants it the `admin`
 * role before any Institute is resolved, and it must be able to sign in against
 * ANY database state — including a brand-new / empty one with no Institute and no
 * SystemConfig yet.
 *
 * Every *per-institute* email gate therefore has to short-circuit for this
 * address instead of requiring it to sit on some institute's `allowlistEmails`
 * (the pre-G2 coupling: the owner's Gmail was literally an entry on SRM-AP's
 * `SystemConfig.allowlistEmails`, so removing that institute — or that row —
 * locked the owner out). The login chokepoints that call this:
 *   - `verifyDomainRestriction` (googleAuth.ts) — the 403 gate on both OAuth routes
 *   - the `User.email` allowlist validator (models/User.ts) — the first-login save
 *
 * `isEmailAllowed` (systemConfigService) is deliberately NOT one of them: it is a
 * roster-membership predicate (eligibility upload, admin add-user), and the owner
 * address must not silently become an addable tenant member.
 *
 * Returns false when `ADMIN_EMAIL` is unset (it is `.optional()` in the schema).
 * Comparison is trimmed + lower-cased so a differently-cased Google `email` claim
 * or a stray-whitespace env value still matches.
 */
export function isGlobalAdminEmail(email: string | null | undefined): boolean {
  if (!email || !config.ADMIN_EMAIL) return false;
  return email.trim().toLowerCase() === config.ADMIN_EMAIL.trim().toLowerCase();
}
