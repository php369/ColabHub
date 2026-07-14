import { describe, it, expect } from 'vitest';
import { getAcademicYear } from './academicYear';

describe('getAcademicYear', () => {
  it('rolls over on 1 August', () => {
    expect(getAcademicYear(new Date(2026, 6, 31))).toBe('2025-26'); // 31 Jul 2026 — tail of prior cycle
    expect(getAcademicYear(new Date(2026, 7, 1))).toBe('2026-27'); // 1 Aug 2026 — new cycle starts
  });

  it('stays in the same cycle through January', () => {
    expect(getAcademicYear(new Date(2027, 0, 15))).toBe('2026-27'); // Jan 2027 is still the 2026-27 cycle
  });

  it('covers the rest of the Aug-Dec half', () => {
    expect(getAcademicYear(new Date(2026, 11, 31))).toBe('2026-27'); // 31 Dec 2026
  });
});
