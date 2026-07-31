import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { History, Users as UsersIcon, User as UserIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../../utils/api';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Textarea } from '../../../components/ui/Textarea';
import { Label } from '../../../components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { SkeletonList } from '../../../components/ui/skeletons';

interface CarryForwardMember {
  userId: { _id: string; name: string; email: string; studentId?: string } | string;
  eligible: boolean;
  reason?: string;
}

interface CarryForwardRequest {
  _id: string;
  status: 'pending' | 'approved' | 'declined' | 'cancelled';
  sourceProjectId: { _id: string; projectId: string; title: string; brief?: string; department?: string };
  requestedById?: { _id: string; name: string; email: string; studentId?: string };
  memberSnapshot: CarryForwardMember[];
  decisionReason?: string;
  createdAt: string;
}

const STATUS_VARIANT = {
  pending: 'warning',
  approved: 'success',
  declined: 'error',
  cancelled: 'secondary',
} as const;

/**
 * P7 (D6/D7) — faculty side of carry-forward: review a former student's
 * request to continue a completed project into this term, and approve
 * (instantiates the new group + project directly, skipping the marketplace)
 * or decline (the requester falls back to the normal application flow).
 */
export function CarryForwardPanel() {
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<{ req: CarryForwardRequest; action: 'approve' | 'decline' } | null>(null);
  const [note, setNote] = useState('');

  const { data: requests, isLoading } = useQuery({
    queryKey: ['faculty-carry-forward-requests'],
    queryFn: async () => {
      const res = await api.get<CarryForwardRequest[]>('/application-phase/carry-forward/incoming');
      return res.success ? (res.data ?? []) : [];
    },
  });

  const decide = useMutation({
    mutationFn: async ({ req, action }: { req: CarryForwardRequest; action: 'approve' | 'decline' }) => {
      const res = await api.post(`/application-phase/carry-forward/${req._id}/${action}`, { note: note || undefined });
      if (!res.success) throw new Error(res.error?.message || `Failed to ${action}`);
      return res.data;
    },
    onSuccess: (_data, vars) => {
      toast.success(vars.action === 'approve'
        ? 'Carry-forward approved — the group and project are live'
        : 'Carry-forward declined');
      queryClient.invalidateQueries({ queryKey: ['faculty-carry-forward-requests'] });
      setDecision(null);
      setNote('');
    },
    onError: (e: any) => toast.error(e?.message || 'Action failed'),
  });

  const pending = (requests ?? []).filter(r => r.status === 'pending');
  const decided = (requests ?? []).filter(r => r.status !== 'pending');

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <History className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold text-text">Carry-forward requests</h2>
      </div>

      {isLoading ? (
        <SkeletonList count={2} />
      ) : pending.length === 0 && decided.length === 0 && (
        <GlassCard className="p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No continuation requests yet. When a former student asks to carry a completed project into this term, it shows up here.
          </p>
        </GlassCard>
      )}

      {pending.map(req => (
        <GlassCard key={req._id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-sm font-semibold">{req.sourceProjectId.title}</h3>
                <Badge variant={STATUS_VARIANT[req.status]} size="sm">{req.status}</Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Requested by {req.requestedById?.name ?? 'a former member'} · {new Date(req.createdAt).toLocaleDateString()}
              </p>
              <div className="mt-3">
                <p className="text-xs font-medium text-muted-foreground">Original team</p>
                <ul className="mt-1 space-y-1">
                  {req.memberSnapshot.map(m => {
                    const person = typeof m.userId === 'object' ? m.userId : null;
                    return (
                      <li key={person?._id ?? String(m.userId)} className="flex items-center gap-2 text-sm">
                        {person?.name === req.requestedById?.name ? <UsersIcon className="h-3.5 w-3.5 text-muted-foreground" /> : <UserIcon className="h-3.5 w-3.5 text-muted-foreground" />}
                        <span>{person?.name ?? 'Unknown'}</span>
                        <Badge variant={m.eligible ? 'success' : 'error'} size="sm">
                          {m.eligible ? 'eligible' : (m.reason ?? 'not eligible')}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" variant="primary" onClick={() => setDecision({ req, action: 'approve' })}>
                Approve
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDecision({ req, action: 'decline' })}>
                Decline
              </Button>
            </div>
          </div>
        </GlassCard>
      ))}

      {decided.length > 0 && (
        <div className="space-y-2 pt-2">
          <p className="text-xs font-medium text-muted-foreground">Past decisions</p>
          {decided.map(req => (
            <div key={req._id} className="flex items-center justify-between rounded-lg border border-border p-3 opacity-70">
              <div>
                <p className="text-sm font-medium">{req.sourceProjectId.title}</p>
                {req.decisionReason && <p className="text-xs text-muted-foreground">{req.decisionReason}</p>}
              </div>
              <Badge variant={STATUS_VARIANT[req.status]} size="sm">{req.status}</Badge>
            </div>
          ))}
        </div>
      )}

      <Dialog open={decision !== null} onOpenChange={v => !v && setDecision(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {decision?.action === 'approve' ? 'Approve this continuation?' : 'Decline this continuation?'}
            </DialogTitle>
            <DialogDescription>
              {decision?.action === 'approve'
                ? 'This creates a new group and project here directly, pre-linked to you — no marketplace step. Only title, description and the lineage link carry over; no marks, submissions or panel assignments.'
                : 'The requester will be notified and returned to the normal application flow (solo/group choice).'}
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="cf-note">
              {decision?.action === 'decline' ? 'Reason (required, shared with the requester)' : 'Note (optional)'}
            </Label>
            <Textarea id="cf-note" value={note} onChange={e => setNote(e.target.value)} maxLength={1000} rows={3} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecision(null)}>Cancel</Button>
            <Button
              variant={decision?.action === 'approve' ? 'primary' : 'destructive'}
              disabled={decide.isPending || (decision?.action === 'decline' && note.trim().length < 5)}
              onClick={() => decision && decide.mutate(decision)}
            >
              {decide.isPending ? 'Working…' : decision?.action === 'approve' ? 'Approve' : 'Decline'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
