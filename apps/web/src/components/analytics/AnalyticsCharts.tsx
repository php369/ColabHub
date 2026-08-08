/**
 * Shared SVG chart components for track-analytics data (P8's mark-distribution
 * histogram + Gaussian overlay, term-over-term comparison) — extracted from
 * the coordinator/admin AnalyticsPage (G11) so the view-only role's dedicated
 * pages can render the same charts without duplicating the SVG layout math.
 * Plain SVG, no chart-library dependency, per the dataviz skill's spec: one
 * shared axis, fixed categorical hue order, hairline gridlines, a legend
 * whenever two series are on the same plot.
 */

export interface MarkDistribution {
  componentKey: string; componentName: string; count: number; mean: number; stddev: number;
  min: number; max: number;
  bins: Array<{ rangeStart: number; rangeEnd: number; count: number }>;
  gaussian: Array<{ x: number; y: number }>;
}

export interface TermComparisonRow {
  termId: string; academicYear: string; name: string; status: string;
  trackId: string; studentCount: number; avgTotal: number; publishedPct: number;
}

const SERIES_1 = 'var(--az-series-1)'; // actual distribution
const SERIES_2 = 'var(--az-series-2)'; // normal-curve overlay

export function DistributionChart({ dist }: { dist: MarkDistribution }) {
  const width = 640, height = 260, padL = 40, padR = 16, padT = 16, padB = 32;
  const plotW = width - padL - padR, plotH = height - padT - padB;

  const maxBinCount = Math.max(1, ...dist.bins.map(b => b.count));
  // Rescale the Gaussian density to the same "count" units as the histogram
  // bins (expected count per bin = density * binWidth * N) so both series
  // share one y-axis — never a second scale on the same plot.
  const binWidth = dist.bins[0] ? dist.bins[0].rangeEnd - dist.bins[0].rangeStart : 1;
  const scaledGaussian = dist.gaussian.map(p => ({ x: p.x, y: p.y * binWidth * dist.count }));
  const maxY = Math.max(maxBinCount, ...scaledGaussian.map(p => p.y), 1);

  const xMax = dist.bins.length ? dist.bins[dist.bins.length - 1].rangeEnd : 1;
  const xScale = (x: number) => padL + (x / xMax) * plotW;
  const yScale = (y: number) => padT + plotH - (y / maxY) * plotH;

  const gaussianPath = scaledGaussian.length
    ? scaledGaussian.map((p, i) => `${i === 0 ? 'M' : 'L'}${xScale(p.x)},${yScale(p.y)}`).join(' ')
    : '';

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(maxY * f));

  return (
    <div className="az-viz-root" style={{
      // @ts-expect-error CSS custom properties
      '--az-surface-1': 'var(--color-surface)', '--az-text-primary': 'var(--color-text)', '--az-text-secondary': 'var(--color-textSecondary)',
      '--az-muted': 'var(--color-textSecondary)', '--az-grid': 'var(--color-border)', '--az-series-1': 'var(--chart-1)', '--az-series-2': 'var(--chart-2)',
    }}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2 text-xs">
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm" style={{ background: SERIES_1 }} /> Actual distribution</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-0.5" style={{ background: SERIES_2 }} /> Normal curve</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        {gridLines.map((g, i) => (
          <line key={i} x1={padL} x2={width - padR} y1={yScale(g)} y2={yScale(g)} stroke="var(--az-grid)" strokeWidth={1} />
        ))}
        {gridLines.map((g, i) => (
          <text key={i} x={padL - 8} y={yScale(g) + 4} textAnchor="end" fontSize={11} fill="var(--az-muted)">{g}</text>
        ))}
        {dist.bins.map((b, i) => {
          const x0 = xScale(b.rangeStart), x1 = xScale(b.rangeEnd);
          const barW = Math.max(0, x1 - x0 - 2); // 2px surface gap between bars
          const y = yScale(b.count);
          return (
            <g key={i}>
              <rect x={x0 + 1} y={y} width={barW} height={Math.max(0, padT + plotH - y)} rx={2} fill={SERIES_1}>
                <title>{`${b.rangeStart}–${b.rangeEnd}: ${b.count} student${b.count === 1 ? '' : 's'}`}</title>
              </rect>
            </g>
          );
        })}
        {gaussianPath && <path d={gaussianPath} fill="none" stroke={SERIES_2} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        <line x1={padL} x2={width - padR} y1={padT + plotH} y2={padT + plotH} stroke="var(--az-muted)" strokeWidth={1} />
        {dist.bins.map((b, i) => (
          <text key={i} x={(xScale(b.rangeStart) + xScale(b.rangeEnd)) / 2} y={height - padB + 16} textAnchor="middle" fontSize={10} fill="var(--az-muted)">
            {b.rangeStart}
          </text>
        ))}
      </svg>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-textSecondary mt-1">
        <span>n = {dist.count}</span>
        <span>mean = {dist.mean}</span>
        <span>std dev = {dist.stddev}</span>
        <span>range = {dist.min}–{dist.max}</span>
      </div>
    </div>
  );
}

export function TermComparisonChart({ rows }: { rows: TermComparisonRow[] }) {
  if (rows.length === 0) return null;
  const width = 640, height = 220, padL = 48, padR = 16, padT = 16, padB = 40;
  const plotW = width - padL - padR, plotH = height - padT - padB;
  const maxAvg = Math.max(1, ...rows.map(r => r.avgTotal));
  const bandW = plotW / rows.length;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        {[0, 0.5, 1].map((f, i) => (
          <line key={i} x1={padL} x2={width - padR} y1={padT + plotH * (1 - f)} y2={padT + plotH * (1 - f)} stroke="var(--color-border)" strokeWidth={1} />
        ))}
        {rows.map((r, i) => {
          const barW = Math.min(28, bandW - 16);
          const x = padL + bandW * i + (bandW - barW) / 2;
          const h = (r.avgTotal / maxAvg) * plotH;
          const y = padT + plotH - h;
          return (
            <g key={r.termId}>
              <rect x={x} y={y} width={barW} height={h} rx={4} fill="var(--chart-1)">
                <title>{`${r.academicYear} ${r.name}: avg ${r.avgTotal}, ${r.publishedPct}% published, ${r.studentCount} students`}</title>
              </rect>
              <text x={x + barW / 2} y={y - 6} textAnchor="middle" fontSize={11} fill="var(--color-text)">{r.avgTotal}</text>
              <text x={x + barW / 2} y={height - padB + 16} textAnchor="middle" fontSize={10} fill="var(--color-textSecondary)">{r.academicYear}</text>
            </g>
          );
        })}
        <line x1={padL} x2={width - padR} y1={padT + plotH} y2={padT + plotH} stroke="var(--color-border)" strokeWidth={1} />
      </svg>
    </div>
  );
}
