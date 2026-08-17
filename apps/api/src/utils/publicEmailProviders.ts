/**
 * Free/public webmail and disposable-email root domains — rejected as an institution's own
 * `emailDomains` on the enrollment form (institutes.ts's /submit route). A real university
 * always has its own institutional domain; a submission whose "institution domain" is gmail.com
 * is either a mistake or a bot filling the form. This matters more here than most domain
 * allowlists in the app: a submitted row is a real lead the abandoned-enrollment purge job
 * deliberately never deletes (enrollmentCleanupService.ts), so a submission using a public
 * domain would otherwise sit in the database forever with no cleanup path at all.
 *
 * Checked via `matchesAnyDomain` (utils/emailDomain.ts), so "mail.yahoo.com" is caught as a
 * subdomain of "yahoo.com" the same way a real institute's own subdomains are recognized.
 *
 * Mirrored client-side in apps/web/src/utils/publicEmailProviders.ts for immediate form
 * feedback — this file is the source of truth; the server always re-validates regardless.
 */
export const PUBLIC_EMAIL_PROVIDER_DOMAINS: string[] = [
  // Major free webmail
  'gmail.com', 'googlemail.com',
  'yahoo.com', 'yahoo.co.in', 'yahoo.co.uk', 'yahoo.com.au', 'ymail.com', 'rocketmail.com',
  'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'live.com', 'msn.com', 'passport.com',
  'icloud.com', 'me.com', 'mac.com',
  'protonmail.com', 'proton.me', 'pm.me',
  'aol.com',
  'zoho.com', 'zohomail.com',
  'gmx.com', 'gmx.net', 'gmx.de',
  'yandex.com', 'yandex.ru',
  'mail.com',
  'rediffmail.com',
  'inbox.com',
  'fastmail.com', 'fastmail.fm',
  'tutanota.com', 'tutanota.de', 'tuta.io',
  'qq.com', '163.com', '126.com', 'yeah.net',
  'sina.com', 'sina.cn',
  'naver.com', 'hanmail.net', 'daum.net',
  'lycos.com', 'excite.com',
  // Disposable/temp-mail — the other half of the same bot-abuse vector
  'mailinator.com',
  'guerrillamail.com', 'guerrillamail.info', 'sharklasers.com',
  '10minutemail.com',
  'yopmail.com',
  'temp-mail.org', 'tempmail.com',
  'throwawaymail.com',
  'getnada.com',
  'trashmail.com',
  'dispostable.com',
  'maildrop.cc',
];
