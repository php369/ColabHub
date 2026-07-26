import { useMemo, useState } from 'react';
import { Search, MapPin, CalendarPlus, Eye, Check } from 'lucide-react';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { Input } from '../../../components/ui/Input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { useMarketplace, useCreateJoinRequest } from './hooks';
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
  const [q, setQ] = useState('');
  const [department, setDepartment] = useState('');
  const [availability, setAvailability] = useState('');
  const [sort, setSort] = useState('faculty');
  const { data: market, isLoading } = useMarketplace(trackId, { q, department, availability, sort });
  const [selected, setSelected] = useState<string[]>([]);
  const [applyOpen, setApplyOpen] = useState(false);
  const [meetingFaculty, setMeetingFaculty] = useState<MarketplaceFacultyEntry['faculty'] | null>(null);
  const joinRequest = useCreateJoinRequest();

  const departments = useMemo(() => {
    const set = new Set<string>();
    market?.faculty.forEach(f => f.projects.forEach(p => set.add(p.department)));
    return [...set].sort();
  }, [market]);

  const remaining = state.quota.remaining;
  const canSelect = windowOpen && remaining > 0;
  const hasSelection = selected.length > 0;

  const toggle = (projectId: string) => {
    setSelected(prev => prev.includes(projectId)
      ? prev.filter(id => id !== projectId)
      : prev.length < remaining ? [...prev, projectId] : prev);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search projects or faculty…"
              value={q}
              onChange={e => setQ(e.target.value)}
            />
          </div>

          <Select
            value={department || ALL_VALUE}
            onValueChange={v => setDepartment(v === ALL_VALUE ? '' : v)}
          >
            <SelectTrigger className="w-[170px] shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All departments</SelectItem>
              {departments.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select
            value={availability || ALL_VALUE}
            onValueChange={v => setAvailability(v === ALL_VALUE ? '' : v)}
          >
            <SelectTrigger className="w-[190px] shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All projects</SelectItem>
              <SelectItem value="open">Open for applications</SelectItem>
              <SelectItem value="vacancy">Assigned with vacancies</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger className="w-[190px] shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="faculty">Sort: Faculty A–Z</SelectItem>
              <SelectItem value="recent">Sort: Newest projects</SelectItem>
              <SelectItem value="vacancies">Sort: Most faculty slots</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {market ? `${market.projectCount} projects across ${market.facultyCount} faculty` : ' '}
          </p>
          <div className="flex items-center gap-3">
            <span className="text-sm">
              Quota: <b>{remaining - selected.length}</b>/{state.quota.max} left
              {hasSelection && <span className="text-terracotta"> · {selected.length} selected</span>}
              {state.quota.pending > 0 && ` · ${state.quota.pending} awaiting review`}
            </span>
            <Button
              size="sm"
              disabled={!canSelect || !hasSelection}
              onClick={() => setApplyOpen(true)}
              className={cn(
                hasSelection && canSelect && 'bg-terracotta text-white shadow-sm shadow-terracotta/30 hover:bg-terracotta-deep'
              )}
            >
              Apply to {selected.length || ''} selected
            </Button>
          </div>
        </div>
      </div>

      {isLoading && (
        <div className="space-y-3">
          <SkeletonListCard />
          <SkeletonListCard />
        </div>
      )}

      <div className="divide-y divide-slate-100">
        {market?.faculty.map(entry => (
          <div key={entry.faculty._id} className="py-5 first:pt-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <Avatar name={entry.faculty.name} />
                <div>
                  <h3 className="text-base font-semibold">{entry.faculty.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {entry.faculty.designation ? `${entry.faculty.designation} · ` : ''}
                    {entry.faculty.department ?? ''}
                    {entry.faculty.cabinLocation && (
                      <span className="ml-2 inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" /> {entry.faculty.cabinLocation}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={entry.groupSlots.remaining > 0 ? 'success' : 'error'}>
                  {entry.groupSlots.remaining > 0
                    ? `${entry.groupSlots.remaining} of ${entry.groupSlots.max} group slots free`
                    : 'No group slots left'}
                </Badge>
                <Button size="sm" variant="outline" disabled={!windowOpen} onClick={() => setMeetingFaculty(entry.faculty)}>
                  <CalendarPlus className="mr-1 h-4 w-4" /> Request meeting
                </Button>
              </div>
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
                    ? () => joinRequest.mutate({ kind: 'join-group', trackId, targetGroupId: project.assignedTo, targetProjectId: project._id })
                    : undefined}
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
        <GlassCard hoverEffect={false} className="p-8 text-center">
          <p className="text-sm text-muted-foreground">No projects match your filters.</p>
        </GlassCard>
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

function ProjectCard({ project, facultyName, selected, selectable, onToggle, onRequestJoin, windowOpen }: {
  project: MarketplaceProject;
  facultyName: string;
  selected: boolean;
  selectable: boolean;
  onToggle: () => void;
  onRequestJoin?: () => void;
  trackId: string;
  hasGroup: boolean;
  windowOpen: boolean;
}) {
  const [showDetail, setShowDetail] = useState(false);
  const clickable = selectable || !!onRequestJoin;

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
            ? 'border-border border-l-terracotta bg-terracotta-light/40'
            : 'border-border bg-surfaceAlt',
          selectable && 'cursor-pointer hover:border-text/20 hover:bg-black/5 dark:hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40'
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
          <span className="absolute right-3 top-12 flex h-5 w-5 items-center justify-center rounded-full bg-terracotta text-white">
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
        <div className="mt-3 flex items-center justify-between">
          {vacancyBadge}
          {onRequestJoin && (
            <Button size="sm" variant="outline" disabled={!windowOpen} onClick={e => { e.stopPropagation(); onRequestJoin(); }}>
              Request to join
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
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Research areas</p>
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
                className={cn(!selected && 'bg-terracotta text-white hover:bg-terracotta-deep')}
                variant={selected ? 'outline' : undefined}
                onClick={() => { onToggle(); setShowDetail(false); }}
              >
                {selected ? 'Remove from selection' : 'Select this project'}
              </Button>
            )}
            {onRequestJoin && (
              <Button disabled={!windowOpen} onClick={() => { onRequestJoin(); setShowDetail(false); }}>
                Request to join
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
