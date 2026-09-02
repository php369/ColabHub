import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Users, CalendarDays, Download, Send, RefreshCw, Repeat,
  AlertTriangle, ShieldCheck, X, Plus, Trash2,
} from 'lucide-react';
import { api } from '../../../utils/api';
import { Button } from '../../../components/ui/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { useApiQuery, useApiMutation } from '../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../lib/queryKeys';
import { PanelsSkeleton } from './components/LoadingSkeletons';
import { useTermTracks } from './hooks/useTermTracks';
import { useControlPanelBase } from './useControlPanelBase';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../../components/admin/InstituteSelect';
import { TrackOption } from './types';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../../components/layout/PageEmptyRegion';
import { ControlPanelScopeBar } from './components/ControlPanelScopeBar';

/**
 * P6 — external evaluation panel management (coordinator/admin).
 * Form tier-based panels → auto-assign groups/solos with date+slot scheduling →
 * review/swap/move → publish to students → export CSVs. Post-publish edits are
 * admin-only (the backend enforces it; the UI surfaces the failures clearly).
 */

interface PanelMember {
  facultyId: {
    _id: string; name?: string; email?: string; facultyId?: string;
    department?: string; designation?: string;
  };
  seat: 1 | 2 | 3;
}

interface PanelDoc {
  _id: string;
  panelNumber: number;
  department?: string;
  status: 'draft' | 'published';
  members: PanelMember[];
}

interface AssignmentDoc {
  _id: string;
  panelId: string;
  projectId?: { _id: string; title?: string; projectId?: string };
  groupId?: { _id: string; groupCode?: string; groupName?: string } | null;
  studentIds: Array<{ _id: string; name?: string; studentId?: string }>;
  supervisorFacultyId?: { _id: string; name?: string; department?: string };
  date: string;
  slot: 'forenoon' | 'afternoon';
  order: number;
}

interface Overview {
  panels: PanelDoc[];
  assignments: AssignmentDoc[];
  unitCount: number;
}

interface FacultyOption {
  _id: string; name?: string; email?: string; department?: string; designation?: string;
}

