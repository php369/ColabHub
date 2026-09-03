import { useState } from 'react';
import { Copy, Crown, LogOut, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { Input } from '../../../components/ui/Input';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { useAuth } from '../../../contexts/AuthContext';
import { useGroupActions, useCreateJoinRequest, lookupStudents } from './hooks';
import { minMembersToApply, type PhaseState, type PersonRef, type StudentLookupResult } from './types';

/**
 * Item 3 — every member sees the full roster (names visible to all applicants'
 * members). Leaders can invite students (join engine) and share the code;
 * members can leave.
 */
export function GroupCard({ trackId, state, windowOpen }: {
  trackId: string;
  state: PhaseState;
  windowOpen: boolean;
}) {
  const { user } = useAuth();
  const group = state.group!;
  const isLeader = group.leaderId?._id === user?.id;
  const { leaveGroup, transferLeadership } = useGroupActions(trackId);
  const createRequest = useCreateJoinRequest();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [transferTo, setTransferTo] = useState<PersonRef | null>(null);
  const canTransfer = isLeader && group.status !== 'frozen' && group.members.length > 1;
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<StudentLookupResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const cap = group.maxSizeOverride ?? state.track.groupRules.maxSize;
  // Hold the spinner from the confirm click through the phase-state refetch
  // that unmounts this card.
  const leaving = leaveGroup.isPending || leaveGroup.isSuccess;

  const copyCode = () => {
    navigator.clipboard.writeText(group.groupCode)
      .then(() => toast.success('Group code copied'))
      .catch(() => toast.error('Could not copy the code'));
  };

  const runLookup = async () => {
    if (search.trim().length < 2) return;
    setSearching(true);
    try {
      setResults(await lookupStudents(trackId, search.trim()));
      setHasSearched(true);
    } finally {
      setSearching(false);
    }
  };

  return (
    <SurfaceCard static>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{group.groupName || 'Your group'}</h3>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono text-lg tracking-widest">{group.groupCode}</span>
            <Button size="sm" variant="outline" onClick={copyCode}>
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={group.members.length >= minMembersToApply(state.track.groupRules) ? 'success' : 'warning'}>
            {group.members.length}/{cap} members
            {group.maxSizeOverride ? ' (extended)' : ''}
          </Badge>
          {!isLeader && !group.assignedProjectId && (
            <Button size="sm" variant="outline" loading={leaving} onClick={() => setConfirmLeave(true)}>
              <LogOut className="mr-1 h-4 w-4" /> Leave
            </Button>
          )}
        </div>
      </div>

      <ul className="mt-4 divide-y divide-border">
        {group.members.map(m => (
          <li key={m._id} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {m.name}
                {group.leaderId?._id === m._id && <Badge variant="outline" size="sm" className="ml-2">Leader</Badge>}
                {m._id === user?.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
              </p>
              <p className="text-xs text-muted-foreground truncate">{m.email}{m.studentId ? ` · ${m.studentId}` : ''}</p>
            </div>
            {canTransfer && group.leaderId?._id !== m._id && (
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0 text-muted-foreground"
                disabled={transferLeadership.isPending}
                onClick={() => setTransferTo(m)}
              >
                <Crown className="mr-1 h-3.5 w-3.5" /> Make leader
              </Button>
            )}
          </li>
        ))}
      </ul>

      {isLeader && group.members.length < cap && windowOpen && (
        <div className="mt-4 border-t border-border pt-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium">
            <UserPlus className="h-4 w-4" /> Invite a student
          </div>
          <div className="flex gap-2">
            <Input
              placeholder="Search by name, email or reg no…"
              value={search}
              onChange={e => { setSearch(e.target.value); setHasSearched(false); }}
              onKeyDown={e => e.key === 'Enter' && runLookup()}
            />
            <Button variant="outline" onClick={runLookup} disabled={searching || search.trim().length < 2}>
              {searching ? 'Searching…' : 'Search'}
            </Button>
          </div>
          {results.length > 0 ? (
            <ul className="mt-3 divide-y divide-border">
              {results.map(r => (
                <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="text-sm truncate">{r.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{r.email}</p>
                  </div>
                  {r.inGroup
                    ? <span className="text-xs text-muted-foreground shrink-0">Already in a group</span>
                    : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0"
                        disabled={createRequest.isPending}
                        onClick={() => createRequest.mutate({ kind: 'invite-student', trackId, targetUserId: r._id })}
                      >
                        Invite
                      </Button>
                    )}
                </li>
              ))}
            </ul>
          ) : hasSearched && !searching ? (
            <EmptyState
              variant="filtered-out"
              size="sm"
              title="No students found"
              description={`Nothing matched "${search.trim()}". Try a different search.`}
            />
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={confirmLeave}
        onOpenChange={setConfirmLeave}
        onConfirm={() => leaveGroup.mutate(group._id, { onSettled: () => setConfirmLeave(false) })}
        title="Leave this group?"
        description="You'll be removed from the group and its applications. You can join another group or restart on your own path."
        confirmText="Leave group"
      />

      <ConfirmDialog
        open={transferTo !== null}
        onOpenChange={(open) => !open && setTransferTo(null)}
        onConfirm={() => {
          if (transferTo) {
            transferLeadership.mutate(
              { groupId: group._id, newLeaderId: transferTo._id },
              { onSettled: () => setTransferTo(null) },
            );
          }
        }}
        title={`Make ${transferTo?.name ?? 'this member'} the leader?`}
        description={
          "They'll take over managing members, submitting the application and responding to requests. "
          + "You'll stay in the group as a regular member and can't undo this yourself — the new leader would have to hand it back."
        }
        confirmText="Transfer leadership"
      />
    </SurfaceCard>
  );
}
