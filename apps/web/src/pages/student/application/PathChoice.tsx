import { useState } from 'react';
import { User, Users, Lock, History, X, Loader2 } from 'lucide-react';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Reveal } from '../../../components/ui/Reveal';
import { cn } from '../../../lib/utils';
import {
  useChoosePath,
  useEligibleSourceProjects,
  useMyCarryForward,
  useCancelCarryForward,
  useIncomingJoinRequests,
} from './hooks';
import type { GroupRules } from './types';
import { CarryForwardPicker } from './CarryForwardPicker';
import { JoinRequestsPanel } from './RequestsPanel';

/**
 * Step 1 of the split flow: pick solo, group, or continue a past project.
 */
export function PathChoice({ trackId, groupRules, windowOpen }: {
  trackId: string;
  groupRules?: GroupRules;
  windowOpen: boolean;
}) {
  const choosePath = useChoosePath(trackId);
  const [pending, setPending] = useState<'solo' | 'group' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const allowSolo = groupRules?.allowSolo ?? true;
  // Stay inert from the confirm click until the phase-state refetch swaps this
  // component out — isSuccess persists across that gap (we unmount before it
  // would ever matter again).
  const busy = choosePath.isPending || choosePath.isSuccess;

  const { data: eligibleProjects } = useEligibleSourceProjects();
  const { data: myCarryForward } = useMyCarryForward(trackId);
  const cancelCarryForward = useCancelCarryForward();
  const hasEligibleProjects = (eligibleProjects?.length ?? 0) > 0;

  // Pending invitations on this track that choosing "solo" would auto-decline.
  const { data: incomingAll } = useIncomingJoinRequests();
  const pendingInviteCount = (incomingAll ?? []).filter(
    r => r.trackId === trackId && (r.kind === 'team-up' || r.kind === 'invite-student'),
  ).length;

  if (myCarryForward) {
    const sourceProject = typeof myCarryForward.sourceProjectId === 'object' ? myCarryForward.sourceProjectId : null;
    return (
      <Reveal>
        <SurfaceCard static className="text-center">
          <History className="mx-auto mb-3 h-8 w-8 text-primary" />
          <h2 className="font-heading text-lg font-bold text-text">Continuation request pending</h2>
          <p className="mt-2 text-sm text-textSecondary max-w-md mx-auto">
            You asked to continue {sourceProject ? `"${sourceProject.title}"` : 'a past project'} into this track.
            Your faculty mentor will decide — we&apos;ll notify you either way.
          </p>
          <Badge variant="warning" className="mt-3">Awaiting faculty decision</Badge>
          <div className="mt-5">
            <Button
              variant="outline"
              size="sm"
              loading={cancelCarryForward.isPending}
              onClick={() => cancelCarryForward.mutate(myCarryForward._id)}
            >
              <X className="mr-1 h-4 w-4" /> Cancel request
            </Button>
          </div>
        </SurfaceCard>
      </Reveal>
    );
  }

  return (
    <Reveal>
      <div className="space-y-6">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="font-heading text-lg font-semibold tracking-tight text-text sm:text-xl [text-wrap:pretty]">
            How do you want to apply?
          </h2>
          <p className="mt-3 text-sm text-textSecondary">
            <Lock className="mr-1 inline h-3.5 w-3.5" aria-hidden />
            This choice locks once made. To change it later, you&apos;ll need to restart your application.
          </p>
        </div>

        {/* Invitations already waiting on this student — surfaced above the
            choice, since accepting one skips the path decision entirely and
            choosing "solo" would decline them. */}
        <JoinRequestsPanel trackId={trackId} windowOpen={windowOpen} incomingOnly />

        <div className={cn(
          'mx-auto grid w-full gap-4',
          hasEligibleProjects ? 'max-w-5xl md:grid-cols-3' : 'max-w-3xl md:grid-cols-2',
        )}>
          <PathOptionCard
            disabled={!windowOpen || !allowSolo || busy}
            onClick={() => setPending('solo')}
            icon={User}
            title="Apply solo"
            description="Work on a project alone. You can still team up later through a team-up request."
            footnote={!allowSolo ? 'Solo applications are disabled for this track.' : undefined}
          />
          <PathOptionCard
            disabled={!windowOpen || busy}
            onClick={() => setPending('group')}
            icon={Users}
            title="Form or join a group"
            description={
              groupRules
                ? `Work as a team of up to ${groupRules.maxSize}. Create a group and invite others, or join one with a code.`
                : 'Create a group or join one with its code.'
            }
          />
          {hasEligibleProjects && (
            <PathOptionCard
              disabled={!windowOpen || busy}
              onClick={() => setPickerOpen(true)}
              icon={History}
              title="Continue a past project"
              description="Carry forward a completed project from an earlier term. The receiving faculty must approve."
            />
          )}
        </div>

        {busy ? (
          <p className="flex items-center justify-center gap-2 text-center text-sm text-textSecondary">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Locking in your choice…
          </p>
        ) : !windowOpen && (
          <p className="text-center text-sm text-warning">
            The application window is closed — you can choose a path once it opens.
          </p>
        )}

        <ConfirmDialog
          open={pending !== null}
          onOpenChange={(open) => !open && setPending(null)}
          onConfirm={() => {
            if (pending) choosePath.mutate(pending, { onSettled: () => setPending(null) });
          }}
          title={pending === 'solo' ? 'Apply solo?' : 'Apply as a group?'}
          description={
            pending === 'solo'
              ? 'This locks your application path. To switch later you would have to restart your '
                + 'application, which deletes all progress.'
                + (pendingInviteCount > 0
                  ? ` You have ${pendingInviteCount} pending team-up ${pendingInviteCount === 1 ? 'invitation' : 'invitations'} on this track — `
                    + 'going solo will decline them.'
                  : '')
              : 'This locks your application path. To switch later you would have to restart your '
                + 'application, which deletes all progress.'
          }
          confirmText={pending === 'solo' ? 'Lock in solo' : 'Lock in group'}
        />

        <CarryForwardPicker
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          trackId={trackId}
          projects={eligibleProjects ?? []}
        />
      </div>
    </Reveal>
  );
}

function PathOptionCard({
  icon: Icon,
  title,
  description,
  onClick,
  disabled,
  footnote,
}: {
  icon: typeof User;
  title: string;
  description: string;
  onClick: () => void;
  disabled?: boolean;
  footnote?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded-lg border border-border bg-surface p-5 text-left',
        'transition-[transform,border-color,box-shadow] duration-200 ease-out',
        'hover:border-primary/30 hover:-translate-y-0.5',
        'hover:shadow-[0_16px_48px_-32px_rgba(0,0,0,0.35)] dark:hover:shadow-[0_16px_48px_-32px_rgba(0,0,0,0.6)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        disabled && 'cursor-not-allowed opacity-50 hover:translate-y-0 hover:shadow-none hover:border-border',
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-text">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-textSecondary">{description}</p>
      {footnote && <p className="mt-2 text-xs font-medium text-warning">{footnote}</p>}
    </button>
  );
}
