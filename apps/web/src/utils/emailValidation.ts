/** Standard RFC-1035-style hostname check — used for both a bare domain
 * (e.g. the institute enrollment form's "email domain(s)" field) and as the
 * domain half of a full email address below. */
export const DOMAIN_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

/** Full email address: a conventional local-part charset, then the same
 * domain shape as DOMAIN_REGEX above. */
export const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

/** True when `emailDomain` is `allowedDomain` itself or any subdomain of it
 * (e.g. "ee.iitm.ac.in" matches an allowed domain of "iitm.ac.in") — a bare
 * `===`/`includes` check would wrongly reject real department/subdomain
 * addresses. Mirrored server-side in apps/api/src/utils/emailDomain.ts. */
export function domainMatches(emailDomain: string, allowedDomain: string): boolean {
  const email = emailDomain.toLowerCase();
  const allowed = allowedDomain.toLowerCase();
  return email === allowed || email.endsWith(`.${allowed}`);
}

/** True when `emailDomain` matches any domain in `allowedDomains` (see `domainMatches`). */
export function matchesAnyDomain(emailDomain: string, allowedDomains: string[]): boolean {
  return allowedDomains.some((allowed) => domainMatches(emailDomain, allowed));
}
