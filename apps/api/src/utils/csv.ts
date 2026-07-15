/**
 * Shared CSV builder (Phase 8 export framework). Mirrors the escaping
 * `panelService.ts`'s exportCsv already proved out in P6 — quote any field
 * containing a comma, quote, or newline, doubling embedded quotes.
 */
export function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = value instanceof Date ? value.toISOString() : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(escapeCsvValue).join(',')).join('\r\n');
}
