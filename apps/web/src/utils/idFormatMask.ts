/**
 * Client-side mirror of apps/api/src/services/instituteService.ts's mask
 * language: `#` = digit, `@` = letter, `*` = digit-or-letter, anything else
 * is a literal that must match exactly. A placeholder may be immediately
 * followed by a `{min,max}` (or exact `{n}`) quantifier for a variable-length
 * run, e.g. "AP#{8,9}" for "AP" then 8 or 9 digits — registration/employee
 * IDs aren't always a fixed length. Kept as a pure function (no network
 * round-trip) so live preview/validation can run on every keystroke.
 */

type MaskCharClass = 'digit' | 'letter' | 'alnum';

const PLACEHOLDER_CLASS: Record<string, MaskCharClass> = { '#': 'digit', '@': 'letter', '*': 'alnum' };
const CLASS_REGEX: Record<MaskCharClass, string> = { digit: '\\d', letter: '[A-Za-z]', alnum: '[A-Za-z0-9]' };
const QUANTIFIER_RE = /^\{(\d+)(?:,(\d+))?\}/;

export function isPlaceholderChar(ch: string): boolean {
  return ch in PLACEHOLDER_CLASS;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function classMatchesChar(cls: MaskCharClass, ch: string): boolean {
  if (cls === 'digit') return /\d/.test(ch);
  if (cls === 'letter') return /[A-Za-z]/.test(ch);
  return /[A-Za-z0-9]/.test(ch);
}

export function buildIdFormatPattern(mask: string): string {
  let body = '';
  let i = 0;
  while (i < mask.length) {
    const ch = mask[i];
    if (isPlaceholderChar(ch)) {
      const cls = CLASS_REGEX[PLACEHOLDER_CLASS[ch]];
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

export type MaskTokenType = 'text' | 'digits' | 'letters' | 'any';

/** One block of a mask: either a literal run of text, or a placeholder run —
 * a fixed `length`, or a variable `minLength`/`maxLength` pair (mutually
 * exclusive with `length`). Powers the chip-based ID format builder;
 * parseMaskToTokens/tokensToMask are inverses of each other (not necessarily
 * byte-for-byte — see the module doc — but pattern-equivalent). */
export interface MaskToken {
  type: MaskTokenType;
  text?: string;
  length?: number;
  minLength?: number;
  maxLength?: number;
}

const TOKEN_SYMBOL: Record<Exclude<MaskTokenType, 'text'>, string> = { digits: '#', letters: '@', any: '*' };
const TOKEN_NOUN: Record<Exclude<MaskTokenType, 'text'>, string> = { digits: 'digit', letters: 'letter', any: 'character' };

/**
 * Parses a mask string into MaskTokens. Consecutive literal characters merge
 * into one 'text' token. A placeholder immediately followed by a quantifier
 * becomes one token carrying that exact range. A *bare* (unquantified)
 * placeholder instead merges with any following identical bare placeholders
 * into a single fixed-length token (e.g. "###" -> one 3-digit token) — this
 * matters for hydrating a hand-typed legacy mask (repeated # characters
 * instead of a `{n}` quantifier) into tidy chips rather than one chip per
 * character.
 */
export function parseMaskToTokens(mask: string): MaskToken[] {
  const tokens: MaskToken[] = [];
  let literal = '';
  let i = 0;
  const flushLiteral = () => {
    if (literal) { tokens.push({ type: 'text', text: literal }); literal = ''; }
  };
  const quantifierAt = (pos: number) => mask.slice(pos).match(QUANTIFIER_RE);

  while (i < mask.length) {
    const ch = mask[i];
    if (!isPlaceholderChar(ch)) {
      literal += ch;
      i++;
      continue;
    }
    flushLiteral();
    const cls = PLACEHOLDER_CLASS[ch];
    const type: MaskTokenType = cls === 'digit' ? 'digits' : cls === 'letter' ? 'letters' : 'any';

    const quant = quantifierAt(i + 1);
    if (quant) {
      const min = Number(quant[1]);
      const max = quant[2] !== undefined ? Number(quant[2]) : min;
      i += 1 + quant[0].length;
      tokens.push(max > min ? { type, minLength: min, maxLength: max } : { type, length: max });
      continue;
    }

    let count = 1;
    i++;
    while (i < mask.length && mask[i] === ch && !quantifierAt(i + 1)) {
      count++;
      i++;
    }
    tokens.push({ type, length: count });
  }
  flushLiteral();
  return tokens;
}

/** Serializes MaskTokens back into a mask string — the inverse of parseMaskToTokens. */
export function tokensToMask(tokens: MaskToken[]): string {
  return tokens
    .map((t) => {
      if (t.type === 'text') return t.text ?? '';
      const symbol = TOKEN_SYMBOL[t.type];
      if (t.minLength !== undefined && t.maxLength !== undefined && t.maxLength > t.minLength) {
        return `${symbol}{${t.minLength},${t.maxLength}}`;
      }
      const len = t.length ?? t.minLength ?? 1;
      return len > 1 ? `${symbol}{${len}}` : symbol;
    })
    .join('');
}

/** Plain-English summary of a token list, e.g. `"AP", then 11 digits` — the
 * chip builder's human-readable preview alongside the compiled regex. */
export function describeMaskTokens(tokens: MaskToken[]): string {
  return tokens
    .map((t) => {
      if (t.type === 'text') return t.text ? `"${t.text}"` : null;
      const noun = TOKEN_NOUN[t.type];
      if (t.minLength !== undefined && t.maxLength !== undefined && t.maxLength > t.minLength) {
        return `${t.minLength}–${t.maxLength} ${noun}s`;
      }
      const len = t.length ?? t.minLength ?? 1;
      return `${len} ${noun}${len === 1 ? '' : 's'}`;
    })
    .filter((s): s is string => !!s)
    .join(', then ');
}

/** Splits a mask into its leading literal run (e.g. "AP") and the rest. */
export function splitMaskPrefix(mask: string): { prefix: string; body: string } {
  let i = 0;
  while (i < mask.length && !isPlaceholderChar(mask[i])) i++;
  return { prefix: mask.slice(0, i), body: mask.slice(i) };
}

/**
 * True when everything after the leading literal prefix is placeholders, no
 * further literals, and at most the very last placeholder carries a
 * quantifier — the shapes that support a prefix-badge + live character-
 * filtered input (MaskedIdInput's "simple" path): a fixed-length run
 * ("AP" + 11 digits), or a fixed-length run ending in a variable-length tail
 * ("AP" + 8-9 digits). A quantifier anywhere but the end, or more than one
 * quantified run, falls back to the plain validated field — unambiguously
 * rendering a live per-position filter for that shape would need
 * backtracking against the rest of the input, which isn't worth it for how
 * rare that mask shape is in practice.
 */
export function isSimpleMask(mask: string): boolean {
  const { body } = splitMaskPrefix(mask);
  if (body.length === 0) return false;
  let i = 0;
  while (i < body.length) {
    if (!isPlaceholderChar(body[i])) return false;
    i++;
    const match = body.slice(i).match(QUANTIFIER_RE);
    if (match) {
      i += match[0].length;
      if (i !== body.length) return false; // a quantifier must be the mask's very last token
    }
  }
  return true;
}

/**
 * Expands a "simple" mask body (see isSimpleMask) into one character class
 * per position, up to its maximum possible length — a quantified trailing
 * run of `#{6,7}` contributes 7 'digit' slots, the last one optional-in-spirit
 * (a 6-digit value is still valid, just shorter; that's enforced by the
 * derived regex on blur/submit, not by this per-keystroke filter). Only
 * meaningful for masks where isSimpleMask(mask) is true.
 */
export function expandBodySlots(body: string): MaskCharClass[] {
  const slots: MaskCharClass[] = [];
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    const cls = PLACEHOLDER_CLASS[ch];
    i++;
    const match = body.slice(i).match(QUANTIFIER_RE);
    if (match) {
      const min = Number(match[1]);
      const max = match[2] !== undefined ? Number(match[2]) : min;
      for (let k = 0; k < max; k++) slots.push(cls);
      i += match[0].length;
    } else {
      slots.push(cls);
    }
  }
  return slots;
}

/** Does `ch` satisfy the given character class ('digit'/'letter'/'alnum')? */
export function charMatchesClass(cls: MaskCharClass, ch: string): boolean {
  return classMatchesChar(cls, ch);
}

/** Does `ch` satisfy the mask character at `index` (literal match or class match)? */
export function charMatchesMaskPosition(mask: string, index: number, ch: string): boolean {
  const m = mask[index];
  if (!isPlaceholderChar(m)) return ch === m;
  return classMatchesChar(PLACEHOLDER_CLASS[m], ch);
}

/**
 * Upper bound on a value's length under this mask — a literal or an
 * unquantified placeholder each count as 1, a quantified placeholder counts
 * as its max (or its single count for `{n}`). Used to cap free-typing in
 * MaskedIdInput's non-simple fallback so it doesn't allow typing well past
 * what the format could ever validate (plain `mask.length` would count the
 * `{6,7}` quantifier text itself as output characters, which is wrong).
 */
export function computeMaxLength(mask: string): number {
  let total = 0;
  let i = 0;
  while (i < mask.length) {
    const ch = mask[i];
    if (isPlaceholderChar(ch)) {
      i++;
      const match = mask.slice(i).match(QUANTIFIER_RE);
      if (match) {
        const min = Number(match[1]);
        const max = match[2] !== undefined ? Number(match[2]) : min;
        total += max;
        i += match[0].length;
      } else {
        total += 1;
      }
    } else {
      total += 1;
      i++;
    }
  }
  return total;
}
