import { useMemo, useState } from 'react';
import { RotateCcw, GraduationCap, RotateCw, Lock, CalendarClock } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FrozenRegion } from '../../../components/ui/FrozenRegion';
import { PageEmptyRegion, StudentPageRoot } from '../../../components/layout/PageEmptyRegion';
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
  const { data: windowStatus, isLoading: windowLoading } = useApplicationWindow(trackId);
  const restart = useRestartPhase(trackId);
  const [showRestart, setShowRestart] = useState(false);

  if (enrollmentsLoading || (trackId && (stateLoading || windowLoading))) {
    // No PageHeader during load — title must not flash before content settles.
    return <ApplicationPhaseSkeleton />;
  }

  if (enrollmentsError || stateError) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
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
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (!enrollments?.length || !activeEnrollment || !trackId) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="not-yet-open"
            theme="indigo"
            size="lg"
            icon={GraduationCap}
            subtitle="Applications"
            title="No active enrolment"
            description="You are not enrolled in any track for the current term."
            subDescription="Contact your coordinator if you believe this is an error."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  const isAccepted = !!state?.enrollment.projectId
    || state?.applications.some(a => a.status === 'approved');
  const windowOpen = windowStatus?.isOpen ?? false;
  const applicationPhaseStarted = windowStatus?.hasOpened ?? false;
  const hasPath = !!state?.enrollment.applicationPath;

  // Window has run and closed without this student landing an approved
  // application (solo or via their group). The page freezes — the "Closed" pill
  // alone isn't a firm enough stop. Only an accepted student keeps full access
  // to read their own status; "applied but nothing approved" freezes too, with
  // its own copy.
  const frozen = applicationPhaseStarted && !windowOpen && !isAccepted;
  const frozenButApplied = frozen && (state?.applications?.length ?? 0) > 0;

  // Page unlocks when the application window has started (stays active for the
  // rest of the term). Before that — full empty gate, no chrome.
  if (!hasPath && !applicationPhaseStarted) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="not-yet-open"
            theme="indigo"
            size="lg"
            icon={Lock}
            subtitle="Applications"
            title="Applications aren't open yet"
            description="You'll be able to choose a path and apply once the application window opens for this term."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  return (
    <StudentPageRoot>
      <PageHeader
        title="Applications"
        mobileAction={
          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
              title={windowOpen ? 'Application window open' : 'Application window closed'}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', windowOpen ? 'bg-success' : 'bg-warning')} />
              {windowOpen ? 'Active' : 'Closed'}
            </span>
            {hasPath && !isAccepted && !frozen && (
              <Button variant="outline" size="sm" className="h-8 px-2" loading={restart.isPending} onClick={() => setShowRestart(true)}>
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
            {hasPath && !isAccepted && !frozen && (
              <Button variant="outline" size="sm" loading={restart.isPending} onClick={() => setShowRestart(true)}>
                <RotateCcw className="mr-1 h-4 w-4" /> Restart
              </Button>
            )}
          </div>
        }
      />

      <FrozenRegion
        active={frozen}
        overlay={
          <EmptyState
            variant="empty"
            theme="amber"
            size="lg"
            icon={CalendarClock}
            subtitle="Applications"
            title="Application window ended"
            description={
              frozenButApplied
                ? "The application window has closed and none of your applications were approved."
                : "The application window has closed and you don't have an application on record."
            }
            subDescription="Please contact your coordinator or the administrator for assistance."
            className="bg-surface shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)]"
          />
        }
      >
      <div className="flex min-h-0 flex-1 flex-col lg:px-6 lg:pb-6">
        <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col space-y-6">
          {state && hasPath && (
            <ApplicationProgressStrip state={state} isAccepted={isAccepted} />
          )}

          {!hasPath && (
            <PathChoice
              trackId={trackId}
              groupRules={state?.track.groupRules}
              windowOpen={windowOpen}
            />
          )}

          {state?.enrollment.applicationPath === 'group' && !state.group && !isAccepted && (
            <GroupFormation trackId={trackId} state={state} windowOpen={windowOpen} />
          )}

          {hasPath && (state!.enrollment.applicationPath === 'solo' || state!.group || isAccepted) && (
            <ApplicationWorkspace trackId={trackId} state={state!} windowOpen={windowOpen} />
          )}
        </div>
      </div>
      </FrozenRegion>

      <ConfirmDialog
        open={showRestart}
        onOpenChange={setShowRestart}
        onConfirm={() => {
          restart.mutate(undefined, { onSettled: () => setShowRestart(false) });
        }}
        title="Restart application?"
        description={
          'This permanently deletes your application progress: your path choice, '
          + 'pending applications and — if you lead a group — the entire group for every member. '
          + 'This cannot be undone.'
        }
        confirmText="Delete everything and restart"
        destructive
      />
    </StudentPageRoot>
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
