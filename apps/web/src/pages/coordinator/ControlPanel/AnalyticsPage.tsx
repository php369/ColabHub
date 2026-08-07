import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Users, GraduationCap, TrendingUp } from 'lucide-react';
import { api } from '../../../utils/api';
import { useApiQuery } from '../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../lib/queryKeys';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { useTermTracks } from './hooks/useTermTracks';
import { useControlPanelBase } from './useControlPanelBase';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { PageHeader } from '../../../components/layout/PageHeader';

/**
 * P8 admin analytics: per-faculty/per-student performance, mark-distribution
 * histogram + Gaussian overlay, term-over-term comparison. Charts are plain
 * SVG (no new chart-library dependency) built to the dataviz skill's spec:
 * one shared axis, fixed categorical hue order, hairline gridlines, a legend
 * whenever two series are on the same plot.
 */

interface FacultyRow {
  facultyId: string; name: string; studentsAssigned: number;
  meetingsScheduled: number; meetingsCompleted: number; offlineMeetings: number;
  momSubmitted: number; evaluationsComplete: number; evaluationsPublished: number; gradingProgressPct: number;
}
interface StudentRow {
  studentId: string; name: string; regNo: string; groupCode?: string;
  meetingsAttended: number; momMeetings: number; evaluationPublished: boolean; total: number | null;
}
interface MarkDistribution {
  componentKey: string; componentName: string; count: number; mean: number; stddev: number;
  min: number; max: number;
  bins: Array<{ rangeStart: number; rangeEnd: number; count: number }>;
  gaussian: Array<{ x: number; y: number }>;
}
interface TermComparisonRow {
  termId: string; academicYear: string; name: string; status: string;
  trackId: string; studentCount: number; avgTotal: number; publishedPct: number;
}

const SERIES_1 = 'var(--az-series-1)'; // actual distribution
const SERIES_2 = 'var(--az-series-2)'; // normal-curve overlay

