/**
 * Branded transactional-email shell (Batch 3, point 13).
 *
 * One layout every template's HTML flows through: a ColabHub wordmark header, a
 * bordered content card with a real heading + body typography, and a footer
 * signature line. Transactional only — no unsubscribe.
 *
 * Constraints this file is built around:
 *  - Bulletproof markup: role="presentation" tables, inline styles on every
 *    element, `bgcolor` mirrors for the Word-engine Outlooks. The <style> block
 *    is progressive enhancement (dark mode + mobile padding) — the inline
 *    styles alone render a correct light email everywhere.
 *  - Light AND dark tolerant: `color-scheme` meta + a `prefers-color-scheme`
 *    media query, and every surface pairs an explicit background with an
 *    explicit text colour so a client that force-inverts still has contrast.
 *  - Small: ~2 KB of chrome, no web fonts, no images (text wordmark), so SES
 *    never bills it as anything but a plain message.
 */

const BRAND = '#4353cc';
const BRAND_DARK = '#8ea2ec';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** Local HTML escape — kept here so this file has no import cycle with templates.ts. */
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BrandedEmailParts {
  /** Optional H1 shown above the body — pass the subject for the standard look. */
  heading?: string;
  /** Trusted HTML for the message body (the template builds + escapes this itself). */
  contentHtml: string;
  /** Institute name, when the message is about a specific institute's account. */
  instituteName?: string;
  /** Hidden inbox-preview line. Falls back to the heading. */
  preheader?: string;
}

/** A table-based CTA button that survives Outlook. */
export function emailButton(href: string, label: string): string {
  if (!href) return '';
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">`
    + `<tr><td align="center" bgcolor="${BRAND}" style="border-radius:8px;background:${BRAND};">`
    + `<a href="${esc(href)}" target="_blank" style="display:inline-block;padding:11px 22px;font-family:${FONT};font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">`
    + `${esc(label)}</a></td></tr></table>`
  );
}

export function renderBrandedEmail({ heading, contentHtml, instituteName, preheader }: BrandedEmailParts): string {
  const previewText = esc(preheader || heading || '');
  const footerAccount = instituteName
    ? `your ${esc(instituteName)} account on ColabHub`
    : 'your ColabHub account';

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
${heading ? `<title>${esc(heading)}</title>` : '<title>ColabHub</title>'}
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark;}
body{margin:0;padding:0;width:100%!important;background:#f2f3f7;}
img{border:0;line-height:100%;outline:none;text-decoration:none;}
a{color:${BRAND};}
.eh-page{background:#f2f3f7;}
.eh-card{background:#ffffff;border:1px solid #e6e7ec;}
.eh-word{color:#1e2330;}
.eh-word-accent{color:${BRAND};}
.eh-heading{color:#1e2330;}
.eh-body{color:#2b2f3a;}
.eh-rule{border-top:1px solid #e6e7ec;font-size:0;line-height:0;}
.eh-foot{color:#7a808c;}
@media (prefers-color-scheme:dark){
 body,.eh-page{background:#141519!important;}
 .eh-card{background:#1e2026!important;border-color:#33353d!important;}
 .eh-word,.eh-heading{color:#eceef2!important;}
 .eh-word-accent{color:${BRAND_DARK}!important;}
 .eh-body{color:#d9dbe1!important;}
 .eh-rule{border-color:#33353d!important;}
 .eh-foot{color:#9aa0ac!important;}
 a{color:${BRAND_DARK}!important;}
}
@media (max-width:620px){
 .eh-container{width:100%!important;}
 .eh-pad{padding-left:24px!important;padding-right:24px!important;}
}
</style>
</head>
<body class="eh-page" style="margin:0;padding:0;background:#f2f3f7;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;">${previewText}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="eh-page" bgcolor="#f2f3f7" style="background:#f2f3f7;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="eh-container" style="width:600px;max-width:600px;">
<tr><td class="eh-pad" style="padding:0 40px 18px;">
<span class="eh-word" style="font-family:${FONT};font-size:19px;font-weight:700;letter-spacing:-0.02em;color:#1e2330;">Colab<span class="eh-word-accent" style="color:${BRAND};">Hub</span></span>
</td></tr>
<tr><td class="eh-card eh-pad" bgcolor="#ffffff" style="background:#ffffff;border:1px solid #e6e7ec;border-radius:12px;padding:34px 40px;">
${heading ? `<h1 class="eh-heading" style="margin:0 0 14px;font-family:${FONT};font-size:19px;line-height:1.35;font-weight:700;color:#1e2330;">${esc(heading)}</h1>` : ''}
<div class="eh-body" style="font-family:${FONT};font-size:15px;line-height:1.62;color:#2b2f3a;">
${contentHtml}
</div>
</td></tr>
<tr><td class="eh-pad" style="padding:22px 40px 0;">
<div class="eh-rule" style="border-top:1px solid #e6e7ec;font-size:0;line-height:0;">&nbsp;</div>
<p class="eh-foot" style="margin:16px 0 0;font-family:${FONT};font-size:12px;line-height:1.55;color:#7a808c;">
Sent by <strong style="font-weight:600;">ColabHub</strong> about ${footerAccount}. This is a transactional notification, not a newsletter — please don&#39;t reply to this address.
</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
