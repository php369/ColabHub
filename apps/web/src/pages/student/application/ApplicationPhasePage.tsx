import { useMemo, useState } from 'react';
import { RotateCcw, GraduationCap, RotateCw } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/layout/PageHeader';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../../components/ui/select';
import { cn } from '../../../utils/cn';
import { ApplicationPhaseSkeleton } from './ApplicationPhaseSkeleton';
import { ApplicationProgressStrip } from './ApplicationProgressStrip';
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
  const { data: enrollments, isLoading: enrollmentsLoading, isError: enrollmentsError, refetch: refetchEnrollments } = useMyEnrollments();
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);

  const activeEnrollment: EnrollmentInfo | undefined = useMemo(() => {
    if (!enrollments?.length) return undefined;
    if (selectedTrackId) {
      return enrollments.find(e => trackIdOf(e) === selectedTrackId) ?? enrollments[0];
    }
    return enrollments[0];
  }, [enrollments, selectedTrackId]);

  const trackId = activeEnrollment ? trackIdOf(activeEnrollment) : undefined;
  const { data: state, isLoading: stateLoading, isError: stateError, refetch: refetchState } = usePhaseState(trackId);
  const { data: windowStatus } = useApplicationWindow(trackId);
  const restart = useRestartPhase(trackId);
  const [showRestart, setShowRestart] = useState(false);

  if (enrollmentsLoading || (trackId && stateLoading)) {
    return (
      <>
        <PageHeader title="Application Phase" description="Loading…" />
        <div className="lg:px-6 lg:pb-6">
          <div className="max-w-6xl mx-auto">
            <ApplicationPhaseSkeleton />
          </div>
        </div>
      </>
    );
  }

  // A failed fetch is a distinct state from "not enrolled" (VD2) — checked
  // before the enrollment-count check below so it isn't misread as one.
  if (enrollmentsError || stateError) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <EmptyState
          variant="error"
          title="Couldn't load your application"
          description="Something went wrong while fetching your application status."
          action={
            <Button onClick={() => (enrollmentsError ? refetchEnrollments() : refetchState())} className="gap-2">
              <RotateCw className="w-4 h-4" /> Retry
            </Button>
          }
        />
      </div>
    );
  }

  if (!enrollments?.length || !activeEnrollment || !trackId) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <EmptyState
          variant="empty"
          icon={GraduationCap}
          title="No active enrolment"
          description="You are not enrolled in any track for the current term."
          subDescription="Contact your coordinator if you believe this is an error."
        />
      </div>
    );
  }

  const trackLabel = labelOf(activeEnrollment);
  const isAccepted = !!state?.enrollment.projectId
    || state?.applications.some(a => a.status === 'approved');
  const windowOpen = windowStatus?.isOpen ?? false;

  return (
    <>
      <PageHeader
        title="Application Phase"
        description={`${trackLabel} · ${termLabelOf(activeEnrollment)}`}
        mobileAction={
          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
              title={windowOpen ? 'Application window open' : 'Application window closed'}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', windowOpen ? 'bg-success' : 'bg-warning')} />
              {windowOpen ? 'Active' : 'Closed'}
            </span>
            {state?.enrollment.applicationPath && !isAccepted && (
              <Button variant="outline" size="sm" className="h-8 px-2" onClick={() => setShowRestart(true)}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Restart
              </Button>
            )}
          </div>
        }
        actions={
          <div className="hidden md:flex flex-wrap items-center justify-end gap-2">
            {enrollments.length > 1 && (
              <Select value={trackId} onValueChange={setSelectedTrackId}>
                <SelectTrigger className="w-[200px] shrink-0"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {enrollments.map(e => (
                    <SelectItem key={trackIdOf(e)} value={trackIdOf(e)}>{labelOf(e)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <span
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
              title={windowOpen ? 'Application window open' : 'Application window closed'}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', windowOpen ? 'bg-success' : 'bg-warning')} />
              {windowOpen ? 'Active' : 'Closed'}
            </span>
            {state?.enrollment.applicationPath && !isAccepted && (
              <Button variant="outline" size="sm" onClick={() => setShowRestart(true)}>
                <RotateCcw className="mr-1 h-4 w-4" /> Restart
              </Button>
            )}
          </div>
        }
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {state && state.enrollment.applicationPath && (
            <ApplicationProgressStrip state={state} isAccepted={isAccepted} />
          )}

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
        </div>
      </div>

      <ConfirmDialog
        open={showRestart}
        onOpenChange={setShowRestart}
        onConfirm={() => {
          restart.mutate(undefined, { onSettled: () => setShowRestart(false) });
        }}
        title="Restart application?"
        description={
          'This permanently deletes your application-phase progress: your path choice, '
          + 'pending applications and — if you lead a group — the entire group for every member. '
          + 'This cannot be undone.'
        }
        confirmText="Delete everything and restart"
        destructive
      />
    </>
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
