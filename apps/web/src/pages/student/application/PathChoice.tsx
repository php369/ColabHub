import { useState } from 'react';
import { User, Users, Lock, History, X } from 'lucide-react';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { cn } from '../../../lib/utils';
import { useChoosePath, useEligibleSourceProjects, useMyCarryForward, useCancelCarryForward } from './hooks';
import type { GroupRules } from './types';
import { CarryForwardPicker } from './CarryForwardPicker';

/**
 * Step 1 of the split flow: pick solo, group, or continue a past project
 * (P7 carry-forward, D6/D7). The choice locks on the enrollment
 * (server-enforced); the UI says so up front. A pending carry-forward request
 * pre-empts the solo/group cards entirely — the leader is committed until the
 * faculty decides (or they cancel).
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

  const { data: eligibleProjects } = useEligibleSourceProjects();
  const { data: myCarryForward } = useMyCarryForward(trackId);
  const cancelCarryForward = useCancelCarryForward();
  const hasEligibleProjects = (eligibleProjects?.length ?? 0) > 0;

  if (myCarryForward) {
    const sourceProject = typeof myCarryForward.sourceProjectId === 'object' ? myCarryForward.sourceProjectId : null;
    return (
      <GlassCard className="p-8 text-center">
        <History className="mx-auto mb-3 h-8 w-8 text-primary" />
        <h2 className="text-lg font-semibold text-text">Continuation request pending</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          You asked to continue {sourceProject ? `"${sourceProject.title}"` : 'a past project'} into this track.
          The faculty hasn't decided yet — you'll be notified either way.
        </p>
        <Badge variant="warning" className="mt-3">Pending faculty decision</Badge>
        <div className="mt-5">
          <Button
            variant="outline"
            size="sm"
            disabled={cancelCarryForward.isPending}
            onClick={() => cancelCarryForward.mutate(myCarryForward._id)}
          >
            <X className="mr-1 h-4 w-4" /> Cancel request
          </Button>
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard className="p-8">
      <div className="mb-6 text-center">
        <h2 className="text-lg font-semibold text-text">How do you want to apply?</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          <Lock className="mr-1 inline h-3.5 w-3.5" />
          This choice is locked once made. Changing it later means restarting your application from scratch.
        </p>
      </div>

      <div className={cn('grid gap-4', hasEligibleProjects ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
        <button
          type="button"
          disabled={!windowOpen || !allowSolo}
          onClick={() => setPending('solo')}
          className={cn(
            'rounded-xl border border-border p-6 text-left transition hover:border-primary hover:shadow-md',
            (!windowOpen || !allowSolo) && 'cursor-not-allowed opacity-50'
          )}
        >
          <User className="mb-3 h-8 w-8 text-primary" />
          <h3 className="text-sm font-semibold">Apply solo</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Work on a project alone. You can still team up later through a team-up request.
          </p>
          {!allowSolo && (
            <p className="mt-2 text-xs font-medium text-warning">Solo applications are disabled for this track.</p>
          )}
        </button>

        <button
          type="button"
          disabled={!windowOpen}
          onClick={() => setPending('group')}
          className={cn(
            'rounded-xl border border-border p-6 text-left transition hover:border-primary hover:shadow-md',
            !windowOpen && 'cursor-not-allowed opacity-50'
          )}
        >
          <Users className="mb-3 h-8 w-8 text-primary" />
          <h3 className="text-sm font-semibold">Form or join a group</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {groupRules
              ? `Groups of ${groupRules.minSize}–${groupRules.maxSize} members. Create a group or join one with its code.`
              : 'Create a group or join one with its code.'}
          </p>
        </button>

        {hasEligibleProjects && (
          <button
            type="button"
            disabled={!windowOpen}
            onClick={() => setPickerOpen(true)}
            className={cn(
              'rounded-xl border border-border p-6 text-left transition hover:border-primary hover:shadow-md',
              !windowOpen && 'cursor-not-allowed opacity-50'
            )}
          >
            <History className="mb-3 h-8 w-8 text-primary" />
            <h3 className="text-sm font-semibold">Continue a past project</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Carry forward a completed project from an earlier term. The receiving faculty must approve.
            </p>
          </button>
        )}
      </div>

      {!windowOpen && (
        <p className="mt-4 text-center text-sm text-warning">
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
          'This locks your application path. To switch later you would have to restart your application, '
          + 'which deletes all progress.'
        }
        confirmText={pending === 'solo' ? 'Lock in solo' : 'Lock in group'}
      />

      <CarryForwardPicker
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        trackId={trackId}
        projects={eligibleProjects ?? []}
      />
    </GlassCard>
  );
}
