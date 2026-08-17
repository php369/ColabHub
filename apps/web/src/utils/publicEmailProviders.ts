/**
 * Free/public webmail and disposable-email root domains — flagged as an institution's own
 * "email domain(s)" on the enrollment form, for immediate inline feedback. The server (same
 * list, apps/api/src/utils/publicEmailProviders.ts) is the actual source of truth and
 * re-validates regardless; keep both in sync.
 *
 * Checked via `matchesAnyDomain` (utils/emailValidation.ts), so "mail.yahoo.com" is caught as a
 * subdomain of "yahoo.com" the same way a real institute's own subdomains are recognized.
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
