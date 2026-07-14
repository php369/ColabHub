import { useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmationModal } from '../../../components/ui/ConfirmationModal';
import { DashboardPageSkeleton } from '../../../components/common/DashboardSkeletons';
import { useMyEnrollments, usePhaseState, useApplicationWindow, useRestartPhase } from './hooks';
import type { EnrollmentInfo, TrackRef } from './types';
import { PathChoice } from './PathChoice';
import { GroupFormation } from './GroupFormation';
import { ApplicationWorkspace } from './ApplicationWorkspace';

/**
 * P3 split flow (item 8): choose solo/group → (group) formation → marketplace,
 * meetings and applications. The path choice is locked; "Restart application"
 * is the destructive escape hatch (typed confirmation, server-audited).
 */
export function ApplicationPhasePage() {
  const { data: enrollments, isLoading: enrollmentsLoading } = useMyEnrollments();
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);

  const activeEnrollment: EnrollmentInfo | undefined = useMemo(() => {
    if (!enrollments?.length) return undefined;
    if (selectedTrackId) {
      return enrollments.find(e => trackIdOf(e) === selectedTrackId) ?? enrollments[0];
    }
    return enrollments[0];
  }, [enrollments, selectedTrackId]);

  const trackId = activeEnrollment ? trackIdOf(activeEnrollment) : undefined;
  const { data: state, isLoading: stateLoading } = usePhaseState(trackId);
  const { data: windowStatus } = useApplicationWindow(trackId);
  const restart = useRestartPhase(trackId);
  const [showRestart, setShowRestart] = useState(false);

  if (enrollmentsLoading || (trackId && stateLoading)) {
    return <DashboardPageSkeleton />;
  }

  if (!enrollments?.length || !activeEnrollment || !trackId) {
    return (
      <GlassCard className="p-8 text-center">
        <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-amber-500" />
        <h2 className="text-lg font-semibold">No active enrollment</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          You are not enrolled in any track for the current term. Contact your coordinator if you believe this is an error.
        </p>
      </GlassCard>
    );
  }

  const trackLabel = labelOf(activeEnrollment);
  const isAccepted = !!state?.enrollment.projectId
    || state?.applications.some(a => a.status === 'approved');
  const windowOpen = windowStatus?.isOpen ?? false;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Application Phase</h1>
          <p className="text-sm text-muted-foreground">
            {trackLabel} · {termLabelOf(activeEnrollment)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {enrollments.length > 1 && (
            <select
              className="rounded-md border border-border bg-background px-3 py-2 text-sm"
              value={trackId}
              onChange={e => setSelectedTrackId(e.target.value)}
            >
              {enrollments.map(e => (
                <option key={trackIdOf(e)} value={trackIdOf(e)}>{labelOf(e)}</option>
              ))}
            </select>
          )}
          <Badge variant={windowOpen ? 'success' : 'warning'}>
            {windowOpen ? 'Application window open' : 'Application window closed'}
          </Badge>
          {state?.enrollment.applicationPath && !isAccepted && (
            <Button variant="outline" size="sm" onClick={() => setShowRestart(true)}>
              <RotateCcw className="mr-1 h-4 w-4" /> Restart application
            </Button>
          )}
        </div>
      </div>

      {!state?.enrollment.applicationPath && (
        <PathChoice
          trackId={trackId}
          groupRules={state?.track.groupRules}
          windowOpen={windowOpen}
        />
      )}

      {state?.enrollment.applicationPath === 'group' && !state.group && !isAccepted && (
        <GroupFormation trackId={trackId} state={state} windowOpen={windowOpen} />
      )}

      {state?.enrollment.applicationPath && (state.enrollment.applicationPath === 'solo' || state.group || isAccepted) && (
        <ApplicationWorkspace trackId={trackId} state={state} windowOpen={windowOpen} />
      )}

      <ConfirmationModal
        isOpen={showRestart}
        onClose={() => setShowRestart(false)}
        onConfirm={() => {
          restart.mutate(undefined, { onSettled: () => setShowRestart(false) });
        }}
        title="Restart application?"
        message={
          'This permanently deletes your application-phase progress: your path choice, '
          + 'pending applications and — if you lead a group — the entire group for every member. '
          + 'This cannot be undone.'
        }
        confirmText="Delete everything and restart"
        type="danger"
      />
    </div>
  );
}

function trackIdOf(e: EnrollmentInfo): string {
  return typeof e.trackId === 'string' ? e.trackId : e.trackId._id;
}

function labelOf(e: EnrollmentInfo): string {
  if (typeof e.trackId === 'string') return 'Track';
  const track = e.trackId as TrackRef;
  const pt = track.projectTypeId;
  return typeof pt === 'object' && pt ? (pt.label || pt.code) : 'Track';
}

function termLabelOf(e: EnrollmentInfo): string {
  return typeof e.termId === 'object' && e.termId
    ? `${e.termId.academicYear} ${e.termId.name}`
    : '';
}
