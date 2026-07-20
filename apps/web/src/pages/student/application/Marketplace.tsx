import { useMemo, useState } from 'react';
import { Search, MapPin, CalendarPlus, CheckSquare, Square } from 'lucide-react';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { Input } from '../../../components/ui/Input';
import { useMarketplace, useCreateJoinRequest } from './hooks';
import { ApplicationFormDialog } from './ApplicationForm';
import { MeetingRequestDialog } from './MeetingRequests';
import { SkeletonListCard } from '../../../components/ui/skeletons';
import type { MarketplaceFacultyEntry, MarketplaceProject, PhaseState } from './types';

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

  const toggle = (projectId: string) => {
    setSelected(prev => prev.includes(projectId)
      ? prev.filter(id => id !== projectId)
      : prev.length < remaining ? [...prev, projectId] : prev);
  };

  return (
    <div className="space-y-4">
      <GlassCard className="p-4">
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
          <select
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={department}
            onChange={e => setDepartment(e.target.value)}
          >
            <option value="">All departments</option>
            {departments.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
          <select
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={availability}
            onChange={e => setAvailability(e.target.value)}
          >
            <option value="">All projects</option>
            <option value="open">Open for applications</option>
            <option value="vacancy">Assigned with vacancies</option>
          </select>
          <select
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={sort}
            onChange={e => setSort(e.target.value)}
          >
            <option value="faculty">Sort: Faculty A–Z</option>
            <option value="recent">Sort: Newest projects</option>
            <option value="vacancies">Sort: Most faculty slots</option>
          </select>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            {market ? `${market.projectCount} projects across ${market.facultyCount} faculty` : ' '}
          </p>
          <div className="flex items-center gap-3">
            <span className="text-sm">
              Quota: <b>{state.quota.pending}</b>/{state.quota.max} pending · {remaining} left
            </span>
            <Button
              variant="primary"
              size="sm"
              disabled={!canSelect || selected.length === 0}
              onClick={() => setApplyOpen(true)}
            >
              Apply to {selected.length || ''} selected
            </Button>
          </div>
        </div>
      </GlassCard>

      {isLoading && (
        <div className="space-y-3">
          <SkeletonListCard />
          <SkeletonListCard />
        </div>
      )}

      {market?.faculty.map(entry => (
        <GlassCard key={entry.faculty._id} className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">{entry.faculty.name}</h3>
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
        </GlassCard>
      ))}

      {market && market.faculty.length === 0 && (
        <GlassCard className="p-8 text-center">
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

function ProjectCard({ project, selected, selectable, onToggle, onRequestJoin, windowOpen }: {
  project: MarketplaceProject;
  selected: boolean;
  selectable: boolean;
  onToggle: () => void;
  onRequestJoin?: () => void;
  trackId: string;
  hasGroup: boolean;
  windowOpen: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-4 transition ${selected ? 'border-primary bg-primary/5' : 'border-border'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">{project.title}</h4>
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{project.brief}</p>
          {project.researchAreas && project.researchAreas.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {project.researchAreas.map(a => <Badge key={a} variant="outline" size="sm">{a}</Badge>)}
            </div>
          )}
        </div>
        {selectable && (
          <button type="button" onClick={onToggle} aria-label="Select project">
            {selected
              ? <CheckSquare className="h-5 w-5 text-primary" />
              : <Square className="h-5 w-5 text-muted-foreground" />}
          </button>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between">
        {project.vacancy.kind === 'open'
          ? <Badge variant="success" size="sm">Open</Badge>
          : (
            <Badge variant={(project.vacancy.memberVacancies ?? 0) > 0 ? 'info' : 'secondary'} size="sm">
              {`Assigned · ${project.vacancy.memberCount ?? '?'}/${project.vacancy.memberCap ?? '?'} members`}
              {(project.vacancy.memberVacancies ?? 0) > 0 ? ` · ${project.vacancy.memberVacancies} vacancy` : ''}
            </Badge>
          )}
        {onRequestJoin && (
          <Button size="sm" variant="outline" disabled={!windowOpen} onClick={onRequestJoin}>
            Request to join
          </Button>
        )}
      </div>
    </div>
  );
}
