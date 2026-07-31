import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Maximize2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../../utils/api';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { Label } from '../../../components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';

interface ExtensionRequest {
  _id: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  currentMaxSize: number;
  requestedMaxSize: number;
  reason: string;
  decisionNote?: string;
  projectId: { _id: string; projectId: string; title: string };
  groupId?: { _id: string; groupCode: string; groupName?: string; maxSizeOverride?: number };
  createdAt: string;
}

const STATUS_VARIANT = {
  pending: 'warning',
  approved: 'success',
  rejected: 'error',
  cancelled: 'secondary',
} as const;

/**
 * Item 6 — faculty side of group-size extensions: request a higher member cap
 * for one of your accepted groups; coordinator/admin decides.
 */
export function ExtensionRequestsPanel({ myProjects }: {
  myProjects: Array<{ _id: string; title: string; status: string }>;
}) {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [requestedMaxSize, setRequestedMaxSize] = useState('');
  const [reason, setReason] = useState('');

  const { data: requests } = useQuery({
    queryKey: ['faculty-extension-requests'],
    queryFn: async () => {
      const res = await api.get<ExtensionRequest[]>('/application-phase/extension-requests');
      return res.success ? (res.data ?? []) : [];
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const res = await api.post('/application-phase/extension-requests', {
        projectId,
        requestedMaxSize: Number(requestedMaxSize),
        reason,
      });
      if (!res.success) throw new Error(res.error?.message || 'Failed to submit request');
      return res.data;
    },
    onSuccess: () => {
      toast.success('Extension request sent to the coordinator');
      queryClient.invalidateQueries({ queryKey: ['faculty-extension-requests'] });
      setCreating(false);
      setProjectId('');
      setRequestedMaxSize('');
      setReason('');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to submit request'),
  });

  const assignedProjects = myProjects.filter(p => p.status === 'assigned');
  const valid = projectId && Number(requestedMaxSize) >= 2 && reason.trim().length >= 10;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Maximize2 className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold text-text">Group-size extension requests</h2>
        </div>
        <Button size="sm" variant="primary" onClick={() => setCreating(true)} disabled={assignedProjects.length === 0}>
          <Plus className="mr-1 h-4 w-4" /> New request
        </Button>
      </div>

      {!requests?.length && (
        <GlassCard className="p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No extension requests yet. Use one when a group needs to grow beyond the track's member cap.
          </p>
        </GlassCard>
      )}

      {requests?.map(r => (
        <GlassCard key={r._id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium">
                {r.projectId.title}
                <span className="ml-2 font-mono text-xs text-muted-foreground">{r.projectId.projectId}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Cap {r.currentMaxSize} → <b>{r.requestedMaxSize}</b> · {new Date(r.createdAt).toLocaleDateString()}
              </p>
              <p className="mt-1 text-xs italic text-muted-foreground">“{r.reason}”</p>
              {r.decisionNote && <p className="mt-1 text-xs text-muted-foreground">Coordinator: {r.decisionNote}</p>}
            </div>
            <Badge variant={STATUS_VARIANT[r.status]}>{r.status}</Badge>
          </div>
        </GlassCard>
      ))}

      <Dialog open={creating} onOpenChange={v => !v && setCreating(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Request a group-size extension</DialogTitle>
            <DialogDescription>
              A coordinator or admin must approve. Once approved, joins and merges follow the new cap for that group only.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <Label>Assigned project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger className="mt-1 w-full"><SelectValue placeholder="Choose a project…" /></SelectTrigger>
                <SelectContent>
                  {assignedProjects.map(p => <SelectItem key={p._id} value={p._id}>{p.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="ext-size">New member cap</Label>
              <Input
                id="ext-size"
                type="number"
                min={2}
                max={50}
                value={requestedMaxSize}
                onChange={e => setRequestedMaxSize(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="ext-reason">Reason (min 10 characters)</Label>
              <Textarea id="ext-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} rows={3} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button variant="primary" disabled={!valid || create.isPending} onClick={() => create.mutate()}>
              {create.isPending ? 'Sending…' : 'Submit request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
