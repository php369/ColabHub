import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../../utils/api';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Button } from '../../../components/ui/Button';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { PageEmptyRegion } from '../../../components/layout/PageEmptyRegion';
import { toastAfterClose } from '../../../hooks/ui/toastAfterClose';

interface FacultyJoinRequest {
  _id: string;
  kind: 'team-up' | 'join-group' | 'invite-student' | 'merge-group' | 'faculty-pick';
  message?: string;
  createdAt: string;
  initiatorId?: { _id: string; name: string; email: string; studentId?: string; department?: string };
  sourceGroupId?: { _id: string; groupName?: string; groupCode: string };
  targetGroupId?: { _id: string; groupName?: string; groupCode: string };
  targetProjectId?: { _id: string; projectId: string; title: string };
}

function requestSummary(r: FacultyJoinRequest): string {
  const from = r.initiatorId?.name ?? 'A student';
  const groupLabel = (g?: { groupName?: string; groupCode: string }) => g ? (g.groupName || g.groupCode) : 'your group';
  const project = r.targetProjectId?.title ? ` (project: ${r.targetProjectId.title})` : '';
  switch (r.kind) {
    case 'join-group': return `${from} wants to join ${groupLabel(r.targetGroupId)}${project}`;
    case 'merge-group': return `Group ${groupLabel(r.sourceGroupId)} wants to merge into ${groupLabel(r.targetGroupId)}${project}`;
    case 'invite-student': return `${groupLabel(r.sourceGroupId)} invited ${from} to join${project}`;
    default: return `${from} sent a request${project}`;
  }
}

/**
 * Once a group's project is accepted, changes to its membership need faculty
 * sign-off (not just the leader's) — this is the faculty side of that consent,
 * reusing the same generic join-request endpoints the student inbox uses
 * (they're role-agnostic: whoever the request lists as a consenter can decide).
 */
export function FacultyJoinRequestsPanel() {
  const queryClient = useQueryClient();

  const { data: requests, isLoading } = useQuery({
    queryKey: ['faculty-join-requests'],
    queryFn: async () => {
      const res = await api.get<FacultyJoinRequest[]>('/application-phase/join-requests/incoming');
      return res.success ? (res.data ?? []) : [];
    },
  });

  const decide = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'accept' | 'decline' }) => {
      const res = await api.post(`/application-phase/join-requests/${id}/${action}`);
      if (!res.success) throw new Error(res.error?.message || 'Failed to update request');
      return res.data;
    },
    onSuccess: (_data, vars) => {
      toastAfterClose(vars.action === 'accept' ? 'Request accepted' : 'Request declined');
      queryClient.invalidateQueries({ queryKey: ['faculty-join-requests'] });
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update request'),
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!isLoading && !requests?.length ? (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <DashedEmptyRegion
            size="lg"
            icon={UserCheck}
            title="Nothing waiting on you"
            description="Once one of your assigned projects has a member vacancy, students requesting to join will need your approval here."
          />
        </PageEmptyRegion>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold text-text">Join requests</h2>
          </div>
          {requests?.map(r => (
            <SurfaceCard key={r._id} static className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text">{requestSummary(r)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {r.initiatorId?.studentId ? `${r.initiatorId.studentId} · ` : ''}
                    {r.initiatorId?.department ?? ''}
                  </p>
                  {r.message && <p className="mt-1 text-xs italic text-muted-foreground">"{r.message}"</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(r.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    loading={decide.isPending}
                    onClick={() => decide.mutate({ id: r._id, action: 'accept' })}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={decide.isPending}
                    onClick={() => decide.mutate({ id: r._id, action: 'decline' })}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}
    </div>
  );
}
