import { describe, it, expect } from 'vitest';
import { buildIdFormatPattern, isSimpleMask, splitMaskPrefix, charMatchesMaskPosition, expandBodySlots, computeMaxLength } from './idFormatMask';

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
