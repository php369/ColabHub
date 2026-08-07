import { describe, it, expect } from 'vitest';
import { buildIdFormatPattern, isSimpleMask, splitMaskPrefix, charMatchesMaskPosition, expandBodySlots, computeMaxLength, parseMaskToTokens, tokensToMask, describeMaskTokens } from './idFormatMask';

describe('idFormatMask — client mirror of the backend mask language', () => {
  it('derives the same pattern shape as the backend for a literal-prefix + digits mask', () => {
    expect(buildIdFormatPattern('AP###')).toBe('^AP\\d\\d\\d$');
  });

  it('escapes literal regex metacharacters', () => {
    const pattern = buildIdFormatPattern('##.##');
    expect(new RegExp(pattern).test('12.34')).toBe(true);
    expect(new RegExp(pattern).test('12X34')).toBe(false);
  });

  it('splitMaskPrefix separates the leading literal run from the placeholder body', () => {
    expect(splitMaskPrefix('AP###########')).toEqual({ prefix: 'AP', body: '###########' });
    expect(splitMaskPrefix('####')).toEqual({ prefix: '', body: '####' });
  });

  it('isSimpleMask is true only when nothing after the prefix is a literal', () => {
    expect(isSimpleMask('AP###########')).toBe(true);
    expect(isSimpleMask('20##-CS-###')).toBe(false);
  });

  it('charMatchesMaskPosition enforces the right character class per position', () => {
    expect(charMatchesMaskPosition('##@@', 0, '5')).toBe(true);
    expect(charMatchesMaskPosition('##@@', 0, 'A')).toBe(false);
    expect(charMatchesMaskPosition('##@@', 2, 'A')).toBe(true);
    expect(charMatchesMaskPosition('##@@', 2, '5')).toBe(false);
    expect(charMatchesMaskPosition('A-B', 1, '-')).toBe(true);
    expect(charMatchesMaskPosition('A-B', 1, 'x')).toBe(false);
  });

  it('derives a variable-length pattern from a trailing {min,max} quantifier', () => {
    const pattern = buildIdFormatPattern('AP#{8,9}');
    expect(pattern).toBe('^AP\\d{8,9}$');
    expect(new RegExp(pattern).test('AP12345678')).toBe(true); // 8 digits
    expect(new RegExp(pattern).test('AP123456789')).toBe(true); // 9 digits
    expect(new RegExp(pattern).test('AP1234567')).toBe(false); // 7 digits
  });

  it('isSimpleMask stays true for a trailing quantifier, false for a quantifier that is not the last token', () => {
    expect(isSimpleMask('AP#{8,9}')).toBe(true);
    expect(isSimpleMask('AP#{8,9}@')).toBe(false); // quantifier isn't the last token
    expect(isSimpleMask('AP#{8,9}-CS')).toBe(false); // literal after a quantified run
  });

  it('expandBodySlots turns a trailing quantifier into that many same-class slots', () => {
    const { body } = splitMaskPrefix('AP#{8,9}');
    expect(expandBodySlots(body)).toEqual(Array(9).fill('digit'));
    const { body: mixedBody } = splitMaskPrefix('AP##@{2,4}');
    expect(expandBodySlots(mixedBody)).toEqual(['digit', 'digit', 'letter', 'letter', 'letter', 'letter']);
  });

  it('computeMaxLength counts a quantifier as its max, not the literal quantifier text length', () => {
    expect(computeMaxLength('AP#{8,9}')).toBe(2 + 9); // "AP" + up to 9 digits, not "AP#{8,9}".length
    expect(computeMaxLength('AP###########')).toBe(13); // unchanged behavior for a plain mask
  });
});

describe('mask <-> token conversion for the chip-based ID format builder', () => {
  it('parses a literal prefix plus a bare fixed-length placeholder run into two tokens', () => {
    expect(parseMaskToTokens('AP###########')).toEqual([
      { type: 'text', text: 'AP' },
      { type: 'digits', length: 11 },
    ]);
  });

  it('parses a {min,max} quantifier into a variable-length token', () => {
    expect(parseMaskToTokens('AP#{8,9}')).toEqual([
      { type: 'text', text: 'AP' },
      { type: 'digits', minLength: 8, maxLength: 9 },
    ]);
  });

  it('parses an exact {n} quantifier as fixed-length, not variable', () => {
    expect(parseMaskToTokens('#{5}')).toEqual([{ type: 'digits', length: 5 }]);
  });

  it('parses interleaved placeholder types without merging across a type change', () => {
    expect(parseMaskToTokens('##@@####@')).toEqual([
      { type: 'digits', length: 2 },
      { type: 'letters', length: 2 },
      { type: 'digits', length: 4 },
      { type: 'letters', length: 1 },
    ]);
  });

  it('tokensToMask compacts a fixed-length placeholder token into a {n} quantifier', () => {
    expect(tokensToMask([{ type: 'text', text: 'AP' }, { type: 'digits', length: 11 }])).toBe('AP#{11}');
  });

  it('tokensToMask emits a bare symbol for length 1, never a redundant {1}', () => {
    expect(tokensToMask([{ type: 'digits', length: 1 }])).toBe('#');
  });

  it('tokensToMask emits a {min,max} quantifier for a variable-length token', () => {
    expect(tokensToMask([{ type: 'digits', minLength: 8, maxLength: 9 }])).toBe('#{8,9}');
  });

  it('round-trips a hand-typed mixed mask to a pattern with identical match behavior', () => {
    const mask = '20##-CS-###';
    const roundTripped = tokensToMask(parseMaskToTokens(mask));
    const original = new RegExp(buildIdFormatPattern(mask));
    const rebuilt = new RegExp(buildIdFormatPattern(roundTripped));
    for (const sample of ['2012-CS-345', '2099-CS-000', '20AB-CS-123', '2012-CS-3456']) {
      expect(rebuilt.test(sample)).toBe(original.test(sample));
    }
  });

  it('describeMaskTokens produces a human-readable summary', () => {
    expect(describeMaskTokens([{ type: 'text', text: 'AP' }, { type: 'digits', length: 11 }]))
      .toBe('"AP", then 11 digits');
    expect(describeMaskTokens([{ type: 'digits', minLength: 8, maxLength: 9 }]))
      .toBe('8–9 digits');
    expect(describeMaskTokens([{ type: 'digits', length: 1 }])).toBe('1 digit');
  });
});
