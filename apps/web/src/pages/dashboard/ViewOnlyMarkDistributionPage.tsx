import { useEffect, useMemo, useState } from 'react';
import { BarChart3, TrendingUp } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { PageHeader } from '../../components/layout/PageHeader';
import { useTermTracks } from '../coordinator/ControlPanel/hooks/useTermTracks';
import { DistributionChart, TermComparisonChart, MarkDistribution, TermComparisonRow } from '../../components/analytics/AnalyticsCharts';

/**
 * G11 — one of the view-only role's dedicated analytics pages (GD10): mark
 * distribution histogram + term-over-term comparison, the "graphs" page of
 * the four-page split. See ViewOnlyStudentPerformancePage's header comment
 * for the shared rationale. Term-comparison is scoped server-side to the
 * caller's own institute (analyticsService.getTermComparison) since
 * ProjectType — unlike Track — carries no instituteId of its own.
 */

export function ViewOnlyMarkDistributionPage() {
  const { trackOptions, loading: tracksLoading } = useTermTracks();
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

  const distributionQuery = useApiQuery<MarkDistribution>(
    queryKeys.admin.analytics('mark-distribution', { trackId: selectedTrackId, componentKey: selectedComponent }),
    () => api.get<MarkDistribution>(`/analytics/tracks/${selectedTrackId}/mark-distribution`, { componentKey: selectedComponent }),
    { enabled: !!selectedTrackId && !!selectedComponent, staleTime: staleTimes.standard }
  );
  // Silently empty on failure — a "nice to have" section already hidden
  // below a length>1 gate, not core analytics (matches AnalyticsPage).
  const termComparisonQuery = useApiQuery<TermComparisonRow[]>(
    queryKeys.admin.analytics('term-comparison', { projectTypeId: selectedOption?.projectType._id ?? '' }),
    () => api.get<TermComparisonRow[]>(`/analytics/project-types/${selectedOption?.projectType._id}/term-comparison`),
    { enabled: !!selectedOption, staleTime: staleTimes.standard, retry: 0 }
  );

  const distribution = distributionQuery.data ?? null;
  const termComparison = termComparisonQuery.data ?? [];

  if (!tracksLoading && trackOptions.length === 0) {
    return (
      <StudentPageRoot>
        <PageHeader
          title="Mark Distribution"
          icon={<BarChart3 className="w-6 h-6" />}
          iconVariant="bare"
        />
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <EmptyState variant="not-yet-open" title="No active term"
            description="There's no active term to show mark distribution for yet." />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  return (
    <>
      <PageHeader
        title="Mark Distribution"
        icon={<BarChart3 className="w-6 h-6" />}
        iconVariant="bare"
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-6">
          <>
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
          </>
        </div>
      </div>
    </>
  );
}
