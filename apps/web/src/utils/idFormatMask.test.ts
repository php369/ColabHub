import { describe, it, expect } from 'vitest';
import { buildIdFormatPattern, isSimpleMask, splitMaskPrefix, charMatchesMaskPosition } from './idFormatMask';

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
});
