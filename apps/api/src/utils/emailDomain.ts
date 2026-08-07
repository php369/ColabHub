/** True when `emailDomain` is `allowedDomain` itself or any subdomain of it
 * (e.g. "ee.iitm.ac.in" matches an allowed domain of "iitm.ac.in") — a bare
 * `===`/`includes` check would wrongly reject real department/subdomain
 * addresses. Mirrored client-side in apps/web/src/utils/emailValidation.ts. */
export function domainMatches(emailDomain: string, allowedDomain: string): boolean {
  const email = emailDomain.toLowerCase();
  const allowed = allowedDomain.toLowerCase();
  return email === allowed || email.endsWith(`.${allowed}`);
}

/** True when `emailDomain` matches any domain in `allowedDomains` (see `domainMatches`). */
export function matchesAnyDomain(emailDomain: string, allowedDomains: string[]): boolean {
  return allowedDomains.some((allowed) => domainMatches(emailDomain, allowed));
}
