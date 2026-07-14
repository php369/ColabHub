import { useState } from 'react';
import { User, Users, Lock } from 'lucide-react';
import { GlassCard } from '../../../components/ui/GlassCard';
import { ConfirmationModal } from '../../../components/ui/ConfirmationModal';
import { cn } from '../../../lib/utils';
import { useChoosePath } from './hooks';
import type { GroupRules } from './types';

/**
 * Step 1 of the split flow: pick solo or group. The choice locks on the
 * enrollment (server-enforced); the UI says so up front.
 */
export function PathChoice({ trackId, groupRules, windowOpen }: {
  trackId: string;
  groupRules?: GroupRules;
  windowOpen: boolean;
}) {
  const choosePath = useChoosePath(trackId);
  const [pending, setPending] = useState<'solo' | 'group' | null>(null);
  const allowSolo = groupRules?.allowSolo ?? true;

  return (
    <GlassCard className="p-8">
      <div className="mb-6 text-center">
        <h2 className="text-xl font-semibold">How do you want to apply?</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          <Lock className="mr-1 inline h-3.5 w-3.5" />
          This choice is locked once made. Changing it later means restarting your application from scratch.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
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
          <h3 className="font-semibold">Apply solo</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Work on a project alone. You can still team up later through a team-up request.
          </p>
          {!allowSolo && (
            <p className="mt-2 text-xs font-medium text-amber-600">Solo applications are disabled for this track.</p>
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
          <h3 className="font-semibold">Form or join a group</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {groupRules
              ? `Groups of ${groupRules.minSize}–${groupRules.maxSize} members. Create a group or join one with its code.`
              : 'Create a group or join one with its code.'}
          </p>
        </button>
      </div>

      {!windowOpen && (
        <p className="mt-4 text-center text-sm text-amber-600">
          The application window is closed — you can choose a path once it opens.
        </p>
      )}

      <ConfirmationModal
        isOpen={pending !== null}
        onClose={() => setPending(null)}
        onConfirm={() => {
          if (pending) choosePath.mutate(pending, { onSettled: () => setPending(null) });
        }}
        title={pending === 'solo' ? 'Apply solo?' : 'Apply as a group?'}
        message={
          'This locks your application path. To switch later you would have to restart your application, '
          + 'which deletes all progress.'
        }
        confirmText={pending === 'solo' ? 'Lock in solo' : 'Lock in group'}
        type="warning"
      />
    </GlassCard>
  );
}
