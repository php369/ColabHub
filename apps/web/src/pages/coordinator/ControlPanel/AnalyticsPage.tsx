import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Users, GraduationCap, TrendingUp } from 'lucide-react';
import { api } from '../../../utils/api';
import { useApiQuery } from '../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../lib/queryKeys';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { useTermTracks } from './hooks/useTermTracks';
import { useControlPanelBase } from './useControlPanelBase';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../../components/admin/InstituteSelect';
import { PageHeader } from '../../../components/layout/PageHeader';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { AnalyticsPageSkeleton } from './components/LoadingSkeletons';
import { SkeletonList } from '../../../components/ui/skeletons';
import { DistributionChart, TermComparisonChart, MarkDistribution, TermComparisonRow } from '../../../components/analytics/AnalyticsCharts';

/**
 * P8 admin analytics: per-faculty/per-student performance, mark-distribution
 * histogram + Gaussian overlay, term-over-term comparison. Chart rendering
 * (plain SVG, no chart-library dependency) lives in the shared
 * AnalyticsCharts module (G11) so the view-only role's dedicated pages can
 * reuse it without duplicating the layout math.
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

export function AnalyticsPage() {
  const { basePath, rootLabel } = useControlPanelBase();
  // P9A.1: cache-backed query fetches itself — no fetch-on-mount effect.
  const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
  // Admin-only fetch (GET /institutes/admin) — same guard as every other
  // gated Control Panel surface.
  const { institutes } = useActiveInstitutes(isAdminScope);
  const { trackOptions, loading: tracksLoading } = useTermTracks(instituteId);
  const [selectedTrackId, setSelectedTrackId] = useState('');
  const [selectedComponent, setSelectedComponent] = useState('');

  useEffect(() => {
    setSelectedTrackId('');
  }, [instituteId]);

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
              <SelectItem key={opt.track._id} value={opt.track._id}>{opt.projectType.code}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center gap-2 text-base font-semibold text-text"><Users className="w-5 h-5 text-primary" /> Faculty performance</div>
        {facultyQuery.isLoading ? (
          <div className="py-4"><SkeletonList count={3} /></div>
        ) : facultyQuery.isError ? (
          <DashedEmptyRegion
            variant="error"
            size="md"
            title="Couldn't load faculty performance"
            description="Something went wrong while fetching this track's data."
            action={<button onClick={() => facultyQuery.refetch()} className="text-sm font-medium text-primary hover:underline">Retry</button>}
          />
        ) : facultyRows.length === 0 ? (
          <DashedEmptyRegion
            icon={Users}
            title="No data yet"
            description="Faculty performance metrics will appear here once this track has activity."
          />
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

      <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center gap-2 text-base font-semibold text-text"><GraduationCap className="w-5 h-5 text-primary" /> Student performance</div>
        {studentQuery.isLoading ? (
          <div className="py-4"><SkeletonList count={3} /></div>
        ) : studentQuery.isError ? (
          <DashedEmptyRegion
            variant="error"
            size="md"
            title="Couldn't load student performance"
            description="Something went wrong while fetching this track's data."
            action={<button onClick={() => studentQuery.refetch()} className="text-sm font-medium text-primary hover:underline">Retry</button>}
          />
        ) : studentRows.length === 0 ? (
          <DashedEmptyRegion
            icon={GraduationCap}
            title="No data yet"
            description="Student performance metrics will appear here once this track has activity."
          />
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

      <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2 text-base font-semibold text-text"><BarChart3 className="w-5 h-5 text-primary" /> Mark distribution</div>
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
          <p className="text-sm text-textSecondary">Select a component to see its distribution.</p>
        ) : distributionQuery.isLoading ? (
          <SkeletonList count={2} />
        ) : distributionQuery.isError ? (
          <DashedEmptyRegion
            variant="error"
            size="md"
            title="Couldn't load the distribution"
            description="Something went wrong while fetching this component's marks."
            action={<button onClick={() => distributionQuery.refetch()} className="text-sm font-medium text-primary hover:underline">Retry</button>}
          />
        ) : distribution ? (
          <DistributionChart dist={distribution} />
        ) : (
          <DashedEmptyRegion
            icon={BarChart3}
            title="No marks yet"
            description="Scores will appear here once evaluations are recorded for this component."
          />
        )}
      </section>

      {termComparison.length > 1 && (
        <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-text"><TrendingUp className="w-5 h-5 text-primary" /> Term-over-term ({selectedOption?.projectType.label})</div>
          <p className="text-xs text-textSecondary">Average total marks per term, across active and archived terms of this project type.</p>
          <TermComparisonChart rows={termComparison} />
        </section>
      )}
      </div>
  );

  return (
    <>
      <PageHeader
        title="Analytics"
        icon={<BarChart3 className="w-6 h-6" />}
        iconVariant="bare"
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: rootLabel, path: basePath },
          { label: 'Analytics' },
        ]}
        actions={isAdminScope ? (
          <InstituteSelect institutes={institutes} value={instituteId} onChange={setInstituteId} />
        ) : undefined}
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto">
          {tracksLoading && trackOptions.length === 0 ? <AnalyticsPageSkeleton /> : content}
        </div>
      </div>
    </>
  );
}
