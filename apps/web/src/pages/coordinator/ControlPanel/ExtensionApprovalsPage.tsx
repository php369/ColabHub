import { useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { toastAfterClose } from '../../../hooks/ui/toastAfterClose';
import { api } from '../../../utils/api';
import { useApiQuery, useApiMutation } from '../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../lib/queryKeys';
import { useControlPanelBase } from './useControlPanelBase';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../../components/admin/InstituteSelect';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../../components/layout/PageEmptyRegion';
import { ControlPanelScopeBar } from './components/ControlPanelScopeBar';
import { ExtensionsSkeleton } from './components/LoadingSkeletons';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { Textarea } from '../../../components/ui/Textarea';
import { Label } from '../../../components/ui/label';
import { EmptyState } from '../../../components/ui/EmptyState';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';

interface ExtensionRequest {
  _id: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  currentMaxSize: number;
  requestedMaxSize: number;
  reason: string;
  decisionNote?: string;
  facultyId: { _id: string; name: string; email: string };
  projectId: { _id: string; projectId: string; title: string };
  groupId?: { _id: string; groupCode: string; groupName?: string; members: Array<{ name: string }>; maxSizeOverride?: number };
  decidedBy?: { name: string };
  createdAt: string;
}

/**
 * P3 item 6 — coordinator/admin decision surface for faculty group-size
 * extension requests. Approval writes the per-group override (audited
 * server-side); every join/merge check then follows the new cap.
 */
export function ExtensionApprovalsPage() {
  const { basePath, rootLabel } = useControlPanelBase();
  const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
  // Admin-only fetch (GET /institutes/admin) — same guard as every other
  // gated Control Panel surface.
  const { institutes } = useActiveInstitutes(isAdminScope);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [deciding, setDeciding] = useState<{ request: ExtensionRequest; action: 'approve' | 'reject' } | null>(null);
  const [note, setNote] = useState('');

  const { data: requests, isLoading, isError, refetch } = useApiQuery<ExtensionRequest[]>(
    queryKeys.extensions.list(statusFilter, instituteId),
    () => api.get<ExtensionRequest[]>(
      '/application-phase/extension-requests',
      {
        ...(statusFilter && statusFilter !== 'all' ? { status: statusFilter } : {}),
        ...(instituteId ? { instituteId } : {}),
      }
    ),
    { staleTime: staleTimes.standard }
  );

  const decide = useApiMutation<unknown, { request: ExtensionRequest; action: 'approve' | 'reject' }>(
    ({ request, action }) => api.post(`/application-phase/extension-requests/${request._id}/${action}`, {
      note: note || undefined,
    }),
    {
      invalidates: [queryKeys.extensions.all],
      onSuccess: (_d, vars) => {
        setDeciding(null);
        setNote('');
        toastAfterClose(
          vars.action === 'approve'
            ? `Cap raised to ${vars.request.requestedMaxSize} for that group`
            : 'Request rejected',
        );
      },
    }
  );

  return (
    <PageRoot>
      <PageHeader
        title="Size extensions"
        icon={<Maximize2 className="w-6 h-6" />}
        iconVariant="bare"
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: rootLabel, path: basePath },
          { label: 'Size Extensions' },
        ]}
        actionsGrow
        actions={
          <ControlPanelScopeBar>
            {isAdminScope && (
              <InstituteSelect institutes={institutes} value={instituteId} onChange={setInstituteId} className="h-9 w-[180px] shrink-0 bg-surface" />
            )}
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-[140px] shrink-0 bg-surface">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="all">All</SelectItem>
              </SelectContent>
            </Select>
          </ControlPanelScopeBar>
        }
      />

      <AdminPageBody fill className="space-y-4">
      {isLoading && <ExtensionsSkeleton />}

      {!isLoading && isError && (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <EmptyState
            variant="error"
            title="Couldn't load extension requests"
            description="Something went wrong while fetching these requests."
            action={<Button onClick={() => refetch()}>Retry</Button>}
          />
        </PageEmptyRegion>
      )}

      {!isLoading && !isError && !requests?.length && (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <DashedEmptyRegion
            icon={Maximize2}
            title={statusFilter === 'pending' ? 'No pending requests' : statusFilter === 'all' ? 'No extension requests' : `No ${statusFilter} requests`}
            description={
              statusFilter === 'pending'
                ? 'Faculty size-extension requests will appear here when submitted.'
                : statusFilter === 'all'
                  ? 'No group size extensions have been recorded yet.'
                  : 'Try another status filter to see more requests.'
            }
          />
        </PageEmptyRegion>
      )}

      {!isLoading && !isError && requests?.map(r => (
        <SurfaceCard key={r._id} static className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium">
                {r.projectId.title}
                <span className="ml-2 font-mono text-xs text-muted-foreground">{r.projectId.projectId}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Requested by {r.facultyId?.name} · cap {r.currentMaxSize} → <b>{r.requestedMaxSize}</b>
                {r.groupId && ` · group ${r.groupId.groupName || r.groupId.groupCode} (${r.groupId.members?.length ?? '?'} members)`}
              </p>
              <p className="mt-1 text-xs italic text-muted-foreground">“{r.reason}”</p>
              {r.decisionNote && <p className="mt-1 text-xs text-muted-foreground">Decision note: {r.decisionNote}</p>}
            </div>
            {r.status === 'pending' ? (
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={() => setDeciding({ request: r, action: 'approve' })}>
                  Approve
                </Button>
                <Button size="sm" variant="outline" onClick={() => setDeciding({ request: r, action: 'reject' })}>
                  Reject
                </Button>
              </div>
            ) : (
              <Badge variant={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'error' : 'secondary'}>
                {r.status}{r.decidedBy ? ` · ${r.decidedBy.name}` : ''}
              </Badge>
            )}
          </div>
        </SurfaceCard>
      ))}
      </AdminPageBody>

      <Dialog open={deciding !== null} onOpenChange={v => !v && setDeciding(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {deciding?.action === 'approve'
                ? `Approve cap of ${deciding.request.requestedMaxSize}?`
                : 'Reject this extension request?'}
            </DialogTitle>
            <DialogDescription>
              {deciding?.action === 'approve'
                ? 'The group\'s member cap is raised immediately and all join/merge rules follow the new limit. This is audited.'
                : 'The faculty will be notified with your note.'}
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="ext-note">Note (optional)</Label>
            <Textarea id="ext-note" value={note} onChange={e => setNote(e.target.value)} maxLength={1000} rows={2} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeciding(null)}>Cancel</Button>
            <Button
              variant={deciding?.action === 'approve' ? 'primary' : 'destructive'}
              loading={decide.isPending}
              onClick={() => deciding && decide.mutate(deciding)}
            >
              {deciding?.action === 'approve' ? 'Approve' : 'Reject'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageRoot>
  );
}
