/**
 * Public/fallback academic-year label (D21). The cycle runs August–May, so the
 * label rolls over on 1 August: months Aug–Dec of year Y → "Y-(Y+1)", months
 * Jan–Jul of year Y → "(Y-1)-Y" (e.g. Jan 2027 → "2026-27").
 *
 * Authenticated surfaces should prefer the active Term's `academicYear` from
 * the database when one exists (see `useActiveAcademicYear`) — this helper is
 * the public/no-DB fallback path (landing page, and the authenticated
 * fallback when no term is active yet).
 */
export function getAcademicYear(referenceDate: Date = new Date()): string {
  const month = referenceDate.getMonth(); // 0-indexed: 0=Jan, 7=Aug
  const year = referenceDate.getFullYear();
  const startYear = month >= 7 ? year : year - 1;
  const endYear = startYear + 1;
  return `${startYear}-${String(endYear).slice(-2)}`;
}
