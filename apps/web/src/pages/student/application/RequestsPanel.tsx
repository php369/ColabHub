import { Inbox, Send, Users2 } from 'lucide-react';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Reveal } from '../../../components/ui/Reveal';
import { useAuth } from '../../../contexts/AuthContext';
import { formatMeetingTime } from '../../../utils/meetingFormat';
import { useIncomingJoinRequests, useOutgoingJoinRequests, useDecideJoinRequest } from './hooks';
import { KIND_LABELS, type JoinRequestInfo, type PersonRef } from './types';

function personName(p: PersonRef | string | undefined, meId?: string): string {
  if (typeof p === 'object' && p) return p._id === meId ? 'you' : p.name;
  return 'someone';
}

function requestSummary(r: JoinRequestInfo, meId?: string): string {
  const from = personName(r.initiatorId, meId);
  const groupLabel = (g?: { groupName?: string; groupCode: string }) =>
    g ? (g.groupName || g.groupCode) : 'their group';
  switch (r.kind) {
    case 'team-up': return `${from} wants to team up with you`;
    case 'join-group': return `${from} wants to join group ${groupLabel(r.targetGroupId)}`;
    case 'invite-student': return `${from} invited ${personName(r.targetUserId, meId)} to group ${groupLabel(r.sourceGroupId)}`;
    case 'merge-group': return `Group ${groupLabel(r.sourceGroupId)} wants to merge into ${groupLabel(r.targetGroupId)}`;
    case 'faculty-pick': return `${from} invited ${personName(r.targetUserId, meId)} to project “${r.targetProjectId?.title ?? ''}”`;
  }
}

const STATUS_VARIANT: Record<string, 'default' | 'success' | 'error' | 'warning' | 'secondary'> = {
  pending: 'warning',
  accepted: 'success',
  declined: 'error',
  cancelled: 'secondary',
  expired: 'secondary',
};

/**
 * Incoming (needs my decision) + outgoing join/merge/team-up requests.
 *
 * - default: two-column panel — used in the workspace's "Requests" sub-tab and
 *   the group-formation stage.
 * - `incomingOnly`: a single primary-tinted callout with just the invitations
 *   waiting on me — used on the path-choice screen, where the student can't
 *   have sent anything yet and the decision belongs *above* the solo/group
 *   choice, not in a card below it.
 * - `alwaysRender`: keep the panel mounted even with nothing in it (the
 *   sub-tab shows its empty states); otherwise the component renders null.
 */
export function JoinRequestsPanel({
  trackId,
  windowOpen,
  incomingOnly = false,
  alwaysRender = false,
}: {
  trackId: string;
  windowOpen: boolean;
  incomingOnly?: boolean;
  alwaysRender?: boolean;
}) {
  const { user } = useAuth();
  const meId = user?.id;
  const { data: incomingAll } = useIncomingJoinRequests();
  const { data: outgoing } = useOutgoingJoinRequests(trackId);
  const decide = useDecideJoinRequest();

  // The incoming inbox spans every track the student is enrolled in; a request
  // for another track would advance the wrong enrollment on accept, so scope it.
  const incoming = incomingAll?.filter(r => r.trackId === trackId);

  const acting = decide.isPending ? decide.variables : undefined;
  const isActing = (id: string, action: 'accept' | 'decline' | 'cancel') =>
    acting?.id === id && acting.action === action;

  const decideButtons = (r: JoinRequestInfo) => (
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
  );

  // ---- Compact callout (path-choice screen) --------------------------------
  if (incomingOnly) {
    if (!incoming?.length) return null;
    return (
      <Reveal>
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
          <div className="mb-3 flex items-center gap-2">
            <Users2 className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold text-text">
              {incoming.length === 1 ? 'An invitation is waiting on you' : `${incoming.length} invitations are waiting on you`}
            </h3>
          </div>
          <p className="mb-3 text-xs text-textSecondary">
            Accepting forms the group and takes you straight to the group workspace — you won&apos;t need to choose a path.
          </p>
          <ul className="space-y-2">
            {incoming.map(r => (
              <li
                key={r._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text">{requestSummary(r, meId)}</p>
                  <p className="text-xs text-textSecondary">{KIND_LABELS[r.kind]}</p>
                  {r.message && <p className="mt-1 text-xs italic text-textSecondary">“{r.message}”</p>}
                </div>
                {decideButtons(r)}
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    );
  }

  // ---- Full panel (sub-tab / group formation) ----------------------------
  const hasAny = (incoming?.length ?? 0) + (outgoing?.length ?? 0) > 0;
  if (!alwaysRender && !hasAny) return null;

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
                <div className="min-w-0">
                  <p className="text-sm font-medium">{requestSummary(r, meId)}</p>
                  <p className="text-xs text-muted-foreground">{KIND_LABELS[r.kind]}</p>
                  {r.message && <p className="mt-1 text-xs italic text-muted-foreground">“{r.message}”</p>}
                </div>
                {decideButtons(r)}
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
              <div className="min-w-0">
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
