import { Inbox, Send } from 'lucide-react';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { formatMeetingTime } from '../../../utils/meetingFormat';
import { useIncomingJoinRequests, useOutgoingJoinRequests, useDecideJoinRequest } from './hooks';
import { KIND_LABELS, type JoinRequestInfo, type PersonRef } from './types';

function personName(p: PersonRef | string | undefined): string {
  return typeof p === 'object' && p ? p.name : 'Unknown';
}

function requestSummary(r: JoinRequestInfo): string {
  const from = personName(r.initiatorId);
  const groupLabel = (g?: { groupName?: string; groupCode: string }) =>
    g ? (g.groupName || g.groupCode) : '';
  switch (r.kind) {
    case 'team-up': return `${from} wants to team up with you`;
    case 'join-group': return `${from} wants to join group ${groupLabel(r.targetGroupId)}`;
    case 'invite-student': return `${from} invited ${personName(r.targetUserId)} to group ${groupLabel(r.sourceGroupId)}`;
    case 'merge-group': return `Group ${groupLabel(r.sourceGroupId)} wants to merge into ${groupLabel(r.targetGroupId)}`;
    case 'faculty-pick': return `${from} invited ${personName(r.targetUserId)} to project "${r.targetProjectId?.title ?? ''}"`;
  }
}

const STATUS_VARIANT: Record<string, 'default' | 'success' | 'error' | 'warning' | 'secondary'> = {
  pending: 'warning',
  accepted: 'success',
  declined: 'error',
  cancelled: 'secondary',
  expired: 'secondary',
};

/** Incoming (needs my decision) + outgoing join/merge/team-up requests. */
export function JoinRequestsPanel({ trackId, windowOpen }: { trackId: string; windowOpen: boolean }) {
  const { data: incomingAll } = useIncomingJoinRequests();
  const { data: outgoing } = useOutgoingJoinRequests(trackId);
  // The incoming inbox spans every track the student is enrolled in; a request
  // for another track would advance the wrong enrollment on accept, so scope it.
  const incoming = incomingAll?.filter(r => r.trackId === trackId);
  const decide = useDecideJoinRequest();
  const acting = decide.isPending ? decide.variables : undefined;
  const isActing = (id: string, action: 'accept' | 'decline' | 'cancel') =>
    acting?.id === id && acting.action === action;

  const hasAny = (incoming?.length ?? 0) + (outgoing?.length ?? 0) > 0;
  if (!hasAny) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SurfaceCard static>
        <div className="mb-3 flex items-center gap-2">
          <Inbox className="h-5 w-5 text-primary" />
          <h3 className="text-sm font-semibold">Requests for you</h3>
        </div>
        {!incoming?.length && (
          <EmptyState variant="empty" size="sm" title="Nothing waiting on you" description="Incoming team-up and join requests will show up here." />
        )}
        <ul className="space-y-3">
          {incoming?.map(r => (
            <li key={r._id} className="rounded-lg border border-border p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{requestSummary(r)}</p>
                  <p className="text-xs text-muted-foreground">{KIND_LABELS[r.kind]}</p>
                  {r.message && <p className="mt-1 text-xs italic text-muted-foreground">“{r.message}”</p>}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    loading={isActing(r._id, 'accept')}
                    disabled={!windowOpen || decide.isPending}
                    onClick={() => decide.mutate({ id: r._id, action: 'accept' })}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={isActing(r._id, 'decline')}
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: r._id, action: 'decline' })}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </SurfaceCard>

      <SurfaceCard static>
        <div className="mb-3 flex items-center gap-2">
          <Send className="h-5 w-5 text-primary" />
          <h3 className="text-sm font-semibold">Your requests</h3>
        </div>
        {!outgoing?.length && (
          <EmptyState variant="empty" size="sm" title="No requests sent" description="Requests you send to teammates or groups will show up here." />
        )}
        <ul className="space-y-3">
          {outgoing?.map(r => (
            <li key={r._id} className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-sm font-medium">
                  {KIND_LABELS[r.kind]}
                  {typeof r.targetUserId === 'object' && r.targetUserId ? ` → ${r.targetUserId.name}` : ''}
                  {r.targetGroupId ? ` → ${r.targetGroupId.groupName || r.targetGroupId.groupCode}` : ''}
                </p>
                <p className="text-xs text-muted-foreground">{formatMeetingTime(r.createdAt)}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={STATUS_VARIANT[r.status] ?? 'default'}>{r.status}</Badge>
                {r.status === 'pending' && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={isActing(r._id, 'cancel')}
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: r._id, action: 'cancel' })}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </SurfaceCard>
    </div>
  );
}
