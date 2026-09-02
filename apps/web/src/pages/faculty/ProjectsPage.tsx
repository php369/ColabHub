import { useState, useMemo } from 'react';
import { Plus, CalendarClock, Brain, FolderOpen, RotateCw, Search, Filter } from 'lucide-react';
import { FrozenRegion } from '../../components/ui/FrozenRegion';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import { MobileFilterSheet } from '../../components/ui/MobileFilterSheet';
import { toast } from 'sonner';
import { toastAfterClose } from '../../hooks/ui/toastAfterClose';
import { useActiveTracks, useTrackProposalStatus } from '../../hooks/useActiveTracks';
import { useTracksWindowPhase } from '../../hooks/useTracksWindowPhase';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { Project } from './types';
import { ProjectCard } from './components/ProjectCard';
import { ProjectForm } from './components/ProjectForm';
import { ProjectDetailsModal } from './components/ProjectDetailsModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { PageHeader } from '../../components/layout/PageHeader';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { FacultyProjectsPageSkeleton } from './FacultyPageSkeletons';

export function FacultyProjectsPage() {
  const { user } = useAuth();
  const { tracks, loading: tracksLoading } = useActiveTracks();
  const trackIds = useMemo(() => tracks.map(t => t.trackId), [tracks]);
  const { openTrackIds, loading: proposalStatusLoading } = useTrackProposalStatus(trackIds);
  const { hasOpened: proposalPhaseStarted, loading: proposalPhaseLoading } = useTracksWindowPhase('proposal');
  const [showModal, setShowModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [viewingProject, setViewingProject] = useState<Project | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  const [q, setQ] = useState('');
  const [trackType, setTrackType] = useState('all');
  const [sort, setSort] = useState('recent');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const availableTracks = useMemo(
    () => tracks.filter(t => openTrackIds.has(t.trackId)),
    [tracks, openTrackIds]
  );
  /** Proposal window currently open — controls create/edit affordances. */
  const hasActiveWindow = availableTracks.length > 0;
  /** Proposal phase has begun this term — unlocks the page for the rest of term. */
  const pageActive = proposalPhaseStarted;
  /** Phase ran and every track's proposal window has since closed. */
  const proposalWindowEnded = proposalPhaseStarted && !hasActiveWindow;

  const projectsQuery = useApiQuery<Project[]>(
    queryKeys.projects.faculty(),
    () => api.get('/projects/faculty'),
    { staleTime: staleTimes.standard }
  );
  const projects = projectsQuery.data ?? [];

  /** Distinct track types present across this faculty's own proposals. */
  const trackTypeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      const pt = p.projectTypeId;
      if (pt && typeof pt === 'object') map.set(pt._id, pt.label || pt.code);
    }
    return [...map.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [projects]);

  const visibleProjects = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = projects.filter((p) => {
      if (trackType !== 'all') {
        const ptId = p.projectTypeId && typeof p.projectTypeId === 'object' ? p.projectTypeId._id : p.projectTypeId;
        if (ptId !== trackType) return false;
      }
      if (needle) {
        const hay = `${p.title} ${p.brief} ${p.prerequisites ?? ''} ${p.department}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title);
      const da = new Date(a.createdAt).getTime();
      const db = new Date(b.createdAt).getTime();
      return sort === 'oldest' ? da - db : db - da;
    });
  }, [projects, q, trackType, sort]);

  const activeFilterCount =
    (trackType !== 'all' ? 1 : 0) + (sort !== 'recent' ? 1 : 0);
  const hasFilters = activeFilterCount > 0 || q.trim().length > 0;
  const clearFilters = () => { setQ(''); setTrackType('all'); setSort('recent'); };

  const initializing =
    (projectsQuery.isLoading && !projectsQuery.data)
    || tracksLoading
    || proposalStatusLoading
    || proposalPhaseLoading;

  const saveProject = useApiMutation<unknown, { id?: string; payload: Record<string, unknown> }>(
    ({ id, payload }) => (id ? api.put(`/projects/${id}`, payload) : api.post('/projects', payload)),
    { invalidates: [queryKeys.projects.all] }
  );

  const deleteProject = useApiMutation<unknown, string>(
    (projectId) => api.delete(`/projects/${projectId}`),
    { invalidates: [queryKeys.projects.all] }
  );

  const handleCreateProject = async (data: { title: string; brief: string; prerequisites: string; trackId: string }) => {
    if (projects.length >= 5 && !editingProject) {
      toast.error('You can only create up to 5 projects');
      return;
    }
    if (!data.trackId) {
      toast.error('Select a track before creating a project');
      return;
    }

    const payload = {
      title: data.title,
      brief: data.brief,
      prerequisites: data.prerequisites,
      trackId: data.trackId,
    };

    saveProject.mutate({ id: editingProject?._id, payload }, {
      onSuccess: () => {
        toastAfterClose(editingProject ? 'Project updated' : 'Project created');
        setShowModal(false);
        setEditingProject(null);
      },
    });
  };

  const handleDelete = (project: Project) => setDeleteTarget(project);

  const confirmDelete = () => {
    if (!deleteTarget) return;
    deleteProject.mutate(deleteTarget._id, {
      onSuccess: () => toastAfterClose('Project deleted'),
      onSettled: () => setDeleteTarget(null),
    });
  };

  const handleOpenCreateModal = () => {
    if (!hasActiveWindow) {
      toast.error('The proposal window is closed');
      return;
    }
    setEditingProject(null);
    setShowModal(true);
  };

  const handleEdit = (project: Project) => {
    setEditingProject(project);
    setShowModal(true);
  };

  if (initializing) {
    return <FacultyProjectsPageSkeleton />;
  }

  if (projectsQuery.isError) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="error"
            title="Couldn't load your projects"
            description="Something went wrong while fetching your project proposals."
            action={
              <Button onClick={() => projectsQuery.refetch()} className="gap-2">
                <RotateCw className="h-4 w-4" /> Retry
              </Button>
            }
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (!pageActive) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <ProposalWindowNotOpenState />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  return (
    <StudentPageRoot>
      <PageHeader
        title="Project proposals"
        actions={
          <Button
            variant="primary"
            onClick={handleOpenCreateModal}
            disabled={projects.length >= 5 || !hasActiveWindow}
          >
            {hasActiveWindow ? (
              <>
                <Plus className="mr-2 h-4 w-4" />
                New project
              </>
            ) : (
              <>
                <CalendarClock className="mr-2 h-4 w-4" />
                Window closed
              </>
            )}
          </Button>
        }
      />

      <FrozenRegion
        active={proposalWindowEnded && projects.length === 0}
        overlay={
          <EmptyState
            variant="empty"
            theme="amber"
            size="lg"
            icon={CalendarClock}
            subtitle="Projects"
            title="Proposal window ended"
            description="The proposal window has closed and you didn't submit any project proposals this term."
            subDescription="Please contact your coordinator or the administrator for assistance."
            className="bg-surface shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)]"
          />
        }
      >
      {projects.length === 0 ? (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <EmptyState
            variant="empty"
            theme="indigo"
            size="lg"
            icon={FolderOpen}
            subtitle="Projects"
            title="No project proposals yet"
            description={
              hasActiveWindow
                ? 'The proposal window is open. Create your first project so students can discover and apply.'
                : 'The proposal window has closed for now. Your proposals will appear here once you create them in a future open window.'
            }
            action={hasActiveWindow ? (
              <Button onClick={handleOpenCreateModal}>
                <Plus className="mr-2 h-4 w-4" />
                Create proposal
              </Button>
            ) : undefined}
          />
        </PageEmptyRegion>
      ) : (
        <div className="lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-6xl space-y-6">
            {/* Search inline at every width; track-type + sort inline at xl:+,
                collapsing below that into one Filter button (badge = active
                count) that opens MobileFilterSheet — same pattern as the
                faculty Applications and student Marketplace pages. */}
            <div className="flex items-center gap-3">
              <div className="relative min-w-0 flex-1 xl:flex-initial">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="w-full pl-9 xl:w-64"
                  placeholder="Search proposals…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>

              <Select value={trackType} onValueChange={setTrackType}>
                <SelectTrigger className="hidden w-[200px] shrink-0 xl:flex"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All track types</SelectItem>
                  {trackTypeOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger className="hidden w-[180px] shrink-0 xl:flex"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">Sort: Newest first</SelectItem>
                  <SelectItem value="oldest">Sort: Oldest first</SelectItem>
                  <SelectItem value="title">Sort: Title A–Z</SelectItem>
                </SelectContent>
              </Select>

              <Button
                variant="outline"
                className="relative h-10 shrink-0 px-3 xl:hidden"
                onClick={() => setMobileFiltersOpen(true)}
                aria-label="Open filters"
              >
                <Filter className="h-4 w-4" />
                {activeFilterCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {activeFilterCount}
                  </span>
                )}
              </Button>
            </div>

            <MobileFilterSheet
              open={mobileFiltersOpen}
              onOpenChange={setMobileFiltersOpen}
              title="Filter proposals"
              onApply={() => setMobileFiltersOpen(false)}
              onClear={clearFilters}
              categories={[
                {
                  id: 'trackType',
                  label: 'Track type',
                  type: 'radio' as const,
                  value: trackType,
                  onChange: setTrackType,
                  options: [
                    { value: 'all', label: 'All track types' },
                    ...trackTypeOptions,
                  ],
                },
                {
                  id: 'sort',
                  label: 'Sort',
                  type: 'radio' as const,
                  value: sort,
                  onChange: setSort,
                  options: [
                    { value: 'recent', label: 'Newest first' },
                    { value: 'oldest', label: 'Oldest first' },
                    { value: 'title', label: 'Title A–Z' },
                  ],
                },
              ]}
            />

            {visibleProjects.length === 0 ? (
              <PageEmptyRegion variant="belowHeader" className="flex-1">
                <EmptyState
                  variant="filtered-out"
                  size="sm"
                  title="No proposals match your filters"
                  description="Try a different search term, or clear the filters to see all your proposals."
                  action={
                    <Button variant="outline" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  }
                />
              </PageEmptyRegion>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {visibleProjects.map((project, i) => (
                  <div
                    key={project._id}
                    className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none"
                    style={{ animationDelay: `${Math.min(i, 8) * 60}ms`, animationDuration: '350ms' }}
                  >
                    <ProjectCard
                      project={project}
                      onEdit={handleEdit}
                      onDelete={() => handleDelete(project)}
                      onView={(p) => {
                        setViewingProject(p);
                        setShowDetailsModal(true);
                      }}
                      isProposalOpen={openTrackIds.has(project.trackId)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      </FrozenRegion>

      <ProjectForm
        open={showModal}
        onOpenChange={setShowModal}
        project={editingProject}
        onSubmit={handleCreateProject}
        loading={saveProject.isPending}
        userDepartment={
          user?.department === 'Other' && user?.departmentOther
            ? user.departmentOther
            : (user?.department || user?.profile?.department)
        }
        availableTracks={availableTracks}
      />

      <ProjectDetailsModal
        open={showDetailsModal}
        onOpenChange={setShowDetailsModal}
        project={viewingProject}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete project?"
        description={`This permanently deletes "${deleteTarget?.title ?? 'this project'}". This cannot be undone.`}
        confirmText="Delete"
        destructive
        onConfirm={confirmDelete}
      />
    </StudentPageRoot>
  );
}

function ProposalWindowNotOpenState() {
  return (
    <EmptyState
      variant="not-yet-open"
      theme="indigo"
      size="lg"
      icon={Brain}
      subtitle="Projects"
      title="Proposals aren't open yet"
      description="You'll be able to submit project proposals once the coordinator opens the proposal window for this term."
    />
  );
}
