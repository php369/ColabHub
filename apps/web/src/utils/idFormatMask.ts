/**
 * Client-side mirror of apps/api/src/services/instituteService.ts's mask
 * language: `#` = digit, `@` = letter, `*` = digit-or-letter, anything else
 * is a literal that must match exactly. Kept as a pure function (no network
 * round-trip) so live preview/validation can run on every keystroke.
 */

type MaskCharClass = 'digit' | 'letter' | 'alnum';

const PLACEHOLDER_CLASS: Record<string, MaskCharClass> = { '#': 'digit', '@': 'letter', '*': 'alnum' };

export function isPlaceholderChar(ch: string): boolean {
  return ch in PLACEHOLDER_CLASS;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildIdFormatPattern(mask: string): string {
  const classRegex: Record<MaskCharClass, string> = { digit: '\\d', letter: '[A-Za-z]', alnum: '[A-Za-z0-9]' };
  const body = [...mask]
    .map((ch) => (isPlaceholderChar(ch) ? classRegex[PLACEHOLDER_CLASS[ch]] : escapeRegExp(ch)))
    .join('');
  return `^${body}$`;
}

/** Splits a mask into its leading literal run (e.g. "AP") and the rest. */
export function splitMaskPrefix(mask: string): { prefix: string; body: string } {
  let i = 0;
  while (i < mask.length && !isPlaceholderChar(mask[i])) i++;
  return { prefix: mask.slice(0, i), body: mask.slice(i) };
}

/** True when everything after the leading literal prefix is placeholders (no further literals) —
 * the common shape ("AP" + 11 digits) that supports a prefix-badge + per-position-filtered input. */
export function isSimpleMask(mask: string): boolean {
  const { body } = splitMaskPrefix(mask);
  return body.length > 0 && [...body].every(isPlaceholderChar);
}

/** Does `ch` satisfy the mask character at `index` (literal match or class match)? */
export function charMatchesMaskPosition(mask: string, index: number, ch: string): boolean {
  const m = mask[index];
  if (!isPlaceholderChar(m)) return ch === m;
  const cls = PLACEHOLDER_CLASS[m];
  if (cls === 'digit') return /\d/.test(ch);
  if (cls === 'letter') return /[A-Za-z]/.test(ch);
  return /[A-Za-z0-9]/.test(ch);
}
