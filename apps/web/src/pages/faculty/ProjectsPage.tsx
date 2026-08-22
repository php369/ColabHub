import { useState, useMemo } from 'react';
import { cn } from '../../utils/cn';
import { Plus, CalendarClock, Brain, FolderOpen, RotateCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/Button';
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

  const availableTracks = useMemo(
    () => tracks.filter(t => openTrackIds.has(t.trackId)),
    [tracks, openTrackIds]
  );
  /** Proposal window currently open — controls create/edit affordances. */
  const hasActiveWindow = availableTracks.length > 0;
  /** Proposal phase has begun this term — unlocks the page for the rest of term. */
  const pageActive = proposalPhaseStarted;

  const projectsQuery = useApiQuery<Project[]>(
    queryKeys.projects.faculty(),
    () => api.get('/projects/faculty'),
    { staleTime: staleTimes.standard }
  );
  const projects = projectsQuery.data ?? [];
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

  const handleCreateProject = async (data: { title: string; brief: string; prerequisites: string; department: string; trackId: string }) => {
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
      department: data.department,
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
    <>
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

      <div className="lg:px-6 lg:pb-6">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className={cn('flex w-full flex-col', projects.length === 0 ? 'flex-1 items-center justify-center' : 'flex-1')}>
            {projects.length === 0 ? (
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
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {projects.map((project, i) => (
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
      </div>

      <ProjectForm
        open={showModal}
        onOpenChange={setShowModal}
        project={editingProject}
        onSubmit={handleCreateProject}
        loading={saveProject.isPending}
        userDepartment={user?.profile?.department}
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
    </>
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
