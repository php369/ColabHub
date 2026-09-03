import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, MapPin, CalendarPlus, Eye, Check, Filter, Loader2, RotateCw } from 'lucide-react';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageEmptyRegion } from '../../../components/layout/PageEmptyRegion';
import { Input } from '../../../components/ui/Input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { MobileFilterSheet } from '../../../components/ui/MobileFilterSheet';
import { useAuth } from '../../../contexts/AuthContext';
import { useMarketplace, useCreateJoinRequest, useOutgoingJoinRequests } from './hooks';
import { ApplicationFormDialog } from './ApplicationForm';
import { MeetingRequestDialog } from './MeetingRequests';
import { SkeletonListCard } from '../../../components/ui/skeletons';
import { cn } from '../../../utils/cn';
import type { MarketplaceFacultyEntry, MarketplaceProject, PhaseState } from './types';

const ALL_VALUE = '__all__';

/**
 * Item 5 — the marketplace: faculty-wise browsing with live vacancy counts and
 * search/sort/filter. Students pick projects (up to the remaining quota) and
 * submit one application per project, or request to join assigned projects
 * with member vacancies.
 */
export function Marketplace({ trackId, state, windowOpen }: {
  trackId: string;
  state: PhaseState;
  windowOpen: boolean;
}) {
  const { user } = useAuth();
  // Only the leader submits a group's application (server-enforced). A member
  // can browse, open details and request meetings, but not select + apply —
  // gating it here instead of letting the form 403 on submit.
  const isSubmitter = !state.group || state.group.leaderId?._id === user?.id;
  const leaderName = state.group?.leaderId?.name;

  const [q, setQ] = useState('');
  const [department, setDepartment] = useState('');
  const [availability, setAvailability] = useState('');
  const [sort, setSort] = useState('faculty');
  const { data: market, isLoading, isError, refetch } = useMarketplace(trackId, { q, department, availability, sort });
  const [selected, setSelected] = useState<string[]>([]);
  const [applyOpen, setApplyOpen] = useState(false);
  const [meetingFaculty, setMeetingFaculty] = useState<MarketplaceFacultyEntry['faculty'] | null>(null);
  const joinRequest = useCreateJoinRequest();
  const { data: outgoingRequests } = useOutgoingJoinRequests(trackId);
  // Tracks which single project's join request is in flight, so only that
  // card's button shows the loading state (joinRequest.isPending alone would
  // be true across every card at once).
  const [requestingProjectId, setRequestingProjectId] = useState<string | null>(null);

  // Projects with an already-pending outgoing join request — the button must
  // grey out (and the request also occupies a quota slot), not stay clickable
  // and let the student fire off a duplicate.
  const pendingJoinProjectIds = useMemo(() => {
    const set = new Set<string>();
    outgoingRequests?.forEach(r => {
      if (r.kind === 'join-group' && r.status === 'pending' && r.targetProjectId) {
        set.add(r.targetProjectId._id);
      }
    });
    return set;
  }, [outgoingRequests]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    market?.faculty.forEach(f => f.projects.forEach(p => set.add(p.department)));
    return [...set].sort();
  }, [market]);

  const remaining = state.quota.remaining;
  const canSelect = windowOpen && remaining > 0 && isSubmitter;
  const hasSelection = selected.length > 0;

  const toggle = (projectId: string) => {
    setSelected(prev => prev.includes(projectId)
      ? prev.filter(id => id !== projectId)
      : prev.length < remaining ? [...prev, projectId] : prev);
  };

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const activeFilterCount = (department ? 1 : 0) + (availability ? 1 : 0) + (sort !== 'faculty' ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0 || q.trim().length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col space-y-6">
      <div className="space-y-3">
        {/* R47: search stays inline at every width; the department/availability/sort
            dropdowns are visible inline only at xl:+ — below that they collapse into
            one Filter icon button (badge = active-filter count) opening MobileFilterSheet. */}
        <div className="flex items-center gap-3">
          <div className="relative min-w-0 flex-1 xl:flex-initial">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9 w-full xl:w-64"
              placeholder="Search projects or faculty…"
              value={q}
              onChange={e => setQ(e.target.value)}
            />
          </div>

          <Select
            value={department || ALL_VALUE}
            onValueChange={v => setDepartment(v === ALL_VALUE ? '' : v)}
          >
            <SelectTrigger className="hidden xl:flex w-[170px] shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All departments</SelectItem>
              {departments.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select
            value={availability || ALL_VALUE}
            onValueChange={v => setAvailability(v === ALL_VALUE ? '' : v)}
          >
            <SelectTrigger className="hidden xl:flex w-[190px] shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All projects</SelectItem>
              <SelectItem value="open">Open for applications</SelectItem>
              <SelectItem value="vacancy">Assigned with vacancies</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger className="hidden xl:flex w-[190px] shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="faculty">Sort: Faculty A–Z</SelectItem>
              <SelectItem value="recent">Sort: Newest projects</SelectItem>
              <SelectItem value="vacancies">Sort: Most faculty slots</SelectItem>
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            className="xl:hidden h-10 px-3 shrink-0 relative"
            onClick={() => setMobileFiltersOpen(true)}
            aria-label="Open filters"
          >
            <Filter className="w-4 h-4" />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </Button>
        </div>

        <MobileFilterSheet
          open={mobileFiltersOpen}
          onOpenChange={setMobileFiltersOpen}
          title="Filter Projects"
          onApply={() => setMobileFiltersOpen(false)}
          onClear={() => { setDepartment(''); setAvailability(''); setSort('faculty'); }}
          categories={[
            {
              id: 'department',
              label: 'Department',
              type: 'radio',
              value: department || ALL_VALUE,
              onChange: v => setDepartment(v === ALL_VALUE ? '' : v),
              options: [
                { value: ALL_VALUE, label: 'All departments' },
                ...departments.map(d => ({ value: d, label: d })),
              ],
            },
            {
              id: 'availability',
              label: 'Availability',
              type: 'radio',
              value: availability || ALL_VALUE,
              onChange: v => setAvailability(v === ALL_VALUE ? '' : v),
              options: [
                { value: ALL_VALUE, label: 'All projects' },
                { value: 'open', label: 'Open for applications' },
                { value: 'vacancy', label: 'Assigned with vacancies' },
              ],
            },
            {
              id: 'sort',
              label: 'Sort',
              type: 'radio',
              value: sort,
              onChange: setSort,
              options: [
                { value: 'faculty', label: 'Faculty A–Z' },
                { value: 'recent', label: 'Newest projects' },
                { value: 'vacancies', label: 'Most faculty slots' },
              ],
            },
          ]}
        />

        {isSubmitter ? (
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">
              Quota: <b className="text-text">{remaining - selected.length}</b>/{state.quota.max} left
              {hasSelection && <span className="text-primary"> · {selected.length} selected</span>}
              {state.quota.pending > 0 && ` · ${state.quota.pending} awaiting review`}
            </span>
            <Button
              size="sm"
              disabled={!canSelect || !hasSelection}
              onClick={() => setApplyOpen(true)}
              className={cn(
                'shrink-0',
                hasSelection && canSelect && 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
              )}
            >
              Apply
            </Button>
          </div>
        ) : (
          <p className="rounded-lg border border-border bg-surfaceAlt px-3 py-2 text-sm text-muted-foreground">
            Only <b className="text-text">{leaderName || 'your group leader'}</b> can submit your group&apos;s
            application. Ask them to apply — or, if they&apos;re unavailable, request leadership from the{' '}
            <b className="text-text">My group</b> tab.
          </p>
        )}
      </div>

      {isLoading && (
        <div className="space-y-3">
          <SkeletonListCard />
          <SkeletonListCard />
        </div>
      )}

      {isError && (
        <EmptyState
          variant="error"
          title="Couldn't load projects"
          description="Something went wrong while fetching the marketplace."
          action={
            <Button onClick={() => refetch()} className="gap-2">
              <RotateCw className="w-4 h-4" /> Retry
            </Button>
          }
        />
      )}

      <div className="divide-y divide-border">
        {market?.faculty.map(entry => (
          <div key={entry.faculty._id} className="py-5 first:pt-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={entry.faculty.name} />
                <div className="min-w-0">
                  <h3 className="text-base font-semibold truncate">{entry.faculty.name}</h3>
                  <p className="text-xs text-muted-foreground truncate">
                    {entry.faculty.designation ? `${entry.faculty.designation} · ` : ''}
                    {entry.faculty.department ?? ''}
                  </p>
                  {entry.faculty.cabinLocation && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground min-w-0">
                      <MapPin className="h-3 w-3 shrink-0" /> <span className="truncate">{entry.faculty.cabinLocation}</span>
                    </p>
                  )}
                </div>
              </div>
              {/* Always right-aligned in the header row: icon-only (full-size touch
                  target, not the cramped inline version) below sm:, full label at
                  sm:+ where there's room for text. */}
              <Button
                size="icon"
                variant="outline"
                className="sm:hidden ml-auto shrink-0"
                disabled={!windowOpen}
                onClick={() => setMeetingFaculty(entry.faculty)}
                aria-label="Request meeting"
              >
                <CalendarPlus className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="hidden sm:flex ml-auto shrink-0"
                disabled={!windowOpen}
                onClick={() => setMeetingFaculty(entry.faculty)}
              >
                <CalendarPlus className="mr-1 h-4 w-4" /> Request Meeting
              </Button>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {entry.projects.map(project => (
                <ProjectCard
                  key={project._id}
                  project={project}
                  facultyName={entry.faculty.name}
                  selected={selected.includes(project._id)}
                  selectable={canSelect && project.vacancy.kind === 'open' && entry.groupSlots.remaining > 0}
                  onToggle={() => toggle(project._id)}
                  onRequestJoin={project.vacancy.kind === 'assigned' && (project.vacancy.memberVacancies ?? 0) > 0 && !state.group && project.assignedTo
                    ? () => {
                        setRequestingProjectId(project._id);
                        joinRequest.mutate(
                          { kind: 'join-group', trackId, targetGroupId: project.assignedTo, targetProjectId: project._id },
                          { onSettled: () => setRequestingProjectId(null) }
                        );
                      }
                    : undefined}
                  alreadyRequested={pendingJoinProjectIds.has(project._id)}
                  requesting={requestingProjectId === project._id}
                  quotaRemaining={remaining}
                  trackId={trackId}
                  hasGroup={!!state.group}
                  windowOpen={windowOpen}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {market && market.faculty.length === 0 && (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          {hasActiveFilters ? (
            <EmptyState
              variant="filtered-out"
              size="sm"
              title="No projects match your filters"
              description="Try a different search term or clear the department/availability filters."
              action={
                <Button
                  variant="outline"
                  onClick={() => { setQ(''); setDepartment(''); setAvailability(''); setSort('faculty'); }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              variant="empty"
              size="sm"
              title="No projects posted yet"
              description="Faculty haven't listed any projects for this track yet — check back soon."
            />
          )}
        </PageEmptyRegion>
      )}

      <ApplicationFormDialog
        open={applyOpen}
        onClose={() => { setApplyOpen(false); setSelected([]); }}
        trackId={trackId}
        state={state}
        selectedProjects={selected}
      />

      {meetingFaculty && (
        <MeetingRequestDialog
          open
          onClose={() => setMeetingFaculty(null)}
          trackId={trackId}
          faculty={meetingFaculty}
        />
      )}
    </div>
  );
}

function ProjectCard({ project, facultyName, selected, selectable, onToggle, onRequestJoin, alreadyRequested, requesting, quotaRemaining, windowOpen }: {
  project: MarketplaceProject;
  facultyName: string;
  selected: boolean;
  selectable: boolean;
  onToggle: () => void;
  onRequestJoin?: () => void;
  alreadyRequested: boolean;
  requesting: boolean;
  quotaRemaining: number;
  trackId: string;
  hasGroup: boolean;
  windowOpen: boolean;
}) {
  const [showDetail, setShowDetail] = useState(false);
  const clickable = selectable || !!onRequestJoin;
  const requestJoinDisabled = !windowOpen || alreadyRequested || quotaRemaining <= 0 || requesting;
  const requestJoinLabel = requesting ? 'Sending…' : alreadyRequested ? 'Request sent' : 'Request to join';

  // The detail dialog's "Request to join" no longer closes on click — that
  // would hide the loading spinner the instant it appeared. Instead it closes
  // itself once the request actually settles (the toast already reports the
  // outcome by then).
  const wasRequesting = useRef(false);
  useEffect(() => {
    if (wasRequesting.current && !requesting) setShowDetail(false);
    wasRequesting.current = requesting;
  }, [requesting]);

  const vacancyBadge = project.vacancy.kind === 'open'
    ? <Badge variant="success" size="sm">Open</Badge>
    : (
      <Badge variant={(project.vacancy.memberVacancies ?? 0) > 0 ? 'info' : 'secondary'} size="sm">
        {`Assigned · ${project.vacancy.memberCount ?? '?'}/${project.vacancy.memberCap ?? '?'} members`}
        {(project.vacancy.memberVacancies ?? 0) > 0 ? ` · ${project.vacancy.memberVacancies} vacancy` : ''}
      </Badge>
    );

  return (
    <>
      <div
        role={selectable ? 'checkbox' : undefined}
        aria-checked={selectable ? selected : undefined}
        tabIndex={clickable ? 0 : undefined}
        onClick={() => { if (selectable) onToggle(); }}
        onKeyDown={e => { if (selectable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onToggle(); } }}
        className={cn(
          'group relative rounded-lg border border-l-4 p-4 pr-10 transition-colors',
          selected
            ? 'border-border border-l-primary bg-primary/10'
            : 'border-border bg-surfaceAlt',
          selectable && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
          // Hover recolour is for unselected cards only — a selected card keeps
          // its blue fill on hover instead of muddying it with the grey wash.
          selectable && !selected && 'hover:border-text/20 hover:bg-black/5 dark:hover:bg-white/5'
        )}
      >
        <button
          type="button"
          aria-label="View project details"
          onClick={e => { e.stopPropagation(); setShowDetail(true); }}
          className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 dark:hover:bg-white/10 hover:text-foreground"
        >
          <Eye className="h-4 w-4" />
        </button>

        {selected && (
          <span className="absolute right-3 top-12 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
        )}

        <h4 className="pr-6 text-sm font-semibold">{project.title}</h4>
        <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{project.brief}</p>
        {project.researchAreas && project.researchAreas.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {project.researchAreas.slice(0, 3).map(a => <Badge key={a} variant="outline" size="sm">{a}</Badge>)}
            {project.researchAreas.length > 3 && (
              <Badge variant="outline" size="sm">+{project.researchAreas.length - 3} more</Badge>
            )}
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          {vacancyBadge}
          {onRequestJoin && (
            <Button size="sm" variant="outline" disabled={requestJoinDisabled} onClick={e => { e.stopPropagation(); onRequestJoin(); }}>
              {requesting && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              {requestJoinLabel}
            </Button>
          )}
        </div>
      </div>

      <Dialog open={showDetail} onOpenChange={setShowDetail}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{project.title}</DialogTitle>
            <DialogDescription>{facultyName} · {project.department}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{project.brief}</p>
            {project.researchAreas && project.researchAreas.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Research areas</p>
                <div className="flex flex-wrap gap-1.5">
                  {project.researchAreas.map(a => <Badge key={a} variant="outline" size="sm">{a}</Badge>)}
                </div>
              </div>
            )}
            <div className="flex items-center justify-between rounded-lg border border-border bg-surfaceAlt px-3 py-2">
              <span className="text-xs font-medium text-muted-foreground">Project code</span>
              <span className="text-xs font-semibold">{project.projectId}</span>
            </div>
            {vacancyBadge}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDetail(false)}>Close</Button>
            {selectable && (
              <Button
                className={cn(!selected && 'bg-primary text-primary-foreground hover:bg-primary/90')}
                variant={selected ? 'outline' : undefined}
                onClick={() => { onToggle(); setShowDetail(false); }}
              >
                {selected ? 'Remove from selection' : 'Select this project'}
              </Button>
            )}
            {onRequestJoin && (
              <Button disabled={requestJoinDisabled} onClick={() => onRequestJoin()}>
                {requesting && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                {requestJoinLabel}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
