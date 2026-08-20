export interface FormattableAddress {
  line1: string;
  line2?: string;
  city: string;
  district?: string;
  state: string;
  pin: string;
  country?: string;
}

/**
 * Canonical multi-line postal formatting, used everywhere an address is displayed (billing page,
 * checkout, invoices) — matches GST REG-01's own City/Town/Village + District split, grouped the
 * way India Post recommends (city+district on one line, state+PIN on the next), with country last
 * so it reads correctly for both domestic and international institutes.
 *
 * Renders cleanly from partial/legacy records — e.g. invoice snapshots issued before the
 * `district`/`country` fields existed — by dropping any line that has nothing to show.
 */
export function formatAddressLines(addr: FormattableAddress): string[] {
  const lines: string[] = [];
  if (addr.line1?.trim()) lines.push(addr.line1.trim());
  if (addr.line2?.trim()) lines.push(addr.line2.trim());

  const cityLine = [addr.city?.trim(), addr.district?.trim()].filter(Boolean).join(', ');
  if (cityLine) lines.push(cityLine);

  const stateLine = [addr.state?.trim(), addr.pin?.trim()].filter(Boolean).join(' - ');
  if (stateLine) lines.push(stateLine);

  if (addr.country?.trim()) lines.push(addr.country.trim());

  return lines;
}
