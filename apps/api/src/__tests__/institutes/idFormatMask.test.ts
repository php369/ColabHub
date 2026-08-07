/**
 * Mask-based ID format derivation (Institute.ts's IIdFormat redesign) —
 * covers the edge cases that motivated replacing prefix+digitCount: leading
 * digits, trailing digits, letters interleaved anywhere, pure alphanumeric,
 * and literal separators (including a hyphen, which sits outside any
 * generated character class so escapeRegExp not covering it is harmless).
 */
import { buildIdFormatPattern, testIdFormat } from '../../services/instituteService';

describe('buildIdFormatPattern / testIdFormat — mask language', () => {
  it('literal prefix + all digits (the common case, e.g. SRM-AP)', () => {
    const pattern = buildIdFormatPattern('AP###########');
    expect(pattern).toBe('^AP\\d\\d\\d\\d\\d\\d\\d\\d\\d\\d\\d$');
    expect(testIdFormat('AP12345678901', { mask: 'AP###########', pattern, example: 'AP12345678901' })).toBe(true);
    expect(testIdFormat('AP1234567890', { mask: 'AP###########', pattern, example: 'AP12345678901' })).toBe(false); // one digit short
    expect(testIdFormat('XY12345678901', { mask: 'AP###########', pattern, example: 'AP12345678901' })).toBe(false); // wrong literal prefix
  });

  it('leading digits, no prefix at all', () => {
    const pattern = buildIdFormatPattern('####@@');
    expect(testIdFormat('2024CS', { mask: '####@@', pattern, example: '2024CS' })).toBe(true);
    expect(testIdFormat('2024C5', { mask: '####@@', pattern, example: '2024CS' })).toBe(false); // digit where a letter is required
  });

  it('trailing digits after letters (suffix, not prefix)', () => {
    const pattern = buildIdFormatPattern('@@####');
    expect(testIdFormat('CS2024', { mask: '@@####', pattern, example: 'CS2024' })).toBe(true);
    expect(testIdFormat('C12024', { mask: '@@####', pattern, example: 'CS2024' })).toBe(false);
  });

  it('letters interleaved with digits in the middle', () => {
    const pattern = buildIdFormatPattern('##@@####@');
    expect(testIdFormat('12AB3456C', { mask: '##@@####@', pattern, example: '12AB3456C' })).toBe(true);
    expect(testIdFormat('12AB3456CD', { mask: '##@@####@', pattern, example: '12AB3456C' })).toBe(false); // one char too many
  });

  it('pure alphanumeric wildcard (*) accepts either digits or letters at each position', () => {
    const pattern = buildIdFormatPattern('****');
    expect(testIdFormat('A1B2', { mask: '****', pattern, example: 'A1B2' })).toBe(true);
    expect(testIdFormat('1234', { mask: '****', pattern, example: 'A1B2' })).toBe(true);
    expect(testIdFormat('ABCD', { mask: '****', pattern, example: 'A1B2' })).toBe(true);
    expect(testIdFormat('AB-D', { mask: '****', pattern, example: 'A1B2' })).toBe(false); // literal-looking char not allowed by *
  });

  it('a literal separator (hyphen) is treated as a fixed character, not a regex range', () => {
    const pattern = buildIdFormatPattern('20##-CS-###');
    expect(testIdFormat('2024-CS-001', { mask: '20##-CS-###', pattern, example: '2024-CS-001' })).toBe(true);
    expect(testIdFormat('2024/CS/001', { mask: '20##-CS-###', pattern, example: '2024-CS-001' })).toBe(false);
  });

  it('a literal that happens to be a regex metacharacter is escaped, not interpreted', () => {
    // "." would otherwise mean "any character" in a raw regex.
    const pattern = buildIdFormatPattern('##.##');
    expect(testIdFormat('12.34', { mask: '##.##', pattern, example: '12.34' })).toBe(true);
    expect(testIdFormat('12X34', { mask: '##.##', pattern, example: '12.34' })).toBe(false);
  });

  it('no format configured means no constraint', () => {
    expect(testIdFormat('anything at all', undefined)).toBe(true);
    expect(testIdFormat('anything at all', null)).toBe(true);
  });

  it('a trailing {min,max} quantifier allows a variable-length run (e.g. 8 or 9 digits)', () => {
    const pattern = buildIdFormatPattern('AP#{8,9}');
    expect(pattern).toBe('^AP\\d{8,9}$');
    expect(testIdFormat('AP12345678', { mask: 'AP#{8,9}', pattern, example: 'AP12345678' })).toBe(true); // 8 digits
    expect(testIdFormat('AP123456789', { mask: 'AP#{8,9}', pattern, example: 'AP12345678' })).toBe(true); // 9 digits
    expect(testIdFormat('AP1234567', { mask: 'AP#{8,9}', pattern, example: 'AP12345678' })).toBe(false); // 7 digits, too short
    expect(testIdFormat('AP1234567890', { mask: 'AP#{8,9}', pattern, example: 'AP12345678' })).toBe(false); // 10 digits, too long
  });

  it('an exact-count {n} quantifier matches the same values as repeating the placeholder n times', () => {
    // The two forms derive textually different (but equivalent) regexes —
    // "\d{11}" vs eleven "\d"s — so this checks matching behavior, not string equality.
    const quantifierPattern = buildIdFormatPattern('AP#{11}');
    const repeatedPattern = buildIdFormatPattern('AP###########');
    expect(testIdFormat('AP12345678901', { mask: 'AP#{11}', pattern: quantifierPattern, example: 'AP12345678901' }))
      .toBe(testIdFormat('AP12345678901', { mask: 'AP###########', pattern: repeatedPattern, example: 'AP12345678901' }));
    expect(testIdFormat('AP1234567890', { mask: 'AP#{11}', pattern: quantifierPattern, example: 'AP12345678901' }))
      .toBe(false); // one digit short, same as the repeated form
  });

  it('a quantifier can appear on any placeholder, not just at the mask end (full mask language is unrestricted — only the client UI\'s live-masked-input widget restricts quantifiers to the last token)', () => {
    const pattern = buildIdFormatPattern('@{2,3}-####');
    expect(testIdFormat('CS-2024', { mask: '@{2,3}-####', pattern, example: 'CS-2024' })).toBe(true);
    expect(testIdFormat('CSE-2024', { mask: '@{2,3}-####', pattern, example: 'CS-2024' })).toBe(true);
    expect(testIdFormat('C-2024', { mask: '@{2,3}-####', pattern, example: 'CS-2024' })).toBe(false); // only 1 letter, needs 2-3
  });
});
