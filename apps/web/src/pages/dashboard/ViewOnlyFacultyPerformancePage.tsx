import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { PageHeader } from '../../components/layout/PageHeader';
import { useTermTracks } from '../coordinator/ControlPanel/hooks/useTermTracks';

/**
 * G11 — one of the view-only role's dedicated analytics pages (GD10). See
 * ViewOnlyStudentPerformancePage's header comment for the shared rationale.
 */

interface FacultyRow {
  facultyId: string; name: string; studentsAssigned: number;
  meetingsScheduled: number; meetingsCompleted: number; offlineMeetings: number;
  momSubmitted: number; evaluationsComplete: number; evaluationsPublished: number; gradingProgressPct: number;
}

export function ViewOnlyFacultyPerformancePage() {
  const { trackOptions, loading: tracksLoading } = useTermTracks();
  const [selectedTrackId, setSelectedTrackId] = useState('');

  useEffect(() => {
    if (!selectedTrackId && trackOptions.length > 0) setSelectedTrackId(trackOptions[0].track._id);
  }, [trackOptions, selectedTrackId]);

  const facultyQuery = useApiQuery<FacultyRow[]>(
    queryKeys.admin.analytics('faculty-performance', { trackId: selectedTrackId }),
    () => api.get<FacultyRow[]>(`/analytics/tracks/${selectedTrackId}/faculty-performance`),
    { enabled: !!selectedTrackId, staleTime: staleTimes.standard }
  );
  const facultyRows = facultyQuery.data ?? [];

  if (!tracksLoading && trackOptions.length === 0) {
    return (
      <StudentPageRoot>
        <PageHeader
          title="Faculty Performance"
          icon={<Users className="w-6 h-6" />}
          iconVariant="bare"
        />
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <EmptyState variant="not-yet-open" title="No active term"
            description="There's no active term to show faculty performance for yet." />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  return (
    <>
      <PageHeader
        title="Faculty Performance"
        icon={<Users className="w-6 h-6" />}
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
          </>
        </div>
      </div>
    </>
  );
}
