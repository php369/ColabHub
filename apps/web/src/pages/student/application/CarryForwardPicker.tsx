import { useState } from 'react';
import { History } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { cn } from '../../../lib/utils';
import { useCreateCarryForward } from './hooks';
import type { EligibleSourceProjectInfo } from './types';

/**
 * P7 (D6/D7) — pick a past completed project to continue into this track.
 * Any former member of the project may request it (not just the original
 * leader); the requester becomes the new group's leader if approved.
 */
export function CarryForwardPicker({ isOpen, onClose, trackId, projects }: {
  isOpen: boolean;
  onClose: () => void;
  trackId: string;
  projects: EligibleSourceProjectInfo[];
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const create = useCreateCarryForward(trackId);

  const handleClose = () => {
    setSelected(null);
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={v => !v && handleClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            <History className="mr-2 inline h-5 w-5" />
            Continue a past project
          </DialogTitle>
          <DialogDescription>
            The receiving faculty (your original supervisor) must approve. On approval a new group
            and project are created here directly — no marketplace, no marks or submissions carried over.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-80 space-y-2 overflow-y-auto">
          {projects.map(p => (
            <button
              key={p.sourceProjectId}
              type="button"
              onClick={() => setSelected(p.sourceProjectId)}
              className={cn(
                'w-full rounded-lg border p-3 text-left transition',
                selected === p.sourceProjectId ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
              )}
            >
              <p className="text-sm font-medium">{p.project.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {p.project.projectId} · {p.term.academicYear} {p.term.name}
                {p.sourceGroupId ? '' : ' · solo'}
              </p>
            </button>
          ))}
          {projects.length === 0 && (
            <EmptyState
              variant="empty"
              size="sm"
              icon={History}
              title="No past projects"
              description="No completed past projects are eligible to continue into this track."
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!selected || create.isPending}
            onClick={() => {
              if (!selected) return;
              create.mutate(selected, { onSuccess: handleClose });
            }}
          >
            {create.isPending ? 'Sending…' : 'Send continuation request'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