function DistributionChart({ dist }: { dist: MarkDistribution }) {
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

function TermComparisonChart({ rows }: { rows: TermComparisonRow[] }) {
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

interface AnalyticsPageProps {
  /**
   * `ViewOnlyDashboard` renders this component directly as a section inside
   * its own page (not a route) — a second sticky `PageHeader` with a
   * "Control Panel" breadcrumb the view-only role doesn't even have access
   * to would stack on top of Home's own header. Suppresses the header and
   * the page-level width/padding wrapper (the embedding page owns those);
   * the content itself is unaffected.
   */
  embedded?: boolean;
}

export function AnalyticsPage({ embedded }: AnalyticsPageProps = {}) {
  const { basePath, rootLabel } = useControlPanelBase();
  // P9A.1: cache-backed query fetches itself — no fetch-on-mount effect.
  const { instituteId } = useInstituteScope();
  const { trackOptions } = useTermTracks(instituteId);
  const [selectedTrackId, setSelectedTrackId] = useState('');
  const [selectedComponent, setSelectedComponent] = useState('');

  useEffect(() => {
    if (!selectedTrackId && trackOptions.length > 0) setSelectedTrackId(trackOptions[0].track._id);
  }, [trackOptions, selectedTrackId]);

  const selectedOption = trackOptions.find(o => o.track._id === selectedTrackId);
  const components = useMemo(() => selectedOption?.track.dom.components ?? [], [selectedOption]);

  useEffect(() => {
    if (components.length > 0 && !components.some(c => c.key === selectedComponent)) {
      setSelectedComponent(components[0].key);
    }
  }, [components, selectedComponent]);

  // P9A.7: each panel is its own cached query, keyed by exactly the params
  // that change its response — switching tracks/components renders instantly
  // from cache on a revisit instead of refetching into a blank table (O4).
  const facultyQuery = useApiQuery<FacultyRow[]>(
    queryKeys.admin.analytics('faculty-performance', { trackId: selectedTrackId }),
    () => api.get<FacultyRow[]>(`/analytics/tracks/${selectedTrackId}/faculty-performance`),
    { enabled: !!selectedTrackId, staleTime: staleTimes.standard }
  );
  const studentQuery = useApiQuery<StudentRow[]>(
    queryKeys.admin.analytics('student-performance', { trackId: selectedTrackId }),
    () => api.get<StudentRow[]>(`/analytics/tracks/${selectedTrackId}/student-performance`),
    { enabled: !!selectedTrackId, staleTime: staleTimes.standard }
  );
  const distributionQuery = useApiQuery<MarkDistribution>(
    queryKeys.admin.analytics('mark-distribution', { trackId: selectedTrackId, componentKey: selectedComponent }),
    () => api.get<MarkDistribution>(`/analytics/tracks/${selectedTrackId}/mark-distribution`, { componentKey: selectedComponent }),
    { enabled: !!selectedTrackId && !!selectedComponent, staleTime: staleTimes.standard }
  );
  // Silently empty on failure (as before this phase) — it's a "nice to have"
  // section already hidden below a length>1 gate, not core analytics.
  const termComparisonQuery = useApiQuery<TermComparisonRow[]>(
    queryKeys.admin.analytics('term-comparison', { projectTypeId: selectedOption?.projectType._id ?? '' }),
    () => api.get<TermComparisonRow[]>(`/analytics/project-types/${selectedOption?.projectType._id}/term-comparison`),
    { enabled: !!selectedOption, staleTime: staleTimes.standard, retry: 0 }
  );

  const facultyRows = facultyQuery.data ?? [];
  const studentRows = studentQuery.data ?? [];
  const distribution = distributionQuery.data ?? null;
  const termComparison = termComparisonQuery.data ?? [];

  const content = (
      <div className="space-y-8 max-w-5xl">
      <div className="space-y-2 max-w-md">
        <label className="text-sm font-semibold text-textSecondary">Track</label>
        <Select value={selectedTrackId} onValueChange={setSelectedTrackId}>
          <SelectTrigger className="w-full h-11 rounded-xl border-border bg-surface">
            <SelectValue placeholder={trackOptions.length === 0 ? "No finalized tracks" : "Select a track"} />
          </SelectTrigger>
          <SelectContent>
            {trackOptions.map((opt) => (
              <SelectItem key={opt.track._id} value={opt.track._id}>{opt.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <section className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center gap-2 text-lg font-semibold text-text"><Users className="w-5 h-5" /> Faculty Performance</div>
        {facultyQuery.isLoading ? (
          <div className="py-8 text-center text-textSecondary text-sm">Loading…</div>
        ) : facultyQuery.isError ? (
          <EmptyState variant="error" size="sm" title="Couldn't load faculty performance"
            description="Something went wrong while fetching this track's data."
            action={<button onClick={() => facultyQuery.refetch()} className="text-sm font-medium text-primary hover:underline">Retry</button>} />
        ) : facultyRows.length === 0 ? (
          <EmptyState variant="empty" size="sm" title="No data yet" description="No faculty performance data for this track yet." />
        ) : (
          <>
            {/* Table-to-card transform (R32 category 6) — a per-faculty
                record list, same category as Feedback/Users, not the
                overflow-x-auto-only fallback. */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-textSecondary/70 text-xs uppercase">
                    <th className="py-2 pr-4">Faculty</th>
                    <th className="py-2 pr-4">Students</th>
                    <th className="py-2 pr-4">Meetings</th>
                    <th className="py-2 pr-4">Offline</th>
                    <th className="py-2 pr-4">MoM Submitted</th>
                    <th className="py-2 pr-4">Grading Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {facultyRows.map((r) => (
                    <tr key={r.facultyId} className="border-t border-border">
                      <td className="py-2 pr-4 font-medium text-text">{r.name}</td>
                      <td className="py-2 pr-4">{r.studentsAssigned}</td>
                      <td className="py-2 pr-4">{r.meetingsCompleted}/{r.meetingsScheduled}</td>
                      <td className="py-2 pr-4">{r.offlineMeetings}</td>
                      <td className="py-2 pr-4">{r.momSubmitted}</td>
                      <td className="py-2 pr-4">{r.gradingProgressPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-border">
              {facultyRows.map((r) => (
                <div key={r.facultyId} className="py-3 space-y-1.5 first:pt-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-text truncate">{r.name}</span>
                    <span className="text-xs font-bold text-text shrink-0">{r.gradingProgressPct}% graded</span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-textSecondary">
                    <span>{r.studentsAssigned} students</span>
                    <span>{r.meetingsCompleted}/{r.meetingsScheduled} meetings</span>
                    <span>{r.offlineMeetings} offline</span>
                    <span>{r.momSubmitted} MoM</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center gap-2 text-lg font-semibold text-text"><GraduationCap className="w-5 h-5" /> Student Performance</div>
        {studentQuery.isLoading ? (
          <div className="py-8 text-center text-textSecondary text-sm">Loading…</div>
        ) : studentQuery.isError ? (
          <EmptyState variant="error" size="sm" title="Couldn't load student performance"
            description="Something went wrong while fetching this track's data."
            action={<button onClick={() => studentQuery.refetch()} className="text-sm font-medium text-primary hover:underline">Retry</button>} />
        ) : studentRows.length === 0 ? (
          <EmptyState variant="empty" size="sm" title="No data yet" description="No student performance data for this track yet." />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface">
                  <tr className="text-left text-textSecondary/70 text-xs uppercase">
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2 pr-4">Reg No</th>
                    <th className="py-2 pr-4">Group</th>
                    <th className="py-2 pr-4">Meetings Attended</th>
                    <th className="py-2 pr-4">MoM Uploaded</th>
                    <th className="py-2 pr-4">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {studentRows.map((r) => (
                    <tr key={r.studentId} className="border-t border-border">
                      <td className="py-2 pr-4 font-medium text-text">{r.name}</td>
                      <td className="py-2 pr-4">{r.regNo}</td>
                      <td className="py-2 pr-4">{r.groupCode ?? '—'}</td>
                      <td className="py-2 pr-4">{r.meetingsAttended}</td>
                      <td className="py-2 pr-4">{r.momMeetings}</td>
                      <td className="py-2 pr-4">{r.total ?? '—'}{r.total !== null && !r.evaluationPublished ? ' (unpublished)' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-border max-h-96 overflow-y-auto">
              {studentRows.map((r) => (
                <div key={r.studentId} className="py-3 space-y-1 first:pt-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-text truncate">{r.name}</span>
                    <span className="text-xs font-bold text-text shrink-0">
                      {r.total ?? '—'}{r.total !== null && !r.evaluationPublished ? ' (unpub)' : ''}
                    </span>
                  </div>
                  <p className="text-xs text-textSecondary font-mono truncate">
                    {r.regNo}{r.groupCode ? ` · Group ${r.groupCode}` : ''}
                  </p>
                  <div className="flex gap-x-3 text-xs text-textSecondary">
                    <span>{r.meetingsAttended} attended</span>
                    <span>{r.momMeetings} MoM uploaded</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2 text-lg font-semibold text-text"><BarChart3 className="w-5 h-5" /> Mark Distribution</div>
          <Select value={selectedComponent} onValueChange={setSelectedComponent}>
            <SelectTrigger className="w-full sm:w-[180px] h-9 rounded-lg border-border bg-surface">
              <SelectValue placeholder="Select component" />
            </SelectTrigger>
            <SelectContent>
              {components.map((c) => (
                <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!selectedComponent ? (
          <p className="text-textSecondary text-sm">Select a component to see its distribution.</p>
        ) : distributionQuery.isLoading ? (
          <p className="text-textSecondary text-sm">Loading…</p>
        ) : distributionQuery.isError ? (
          <EmptyState variant="error" size="sm" title="Couldn't load the distribution"
            description="Something went wrong while fetching this component's marks."
            action={<button onClick={() => distributionQuery.refetch()} className="text-sm font-medium text-primary hover:underline">Retry</button>} />
        ) : distribution ? (
          <DistributionChart dist={distribution} />
        ) : (
          <EmptyState variant="empty" size="sm" title="No marks yet" description="No scores recorded for this component yet." />
        )}
      </section>

      {termComparison.length > 1 && (
        <section className="rounded-2xl border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2 text-lg font-semibold text-text"><TrendingUp className="w-5 h-5" /> Term-over-Term ({selectedOption?.projectType.label})</div>
          <p className="text-xs text-textSecondary">Average total marks per term, across active and archived terms of this project type.</p>
          <TermComparisonChart rows={termComparison} />
        </section>
      )}
      </div>
  );

  if (embedded) return content;

  return (
    <>
      <PageHeader
        title="Analytics"
        description="Performance, mark distributions, and term-over-term comparisons."
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: rootLabel, path: basePath },
          { label: 'Analytics' },
        ]}
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto">
          {content}
        </div>
      </div>
    </>
  );
}
