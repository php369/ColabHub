import { useState } from 'react';
import { Users, UserPlus, Search, Loader2 } from 'lucide-react';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useGroupActions, useCreateJoinRequest, lookupStudents } from './hooks';
import { JoinRequestsPanel } from './RequestsPanel';
import { minMembersToApply, type PhaseState, type StudentLookupResult } from './types';

/**
 * Group-formation stage (group path, no group yet): create a group, join by
 * code, or send a join/team-up request found via the student lookup.
 */
export function GroupFormation({ trackId, state, windowOpen }: {
  trackId: string;
  state: PhaseState;
  windowOpen: boolean;
}) {
  const { createGroup, joinByCode } = useGroupActions(trackId);
  const createRequest = useCreateJoinRequest();
  const [groupName, setGroupName] = useState('');
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<StudentLookupResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Stay inert from the click until the phase-state refetch swaps this stage
  // out for the group workspace — isSuccess bridges that gap.
  const busyCreate = createGroup.isPending || createGroup.isSuccess;
  const busyJoin = joinByCode.isPending || joinByCode.isSuccess;
  const busy = busyCreate || busyJoin;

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
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <SurfaceCard static className="flex h-full flex-col">
          <div className="mb-4 flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            <h3 className="text-sm font-semibold">Create a group</h3>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">
            You become the leader and get a 6-character join code. Build your team up to{' '}
            {state.track.groupRules.maxSize} members — at least {minMembersToApply(state.track.groupRules)} to apply.
          </p>
          <div className="mt-auto flex gap-2">
            <Input
              placeholder="Group name (optional)"
              value={groupName}
              onChange={e => setGroupName(e.target.value)}
              maxLength={100}
              disabled={busy}
            />
            <Button
              variant="primary"
              loading={busyCreate}
              disabled={!windowOpen || busy}
              onClick={() => createGroup.mutate(groupName || undefined)}
            >
              Create
            </Button>
          </div>
        </SurfaceCard>

        <SurfaceCard static className="flex h-full flex-col">
          <div className="mb-4 flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" />
            <h3 className="text-sm font-semibold">Join with a code</h3>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">
            Got a code from a group leader? Enter it here to join their group directly.
          </p>
          <div className="mt-auto flex gap-2">
            <Input
              placeholder="ABC123"
              value={code}
              onChange={e => setCode(e.target.value.toUpperCase())}
              maxLength={6}
              className="font-mono tracking-widest uppercase"
              disabled={busy}
            />
            <Button
              variant="primary"
              loading={busyJoin}
              disabled={!windowOpen || code.length !== 6 || busy}
              onClick={() => joinByCode.mutate(code)}
            >
              Join
            </Button>
          </div>
        </SurfaceCard>
      </div>

      {busy && (
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          {busyCreate ? 'Setting up your group…' : 'Joining the group…'}
        </p>
      )}

      <SurfaceCard static>
        <div className="mb-4 flex items-center gap-2">
          <Search className="h-5 w-5 text-primary" />
          <h3 className="text-sm font-semibold">Find teammates</h3>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">
          Search students with an active enrolment by name, email or registration number and send them a team-up request.
        </p>
        <div className="flex gap-2">
          <Input
            placeholder="Search students…"
            value={search}
            onChange={e => { setSearch(e.target.value); setHasSearched(false); }}
            onKeyDown={e => e.key === 'Enter' && runLookup()}
            disabled={busy}
          />
          <Button variant="outline" onClick={runLookup} disabled={searching || search.trim().length < 2 || busy}>
            {searching ? 'Searching…' : 'Search'}
          </Button>
        </div>

        {results.length > 0 ? (
          <ul className="mt-4 divide-y divide-border">
            {results.map(r => (
              <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{r.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{r.email}{r.studentId ? ` · ${r.studentId}` : ''}</p>
                </div>
                {r.inGroup ? (
                  <span className="text-xs text-muted-foreground shrink-0">Already in a group</span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    disabled={!windowOpen || createRequest.isPending || busy}
                    onClick={() => createRequest.mutate({ kind: 'team-up', trackId, targetUserId: r._id })}
                  >
                    Send team-up request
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
            description={`Nothing matched "${search.trim()}". Try a different name, email or registration number.`}
          />
        ) : null}
      </SurfaceCard>

      <JoinRequestsPanel trackId={trackId} windowOpen={windowOpen} />
    </div>
  );
}
