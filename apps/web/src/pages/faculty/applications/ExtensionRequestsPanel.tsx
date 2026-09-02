import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Maximize2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../../utils/api';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { Label } from '../../../components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { PageEmptyRegion } from '../../../components/layout/PageEmptyRegion';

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

const STATUS_LABEL: Record<ExtensionRequest['status'], string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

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
    <div className="flex min-h-0 flex-1 flex-col">
      {!requests?.length ? (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <DashedEmptyRegion
            size="lg"
            icon={Maximize2}
            title="No extension requests yet"
            description="Use one when a group needs to grow beyond the track's member cap."
            action={assignedProjects.length > 0 ? (
              <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
                <Plus className="mr-1 h-4 w-4" /> New request
              </Button>
            ) : undefined}
          />
        </PageEmptyRegion>
      ) : (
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

          {requests.map(r => (
            <SurfaceCard key={r._id} static className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">
                    {r.projectId.title}
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{r.projectId.projectId}</span>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Cap {r.currentMaxSize} → <b>{r.requestedMaxSize}</b>
                    {' · '}
                    {new Date(r.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                  <p className="mt-1 text-xs italic text-muted-foreground">"{r.reason}"</p>
                  {r.decisionNote && <p className="mt-1 text-xs text-muted-foreground">Coordinator note: {r.decisionNote}</p>}
                </div>
                <Badge variant={STATUS_VARIANT[r.status]}>{STATUS_LABEL[r.status]}</Badge>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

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
              <Label htmlFor="ext-reason">Reason (minimum 10 characters)</Label>
              <Textarea id="ext-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} rows={3} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button variant="primary" disabled={!valid} loading={create.isPending} onClick={() => create.mutate()}>
              Submit request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
