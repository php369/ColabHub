import { useState, useMemo } from 'react';
import { cn } from '../../utils/cn';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, CalendarClock, Brain } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/Button';
import { toast } from 'sonner';
import { useWindowStatus } from '../../hooks/useWindowStatus';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { Project } from './types';
import { ProjectCard } from './components/ProjectCard';
import { ProjectForm } from './components/ProjectForm';
import { ActiveProposalEmptyState } from './components/ActiveProposalEmptyState';
import { ProjectDetailsModal } from './components/ProjectDetailsModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';

/**
 * P9A.6: data layer migrated to TanStack Query (was raw useEffect+api.*,
 * with the initial-load branch a bare `return null` under a false "parent
 * Suspense handles it" comment — this page is not lazy-Suspended at the point
 * that branch renders, so it was a genuine blank-frame flicker, same bug
 * class 9A.1 found and fixed on DashboardPage).
 *
 * `PhaseEmptyState` converted to the canonical `EmptyState` (P9A.3 mapping).
 * `ActiveProposalEmptyState` kept as-is per the mapping doc's own caution
 * ("has a custom CTA layout — audit on migration, don't transplant
 * blindly"): it's a bespoke, feature-checkpoint CTA for the highest-value
 * empty state on this page (a faculty member's very first proposal) — folding
 * it into the generic EmptyState shape would lose real content, not just
 * chrome, for zero functional gain.
 *
 * `useWindowStatus` (proposal-window status) is left on its existing
 * fetch — P5's evidence log already flagged it as shared, legacy, and
 * intentionally untouched (also consumed by the P6-quarantined
 * ExternalEvaluators tab); migrating it is a separate, riskier change
 * outside this sweep's scope.
 */
export function FacultyProjectsPage() {
  const { user } = useAuth();
  const { isProposalOpen, loading: windowLoading, windows } = useWindowStatus();
  const [showModal, setShowModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [viewingProject, setViewingProject] = useState<Project | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  const activeProposalWindows = useMemo(() => windows.filter(
    w => w.windowType === 'proposal' && isProposalOpen(w.projectType)
  ), [windows, isProposalOpen]);

  const availableTypes = useMemo(() => activeProposalWindows.map(w => w.projectType), [activeProposalWindows]);
  const hasActiveWindow = activeProposalWindows.length > 0;

  const projectsQuery = useApiQuery<Project[]>(
    queryKeys.projects.faculty(),
    () => api.get('/projects/faculty'),
    { staleTime: staleTimes.standard }
  );
  const projects = projectsQuery.data ?? [];
  const initializing = (projectsQuery.isLoading && !projectsQuery.data) || windowLoading;

  const saveProject = useApiMutation<unknown, { id?: string; payload: Record<string, unknown> }>(
    ({ id, payload }) => (id ? api.put(`/projects/${id}`, payload) : api.post('/projects', payload)),
    { invalidates: [queryKeys.projects.all] }
  );

  const deleteProject = useApiMutation<unknown, string>(
    (projectId) => api.delete(`/projects/${projectId}`),
    { successMessage: 'Project deleted successfully', invalidates: [queryKeys.projects.all] }
  );

  const handleCreateProject = async (data: any) => {
    if (projects.length >= 5 && !editingProject) {
      toast.error('You can only create up to 5 projects');
      return;
    }

    const payload = {
      title: data.title,
      brief: data.brief,
      prerequisites: data.prerequisites,
      type: data.projectType,
      department: data.department,
    };

    saveProject.mutate({ id: editingProject?._id, payload }, {
      onSuccess: () => {
        toast.success(editingProject ? 'Project updated successfully' : 'Project created successfully');
        setShowModal(false);
        setEditingProject(null);
      },
    });
  };

  const handleDelete = (project: Project) => setDeleteTarget(project);

  const confirmDelete = () => {
    if (!deleteTarget) return;
    deleteProject.mutate(deleteTarget._id, { onSettled: () => setDeleteTarget(null) });
  };

  const handleOpenCreateModal = () => {
    if (!hasActiveWindow) {
      // Just a safeguard, button should be disabled
      toast.error('Proposal window is closed');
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
    return <DashboardPageSkeleton />;
  }

  if (!hasActiveWindow && projects.length === 0) {
    return (
      <div className="w-full flex flex-col items-center justify-center -m-8 h-[calc(100vh-4rem)] lg:h-[calc(100vh-5rem)] overflow-hidden bg-transparent">
        <ProposalWindowNotOpenState />
        <ProjectForm
          open={showModal}
          onOpenChange={setShowModal}
          project={editingProject}
          onSubmit={handleCreateProject}
          loading={saveProject.isPending}
          userDepartment={user?.profile?.department}
          availableTypes={availableTypes}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col w-full min-h-full relative">
      <div className="flex-1 w-full flex flex-col p-6 space-y-8 max-w-7xl mx-auto">
        <div className="w-full flex flex-col">
          {/* Header Section */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-slate-900 to-slate-700 dark:from-slate-100 dark:to-slate-300">
                Project Proposals
              </h1>
              <p className="text-slate-500 dark:text-slate-400 mt-1">
                Manage your research projects for student applications
              </p>
            </div>

            <Button
              onClick={handleOpenCreateModal}
              disabled={projects.length >= 5 || !hasActiveWindow}
              className={`
                shadow-lg transition-transform hover:scale-105 active:scale-95
                ${hasActiveWindow
                  ? 'bg-orange-600 hover:bg-orange-700 text-white shadow-orange-200 dark:shadow-none'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed dark:bg-slate-800'
                }
              `}
            >
              {hasActiveWindow ? (
                <>
                  <Plus className="w-4 h-4 mr-2" />
                  New Project
                </>
              ) : (
                <>
                  <CalendarClock className="w-4 h-4 mr-2" />
                  Window Closed
                </>
              )}
            </Button>
          </div>

          {/* Status Banners */}
          <AnimatePresence>



          </AnimatePresence>

          {/* Content */}
          <div className={cn(
            "w-full flex flex-col",
            (hasActiveWindow || projects.length > 0) ? "mt-8 flex-1" : "items-center justify-center flex-1"
          )}>
            {projects.length === 0 ? (
              !hasActiveWindow ? (
                <ProposalWindowNotOpenState />
              ) : (
                <ActiveProposalEmptyState onCreate={handleOpenCreateModal} />
              )
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {projects.map((project) => (
                  <ProjectCard
                    key={project._id}
                    project={project}
                    onEdit={handleEdit}
                    onDelete={() => handleDelete(project)}
                    onView={(project) => {
                      setViewingProject(project);
                      setShowDetailsModal(true);
                    }}
                    isProposalOpen={hasActiveWindow}
                  />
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
        availableTypes={availableTypes}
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
    </div>
  );
}

/** P9A.3 mapping: PhaseEmptyState → canonical EmptyState (single consumer, both call sites here). */
function ProposalWindowNotOpenState() {
  return (
    <EmptyState
      variant="not-yet-open"
      theme="orange"
      size="lg"
      icon={Brain}
      subtitle="Research Portal"
      title="Project Proposals"
      description="The proposal submission window has not been scheduled yet."
      subDescription="You are encouraged to brainstorm your next breakthrough research ideas while proposals remains locked."
    />
  );
}
