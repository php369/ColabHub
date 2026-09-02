import { useState } from 'react';
import { Trash2, User as UserIcon, MapPin, ChevronDown, ChevronRight, Send } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageEmptyRegion } from '../../../components/layout/PageEmptyRegion';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ProjectLineage } from '../../../components/common/ProjectLineage';
import { useRevokeApplication, useOutgoingJoinRequests, useDecideJoinRequest } from './hooks';
import type { ApplicationInfo, PhaseState } from './types';

const STATUS_VARIANT: Record<ApplicationInfo['status'], 'warning' | 'success' | 'error' | 'secondary'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'error',
  released: 'secondary',
};

/**
 * Item 9 — once accepted, the application card becomes a full project view
 * (title, description, faculty, teammates, official project ID) and the
 * rejected/released clutter is hidden behind a toggle. Item 4 — any group
 * member can revoke a pending application (server-enforced consent model).
 */
export function MyApplications({ trackId, state, windowOpen, onBrowseProjects }: {
  trackId: string;
  state: PhaseState;
  windowOpen: boolean;
  onBrowseProjects?: () => void;
}) {
  const revoke = useRevokeApplication();
  const { data: outgoing } = useOutgoingJoinRequests(trackId);
  const decideRequest = useDecideJoinRequest();
  const [revoking, setRevoking] = useState<ApplicationInfo | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const acceptedApplication = state.applications.find(a => a.status === 'approved');
  // A faculty-pick or P7 carry-forward approval creates the group+project
  // directly with no Application record — fall back to the group's assigned
  // project so the "accepted" view still renders.
  const acceptedProject = acceptedApplication?.projectId ?? state.group?.assignedProjectId ?? null;
  const pending = state.applications.filter(a => a.status === 'pending');
  // A pending join-group request to an assigned project's group is an open
  // bid for a project seat too (it counts against the same quota) — surface
  // it here so the reduced "slots free" count is explained and cancellable.
  const pendingJoinRequests = (outgoing ?? []).filter(r => r.kind === 'join-group' && r.status === 'pending');
  const history = state.applications.filter(a => a.status === 'rejected' || a.status === 'released');

  if (acceptedProject) {
    return <AcceptedProjectView project={acceptedProject} state={state} />;
  }

  if (pending.length === 0 && pendingJoinRequests.length === 0) {
    return (
      <PageEmptyRegion variant="belowHeader" className="flex-1">
        <EmptyState
          variant="empty"
          size="sm"
          title="No pending applications"
          description={`Browse the marketplace to apply — you have ${state.quota.remaining} of ${state.quota.max} slots free.`}
          action={
            onBrowseProjects ? (
              <Button variant="primary" size="sm" onClick={onBrowseProjects}>
                Browse projects
              </Button>
            ) : undefined
          }
        />
      </PageEmptyRegion>
    );
  }

  return (
    <div className="space-y-4">

      {pendingJoinRequests.map(r => (
        <SurfaceCard key={r._id} className="p-5">
          <div className="flex items-start gap-2 min-w-0">
            <h3 className="min-w-0 flex-1 text-sm font-semibold">{r.targetProjectId?.title ?? 'Join request'}</h3>
            <Badge variant="warning" size="sm" className="shrink-0">Pending</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            <Send className="mr-1 inline h-3 w-3" />
            Requested to join {r.targetGroupId?.groupName || r.targetGroupId?.groupCode || 'the group'} — awaiting the faculty's approval
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Requested {new Date(r.createdAt).toLocaleDateString()}
          </p>
          <div className="mt-3 flex justify-end">
            <Button
              size="sm"
              variant="outline"
              disabled={!windowOpen || decideRequest.isPending}
              onClick={() => decideRequest.mutate({ id: r._id, action: 'cancel' })}
            >
              <Trash2 className="mr-1 h-4 w-4" /> Cancel request
            </Button>
          </div>
        </SurfaceCard>
      ))}

      {pending.map(app => (
        <SurfaceCard key={app._id} className="p-5">
          {/* items-start (not center): the title wraps to as many lines as it
              needs (no truncate — a long title staying fully readable matters
              more than a one-line title bar) without dragging the badge down
              with it, since items-start pins every flex child to the row's
              top edge regardless of how tall its sibling grows. */}
          <div className="flex items-start gap-2 min-w-0">
            <h3 className="min-w-0 flex-1 text-sm font-semibold">{app.projectId.title}</h3>
            <Badge variant={STATUS_VARIANT[app.status]} size="sm" className="shrink-0">{app.status}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{app.projectId.brief}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            <UserIcon className="mr-1 inline h-3 w-3" />
            {app.projectId.facultyName} · {app.projectId.department}
            <span className="ml-2">Applied {new Date(app.createdAt).toLocaleDateString()}</span>
          </p>
          <div className="mt-3 flex justify-end">
            <Button
              size="sm"
              variant="outline"
              disabled={!windowOpen || revoke.isPending}
              onClick={() => setRevoking(app)}
            >
              <Trash2 className="mr-1 h-4 w-4" /> Revoke
            </Button>
          </div>
        </SurfaceCard>
      ))}

      {history.length > 0 && (
        <div>
          <div
            className="flex items-center gap-2 group/header cursor-pointer select-none rounded-lg px-1 py-2 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            onClick={() => setShowHistory(v => !v)}
          >
            {showHistory ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover/header:text-primary" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover/header:text-primary" />
            )}
            <span className="text-sm font-medium text-muted-foreground group-hover/header:text-text">
              {showHistory ? 'Hide' : 'Show'} past applications ({history.length})
            </span>
          </div>
          <AnimatePresence initial={false}>
            {showHistory && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: 'easeInOut' }}
                className="overflow-hidden"
              >
                <div className="mt-3 space-y-2">
                  {history.map(app => (
                    <div key={app._id} className="flex items-start justify-between gap-2 rounded-lg border border-border p-3 opacity-70">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{app.projectId.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {app.status === 'released'
                            ? 'Released — the project went to another applicant; your slot was freed'
                            : (app.metadata as any)?.rejectionReason || 'Not accepted'}
                        </p>
                      </div>
                      <Badge variant={STATUS_VARIANT[app.status]} size="sm" className="shrink-0">{app.status}</Badge>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        onConfirm={() => {
          if (revoking) revoke.mutate(revoking._id, { onSettled: () => setRevoking(null) });
        }}
        title="Revoke this application?"
        description={
          state.group
            ? 'This withdraws your group\'s application to this project. Every member will be notified that you revoked it. You can re-apply while the window is open.'
            : 'This withdraws your application to this project. You can re-apply while the window is open.'
        }
        confirmText="Revoke application"
      />
    </div>
  );
}

/** Item 9 — the full project view after acceptance. */
function AcceptedProjectView({ project, state }: {
  project: { _id: string; projectId: string; title: string; brief?: string; facultyName?: string };
  state: PhaseState;
}) {
  const group = state.group;
  const faculty = group?.assignedFacultyId;

  return (
    <SurfaceCard className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Badge variant="success">Accepted</Badge>
          <h2 className="mt-2 text-lg font-semibold text-text">{project.title}</h2>
          <p className="mt-1 font-mono text-sm text-primary">{project.projectId}</p>
        </div>
      </div>

      {project.brief && <p className="mt-4 text-sm text-muted-foreground">{project.brief}</p>}

      <ProjectLineage projectId={project._id} />

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold">Supervisor</h3>
          <p className="mt-1 text-sm">{faculty?.name ?? project.facultyName}</p>
          {faculty?.email && <p className="text-xs text-muted-foreground">{faculty.email}</p>}
          {faculty?.cabinLocation && (
            <p className="mt-1 text-xs text-muted-foreground">
              <MapPin className="mr-1 inline h-3 w-3" />{faculty.cabinLocation}
            </p>
          )}
        </div>

        <div className="rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold">{group ? `Team (${group.members.length})` : 'Solo project'}</h3>
          {group ? (
            <ul className="mt-1 space-y-1">
              {group.members.map(m => (
                <li key={m._id} className="text-sm">
                  {m.name}
                  {group.leaderId?._id === m._id && <Badge variant="outline" size="sm" className="ml-2">Leader</Badge>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">You're working on this project alone.</p>
          )}
        </div>
      </div>
    </SurfaceCard>
  );
}
