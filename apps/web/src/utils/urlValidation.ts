/** http(s) URL whose host is a valid domain (same hostname shape as
 * DOMAIN_REGEX in emailValidation.ts), with an optional port/path/query/hash.
 * Requires an explicit scheme — "university.edu" alone doesn't match, the
 * user must enter "https://university.edu". */
export const WEBSITE_REGEX = /^https?:\/\/[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}(?::\d+)?(?:[/?#]\S*)?$/;