const SEAT_LABELS: Record<number, string> = { 1: 'Senior tier', 2: 'Mid tier', 3: 'Junior tier' };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function PanelsPage() {
  const { basePath, rootLabel } = useControlPanelBase();
  const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
  // Admin-only fetch (GET /institutes/admin) — same guard as every other
  // gated Control Panel surface.
  const { institutes } = useActiveInstitutes(isAdminScope);
  // P9A.1: cache-backed query fetches itself — no fetch-on-mount effect.
  const { trackOptions, loading: tracksLoading } = useTermTracks(instituteId);
  const queryClient = useQueryClient();
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');

  useEffect(() => {
    setSelectedTrackId('');
  }, [instituteId]);

  // Modals
  const [showFormConfirm, setShowFormConfirm] = useState(false);
  const [showReformConfirm, setShowReformConfirm] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [swapTarget, setSwapTarget] = useState<{ panel: PanelDoc; member: PanelMember } | null>(null);
  const [moveTarget, setMoveTarget] = useState<AssignmentDoc | null>(null);

  // Only tracks whose DOM actually has an external component can run panels
  const externalTracks = useMemo(
    () => trackOptions.filter(o => o.track.dom.components.some(c => c.kind === 'external')),
    [trackOptions]
  );
  const selectedOption: TrackOption | undefined = externalTracks.find(o => o.track._id === selectedTrackId);

  useEffect(() => {
    if (!selectedTrackId && externalTracks.length > 0) {
      setSelectedTrackId(externalTracks[0].track._id);
    }
  }, [externalTracks, selectedTrackId]);

  // P9A.7: cache-backed reads — invalidated (not re-fetched by hand) after
  // every mutation and by the child modals' onDone callbacks.
  const overviewQuery = useApiQuery<Overview>(
    queryKeys.control.panels(selectedTrackId),
    () => api.get<Overview>(`/panels/tracks/${selectedTrackId}`),
    { enabled: !!selectedTrackId, staleTime: staleTimes.standard }
  );
  const conflictsQuery = useApiQuery<any[]>(
    queryKeys.panels.conflicts(selectedTrackId),
    () => api.get<any[]>(`/panels/tracks/${selectedTrackId}/conflicts`),
    { enabled: !!selectedTrackId, staleTime: staleTimes.live }
  );
  const overview = overviewQuery.data ?? null;
  const conflicts = conflictsQuery.data ?? [];
  const isPublished = (overview?.panels ?? []).some(p => p.status === 'published');

  const invalidatePanels = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.control.panels(selectedTrackId) });
    queryClient.invalidateQueries({ queryKey: queryKeys.panels.conflicts(selectedTrackId) });
  };
  const loadOverview = invalidatePanels;

  const formPanelsMutation = useApiMutation<{ message?: string }, boolean>(
    (force) => api.post(`/panels/tracks/${selectedTrackId}/form`, { force }),
    {
      successMessage: (data) => data?.message || 'Panels formed',
      onSuccess: invalidatePanels,
    }
  );
  const formPanels = (force: boolean) => formPanelsMutation.mutate(force);

  const publishMutation = useApiMutation<{ message?: string }, void>(
    () => api.post(`/panels/tracks/${selectedTrackId}/publish`, {}),
    {
      successMessage: (data) => data?.message || 'Panels published — students can now see their assignments',
      onSuccess: invalidatePanels,
    }
  );
  const publish = () => publishMutation.mutate();

  const busy = formPanelsMutation.isPending || publishMutation.isPending;

  const downloadCsv = async (kind: 'panels' | 'assignments') => {
    try {
      const res = await api.get<Response>(`/panels/tracks/${selectedTrackId}/export`, { kind });
      const blob = await (res.data as unknown as Response).blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `panel-${kind}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error: any) {
      toast.error(error.message || 'Export failed');
    }
  };

  const panelById = useMemo(
    () => new Map((overview?.panels ?? []).map(p => [p._id, p])),
    [overview]
  );

  if (tracksLoading && trackOptions.length === 0) return <PanelsSkeleton />;

  return (
    <PageRoot>
      <PageHeader
        title="External evaluation panels"
        icon={<Users className="w-6 h-6" />}
        iconVariant="bare"
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: rootLabel, path: basePath },
          { label: 'External evaluation panels' },
        ]}
        actionsGrow
        actions={
          <ControlPanelScopeBar>
            {isAdminScope && (
              <InstituteSelect institutes={institutes} value={instituteId} onChange={setInstituteId} className="h-10 w-[180px] shrink-0 bg-surface" />
            )}
            <Select value={selectedTrackId} onValueChange={setSelectedTrackId}>
              <SelectTrigger className="h-10 min-w-[240px] shrink-0 border-border bg-surface text-text">
                <SelectValue placeholder={externalTracks.length === 0 ? 'No external-evaluation tracks' : 'Select track'} />
              </SelectTrigger>
              <SelectContent>
                {externalTracks.map(o => (
                  <SelectItem key={o.track._id} value={o.track._id}>{o.projectType.code}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ControlPanelScopeBar>
        }
      />

      <AdminPageBody fill className="space-y-6">
      {externalTracks.length === 0 ? (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <DashedEmptyRegion
            icon={Users}
            title="No external-evaluation tracks"
            description="No finalized track in the active term has an external component in its DOM. Finalize a track with an external assessment first."
          />
        </PageEmptyRegion>
      ) : overviewQuery.isLoading ? (
        <PanelsSkeleton />
      ) : overviewQuery.isError ? (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <EmptyState
            variant="error"
            title="Couldn't load panels"
            description="Something went wrong while fetching this track's panels."
            action={<Button onClick={() => overviewQuery.refetch()}>Retry</Button>}
          />
        </PageEmptyRegion>
      ) : overview && (
        <>
          {/* Self-evaluation conflict banner — must always be empty */}
          {conflicts.length > 0 && (
            <div className="flex items-center gap-3 p-4 rounded-xl border border-error/30 bg-error/10 text-error">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <p className="text-sm font-medium">
                {conflicts.length} assignment(s) have their supervisor sitting on the assigned panel — move them immediately.
              </p>
            </div>
          )}

          {/* Status + actions */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border border-border bg-surface">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span className="text-textSecondary">
                Panels: <b className="text-text">{overview.panels.length}</b>
              </span>
              <span className="text-textSecondary">
                Assigned units: <b className="text-text">{overview.assignments.length}</b> / {overview.unitCount}
              </span>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                isPublished
                  ? 'bg-success/10 text-success'
                  : 'bg-warning/10 text-warning'
              }`}>
                {isPublished ? <><ShieldCheck className="w-3.5 h-3.5" /> Published</> : 'Draft'}
              </span>
              {isPublished && (
                <span className="text-xs text-textSecondary">Post-publish edits are admin-only and audited.</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline" size="sm" disabled={busy}
                onClick={() => overview.panels.length > 0 ? setShowReformConfirm(true) : setShowFormConfirm(true)}
              >
                <Repeat className="w-4 h-4 mr-1.5" />
                {overview.panels.length > 0 ? 'Re-form panels' : 'Form panels'}
              </Button>
              <Button
                variant="outline" size="sm" disabled={busy || overview.panels.length === 0}
                onClick={() => setShowAssignModal(true)}
              >
                <CalendarDays className="w-4 h-4 mr-1.5" /> Auto-assign
              </Button>
              <Button
                size="sm" disabled={busy || overview.assignments.length === 0 || isPublished}
                onClick={() => setShowPublishConfirm(true)}
              >
                <Send className="w-4 h-4 mr-1.5" /> Publish to students
              </Button>
              <Button variant="ghost" size="sm" onClick={() => downloadCsv('panels')} disabled={overview.panels.length === 0}>
                <Download className="w-4 h-4 mr-1.5" /> Panels CSV
              </Button>
              <Button variant="ghost" size="sm" onClick={() => downloadCsv('assignments')} disabled={overview.assignments.length === 0}>
                <Download className="w-4 h-4 mr-1.5" /> Schedule CSV
              </Button>
              <Button variant="ghost" size="icon" onClick={loadOverview} title="Refresh">
                <RefreshCw className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Panels grid */}
          {overview.panels.length === 0 ? (
            <DashedEmptyRegion
              icon={Users}
              title="No panels yet"
              description="Formation orders eligible faculty by designation and seniority, splits them into three tiers, and takes one member from each tier per panel."
              action={<Button onClick={() => setShowFormConfirm(true)}>Form panels</Button>}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {overview.panels.map(panel => (
                <div key={panel._id} className="rounded-xl border border-border bg-surface p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-text">Panel {panel.panelNumber}</h3>
                    <div className="flex items-center gap-2">
                      {panel.department && (
                        <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-info/10 text-info">
                          {panel.department}
                        </span>
                      )}
                      <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
                        panel.status === 'published'
                          ? 'bg-success/10 text-success'
                          : 'bg-warning/10 text-warning'
                      }`}>
                        {panel.status}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {[...panel.members].sort((a, b) => a.seat - b.seat).map(member => (
                      <div key={`${panel._id}-${member.seat}`} className="flex items-center justify-between p-2 rounded-lg bg-background border border-border/60">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-text truncate">{member.facultyId?.name ?? 'Unknown'}</p>
                          <p className="text-xs text-textSecondary truncate">
                            {SEAT_LABELS[member.seat]}
                            {member.facultyId?.designation ? ` · ${member.facultyId.designation}` : ''}
                          </p>
                        </div>
                        <Button
                          variant="ghost" size="sm" className="text-xs flex-shrink-0"
                          onClick={() => setSwapTarget({ panel, member })}
                        >
                          Swap
                        </Button>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-textSecondary">
                    {overview.assignments.filter(a => a.panelId === panel._id).length} assigned unit(s)
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Assignments schedule */}
          {overview.assignments.length > 0 && (
            <div className="rounded-xl border border-border bg-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-border">
                <h3 className="text-lg font-semibold text-text">Evaluation schedule</h3>
                <p className="text-xs text-textSecondary">~20 minutes per unit; students see date and slot only after publishing.</p>
              </div>
              {/* Table-to-card transform (R32 category 6): this is a primary
                  record list (one row per evaluation unit), not a dense
                  settings matrix — same category as Feedback/Users, not the
                  `overflow-x-auto`-only fallback (that's reserved for
                  matrices like Notifications' channel grid, per R47). */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm min-w-[760px]">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wider text-textSecondary border-b border-border">
                      <th className="px-4 py-2">Date</th>
                      <th className="px-4 py-2">Slot</th>
                      <th className="px-4 py-2">#</th>
                      <th className="px-4 py-2">Panel</th>
                      <th className="px-4 py-2">Project</th>
                      <th className="px-4 py-2">Group / students</th>
                      <th className="px-4 py-2">Supervisor</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {overview.assignments.map(a => (
                      <tr key={a._id} className="border-b border-border/50 hover:bg-background/60">
                        <td className="px-4 py-2 whitespace-nowrap text-text">{formatDate(a.date)}</td>
                        <td className="px-4 py-2 capitalize text-text">{a.slot}</td>
                        <td className="px-4 py-2 text-textSecondary">{a.order}</td>
                        <td className="px-4 py-2 text-text">Panel {panelById.get(a.panelId)?.panelNumber ?? '?'}</td>
                        <td className="px-4 py-2 max-w-[220px]">
                          <p className="text-text truncate">{a.projectId?.title ?? '—'}</p>
                          <p className="text-xs text-textSecondary font-mono truncate">{a.projectId?.projectId ?? ''}</p>
                        </td>
                        <td className="px-4 py-2 max-w-[220px]">
                          <p className="text-text truncate">
                            {a.groupId?.groupCode ? `Group ${a.groupId.groupCode}` : 'Solo'}
                          </p>
                          <p className="text-xs text-textSecondary truncate">
                            {a.studentIds.map(s => s.name).filter(Boolean).join(', ')}
                          </p>
                        </td>
                        <td className="px-4 py-2 text-textSecondary max-w-[160px] truncate">
                          {a.supervisorFacultyId?.name ?? '—'}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <Button variant="ghost" size="sm" className="text-xs" onClick={() => setMoveTarget(a)}>
                            Move
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-border">
                {overview.assignments.map(a => (
                  <div key={a._id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-text">
                        {formatDate(a.date)} · <span className="capitalize">{a.slot}</span>
                      </span>
                      <Button variant="ghost" size="sm" className="text-xs shrink-0" onClick={() => setMoveTarget(a)}>
                        Move
                      </Button>
                    </div>
                    <p className="text-xs text-textSecondary">
                      Panel {panelById.get(a.panelId)?.panelNumber ?? '?'} · Unit #{a.order}
                    </p>
                    <div>
                      <p className="text-sm text-text truncate">{a.projectId?.title ?? '—'}</p>
                      <p className="text-xs text-textSecondary font-mono truncate">{a.projectId?.projectId ?? ''}</p>
                    </div>
                    <div>
                      <p className="text-sm text-text truncate">
                        {a.groupId?.groupCode ? `Group ${a.groupId.groupCode}` : 'Solo'}
                      </p>
                      <p className="text-xs text-textSecondary truncate">
                        {a.studentIds.map(s => s.name).filter(Boolean).join(', ')}
                      </p>
                    </div>
                    <p className="text-xs text-textSecondary truncate">
                      Supervisor: {a.supervisorFacultyId?.name ?? '—'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      </AdminPageBody>

      {/* Confirmations */}
      <ConfirmDialog
        open={showFormConfirm}
        onOpenChange={setShowFormConfirm}
        onConfirm={() => { setShowFormConfirm(false); formPanels(false); }}
        title="Form evaluation panels"
        description={
          <>
            Form tier-based panels for {selectedOption?.label ?? 'this track'}? Eligible faculty are
            ordered by designation rank and date of joining, split into three equal tiers, and each
            panel takes one member from each tier.
          </>
        }
        confirmText="Form panels"
      />
      <ConfirmDialog
        open={showReformConfirm}
        onOpenChange={setShowReformConfirm}
        onConfirm={() => { setShowReformConfirm(false); formPanels(true); }}
        title="Re-form panels"
        description={
          <>
            This deletes the existing panels AND their assignments, then re-forms from the current
            faculty pool. Blocked once panels are published or any external mark exists. This action
            is audited.
          </>
        }
        confirmText="Wipe and re-form"
        destructive
      />
      <ConfirmDialog
        open={showPublishConfirm}
        onOpenChange={setShowPublishConfirm}
        onConfirm={() => { setShowPublishConfirm(false); publish(); }}
        title="Publish to students"
        description={
          <>
            Publish panel assignments for {selectedOption?.label ?? 'this track'}? Students will see
            their panel, date and slot on their home page. After publishing, only an admin can modify
            panels or assignments.
          </>
        }
        confirmText="Publish"
      />

      {showAssignModal && selectedTrackId && (
        <AssignModal
          trackId={selectedTrackId}
          unitCount={overview?.unitCount ?? 0}
          panelCount={overview?.panels.length ?? 0}
          onClose={() => setShowAssignModal(false)}
          onDone={() => { setShowAssignModal(false); loadOverview(); }}
        />
      )}
      {swapTarget && (
        <SwapModal
          target={swapTarget}
          onClose={() => setSwapTarget(null)}
          onDone={() => { setSwapTarget(null); loadOverview(); }}
        />
      )}
      {moveTarget && overview && (
        <MoveModal
          assignment={moveTarget}
          panels={overview.panels}
          onClose={() => setMoveTarget(null)}
          onDone={() => { setMoveTarget(null); loadOverview(); }}
        />
      )}
    </PageRoot>
  );
}

/** Shared overlay wrapper for the three small form modals. */
function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-xl bg-surface border border-border shadow-xl p-5 space-y-4 max-h-[85vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-text">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-md text-textSecondary hover:bg-background">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AssignModal({ trackId, unitCount, panelCount, onClose, onDone }: {
  trackId: string; unitCount: number; panelCount: number;
  onClose: () => void; onDone: () => void;
}) {
  const [dates, setDates] = useState<string[]>(['']);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const valid = dates.filter(Boolean);
    if (valid.length === 0) {
      toast.error('Add at least one evaluation date');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post(`/panels/tracks/${trackId}/assign`, { dates: valid });
      if (res.success) {
        toast.success(res.message || 'Assignments created');
        onDone();
      }
    } catch (error: any) {
      toast.error(error.message || 'Auto-assignment failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Auto-assign groups to panels" onClose={onClose}>
      <p className="text-sm text-textSecondary">
        {unitCount} unit(s) will be distributed equally and randomly across {panelCount} panel(s) —
        a panelist never evaluates their own supervised group. Each date gives a forenoon and an
        afternoon slot at ~20 minutes per unit. Re-running replaces existing assignments.
      </p>
      <div className="space-y-2">
        {dates.map((d, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="date"
              value={d}
              onChange={e => setDates(prev => prev.map((v, j) => j === i ? e.target.value : v))}
              className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-text text-sm"
            />
            {dates.length > 1 && (
              <button
                onClick={() => setDates(prev => prev.filter((_, j) => j !== i))}
                className="p-2 rounded-md text-error hover:bg-error/10"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
        <Button variant="ghost" size="sm" onClick={() => setDates(prev => [...prev, ''])}>
          <Plus className="w-4 h-4 mr-1" /> Add date
        </Button>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        <Button size="sm" onClick={submit} disabled={saving}>
          {saving ? 'Assigning…' : 'Run auto-assignment'}
        </Button>
      </div>
    </ModalShell>
  );
}

function SwapModal({ target, onClose, onDone }: {
  target: { panel: PanelDoc; member: PanelMember };
  onClose: () => void; onDone: () => void;
}) {
  const [replacementId, setReplacementId] = useState('');
  const [saving, setSaving] = useState(false);
  const { instituteId } = useInstituteScope();

  const facultyPoolQuery = useApiQuery<{ users: (FacultyOption & { role?: string })[] }>(
    queryKeys.control.facultyPool(instituteId),
    () => api.get('/users', instituteId ? { instituteId } : undefined),
    { staleTime: staleTimes.standard }
  );
  const memberIds = useMemo(
    () => new Set(target.panel.members.map(m => m.facultyId._id)),
    [target.panel.members]
  );
  const faculty = (facultyPoolQuery.data?.users ?? []).filter(u => u.role === 'faculty' && !memberIds.has(u._id));

  const submit = async () => {
    if (!replacementId) return;
    setSaving(true);
    try {
      const res = await api.patch(`/panels/${target.panel._id}/members`, {
        oldFacultyId: target.member.facultyId._id,
        newFacultyId: replacementId,
      });
      if (res.success) {
        toast.success('Panel member swapped');
        onDone();
      }
    } catch (error: any) {
      toast.error(error.message || 'Swap failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={`Swap panelist — Panel ${target.panel.panelNumber}`} onClose={onClose}>
      <p className="text-sm text-textSecondary">
        Replacing <b className="text-text">{target.member.facultyId?.name}</b> ({SEAT_LABELS[target.member.seat]}).
        The replacement must not supervise any project assigned to this panel.
        {target.panel.status === 'published' && ' This panel is published — only an admin can perform this swap.'}
      </p>
      {facultyPoolQuery.isError && (
        <p className="text-xs text-error">Couldn't load the faculty list — try reopening this dialog.</p>
      )}
      <Select value={replacementId} onValueChange={setReplacementId} disabled={facultyPoolQuery.isLoading}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={facultyPoolQuery.isLoading ? 'Loading faculty…' : 'Select replacement faculty…'} />
        </SelectTrigger>
        <SelectContent>
          {faculty.map(f => (
            <SelectItem key={f._id} value={f._id}>
              {f.name} {f.department ? `— ${f.department}` : ''} {f.designation ? `(${f.designation})` : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        <Button size="sm" onClick={submit} disabled={saving || !replacementId}>
          {saving ? 'Swapping…' : 'Swap member'}
        </Button>
      </div>
    </ModalShell>
  );
}

function MoveModal({ assignment, panels, onClose, onDone }: {
  assignment: AssignmentDoc; panels: PanelDoc[];
  onClose: () => void; onDone: () => void;
}) {
  const [panelId, setPanelId] = useState(assignment.panelId);
  const [date, setDate] = useState(assignment.date.slice(0, 10));
  const [slot, setSlot] = useState<'forenoon' | 'afternoon'>(assignment.slot);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const res = await api.patch(`/panels/assignments/${assignment._id}`, { panelId, date, slot });
      if (res.success) {
        toast.success('Assignment moved');
        onDone();
      }
    } catch (error: any) {
      toast.error(error.message || 'Move failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Move assignment" onClose={onClose}>
      <p className="text-sm text-textSecondary">
        {assignment.groupId?.groupCode ? `Group ${assignment.groupId.groupCode}` : 'Solo student'} —
        {' '}{assignment.projectId?.title ?? 'project'}. The supervisor cannot sit on the target panel.
      </p>
      <div className="space-y-3">
        <Select value={panelId} onValueChange={setPanelId}>
          <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {panels.map(p => (
              <SelectItem key={p._id} value={p._id}>
                Panel {p.panelNumber}{p.department ? ` — ${p.department}` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex gap-2">
          <input
            type="date" value={date} onChange={e => setDate(e.target.value)}
            className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-text text-sm"
          />
          <Select value={slot} onValueChange={v => setSlot(v as 'forenoon' | 'afternoon')}>
            <SelectTrigger className="w-[150px] shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="forenoon">Forenoon</SelectItem>
              <SelectItem value="afternoon">Afternoon</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        <Button size="sm" onClick={submit} disabled={saving}>
          {saving ? 'Moving…' : 'Move'}
        </Button>
      </div>
    </ModalShell>
  );
}
