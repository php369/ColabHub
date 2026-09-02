import { useEffect, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { PageHeader } from '../../components/layout/PageHeader';
import { useTermTracks } from '../coordinator/ControlPanel/hooks/useTermTracks';

/**
 * G11 — one of the view-only role's dedicated analytics pages (GD10: a
 * multi-page section instead of one crammed home page). Read-only by
 * construction: no track/track-plan editing affordance, just the same
 * per-track student performance table coordinators see. `useTermTracks()`
 * with no instituteId resolves server-side to the caller's own institute
 * for every non-admin role — this page never needs an institute picker.
 */

interface StudentRow {
  studentId: string; name: string; regNo: string; groupCode?: string;
  meetingsAttended: number; momMeetings: number; evaluationPublished: boolean; total: number | null;
}

export function ViewOnlyStudentPerformancePage() {
  const { trackOptions, loading: tracksLoading } = useTermTracks();
  const [selectedTrackId, setSelectedTrackId] = useState('');

  useEffect(() => {
    if (!selectedTrackId && trackOptions.length > 0) setSelectedTrackId(trackOptions[0].track._id);
  }, [trackOptions, selectedTrackId]);

  const studentQuery = useApiQuery<StudentRow[]>(
    queryKeys.admin.analytics('student-performance', { trackId: selectedTrackId }),
    () => api.get<StudentRow[]>(`/analytics/tracks/${selectedTrackId}/student-performance`),
    { enabled: !!selectedTrackId, staleTime: staleTimes.standard }
  );
  const studentRows = studentQuery.data ?? [];

  if (!tracksLoading && trackOptions.length === 0) {
    return (
      <StudentPageRoot>
        <PageHeader
          title="Student Performance"
          icon={<GraduationCap className="w-6 h-6" />}
          iconVariant="bare"
        />
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <EmptyState variant="not-yet-open" title="No active term"
            description="There's no active term to show student performance for yet." />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  return (
    <>
      <PageHeader
        title="Student Performance"
        icon={<GraduationCap className="w-6 h-6" />}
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
                    <div className="hidden md:block overflow-x-auto max-h-[32rem] overflow-y-auto">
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
                    <div className="md:hidden divide-y divide-border max-h-[32rem] overflow-y-auto">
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
          </>
        </div>
      </div>
    </>
  );
}
