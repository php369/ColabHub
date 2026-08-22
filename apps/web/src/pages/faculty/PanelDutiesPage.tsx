import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Users, CalendarDays, ClipboardList, ChevronRight, X, RefreshCw, RotateCw,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { EmptyState } from '../../components/ui/EmptyState';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '../../components/ui/dialog';
import { PageHeader } from '../../components/layout/PageHeader';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { toastAfterClose } from '../../hooks/ui/toastAfterClose';
import { useAuth } from '../../contexts/AuthContext';
import { usePanelDuties, useAssignmentMarks, useSaveMark, DutyAssignment, ExternalComponent } from '../../hooks/api/usePanelDuties';
import { FacultyPanelDutiesPageSkeleton } from './FacultyPageSkeletons';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function PanelDutiesPage() {
  const { user } = useAuth();
  const dutiesQuery = usePanelDuties(!!user);
  const duties = dutiesQuery.data ?? [];
  const [marksTarget, setMarksTarget] = useState<DutyAssignment | null>(null);

  if (dutiesQuery.isLoading && !dutiesQuery.data) {
    return <FacultyPanelDutiesPageSkeleton />;
  }

  if (dutiesQuery.isError) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="error"
            title="Couldn't load panel duties"
            description="Something went wrong while fetching your panel assignments."
            action={
              <Button onClick={() => dutiesQuery.refetch()} className="gap-2">
                <RotateCw className="h-4 w-4" /> Retry
              </Button>
            }
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (duties.length === 0) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="empty"
            theme="indigo"
            size="lg"
            icon={ClipboardList}
            subtitle="Panel duties"
            title="No panel duties yet"
            description="You are not assigned to any evaluation panel for this term."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  return (
    <>
      <PageHeader
        title="Panel duties"
        icon={<ClipboardList className="h-7 w-7 md:h-8 md:w-8" />}
        iconVariant="bare"
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="mx-auto max-w-6xl space-y-6">
        <div className="space-y-4">
          {duties.map(duty => (
            <SurfaceCard key={duty.panel._id} static className="space-y-4 p-5">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-semibold text-text">Panel {duty.panel.panelNumber}</h2>
                  {duty.panel.department && (
                    <span className="rounded-full bg-info/10 px-2 py-0.5 text-[10px] font-medium text-info">
                      {duty.panel.department}
                    </span>
                  )}
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    duty.published
                      ? 'bg-success/10 text-success'
                      : 'bg-warning/10 text-warning'
                  }`}>
                    {duty.published ? 'Published' : 'Draft'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sm text-textSecondary">
                  <CalendarDays className="h-4 w-4" />
                  {duty.schedule.length > 0 ? duty.schedule.join(' · ') : 'Not scheduled yet'}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {duty.panel.members.map(m => (
                  <span key={m.facultyId._id} className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-background px-2.5 py-1 text-xs text-text">
                    <Users className="h-3.5 w-3.5 text-textSecondary" />
                    {m.facultyId.name}
                    {m.facultyId.designation && <span className="text-textSecondary">· {m.facultyId.designation}</span>}
                  </span>
                ))}
              </div>

              {duty.published ? (
                duty.assignments.length === 0 ? (
                  <EmptyState
                    variant="empty"
                    size="sm"
                    title="No groups assigned"
                    description="Groups will appear here once the coordinator assigns them to this panel."
                  />
                ) : (
                  <div className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60">
                    {duty.assignments.map(a => (
                      <button
                        key={a._id}
                        type="button"
                        onClick={() => setMarksTarget(a)}
                        className="flex w-full items-center justify-between gap-3 bg-background/40 p-3 text-left transition-colors hover:bg-background"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-text">
                            {a.groupId?.groupCode ? `Group ${a.groupId.groupCode}` : 'Solo'} — {a.projectId?.title ?? 'Project'}
                          </p>
                          <p className="truncate text-xs text-textSecondary">
                            {formatDate(a.date)} · {a.slot} · #{a.order} · {a.studentIds.map(s => s.name).filter(Boolean).join(', ')}
                          </p>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                          Enter marks <ChevronRight className="h-4 w-4" />
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <p className="text-sm text-textSecondary">
                  {duty.assignmentCount > 0
                    ? `${duty.assignmentCount} unit(s) scheduled — group details and marks entry unlock once the coordinator publishes.`
                    : 'Assignments will appear here once scheduled and published.'}
                </p>
              )}
            </SurfaceCard>
          ))}
        </div>
        </div>
      </div>

      {marksTarget && (
        <MarksSheet assignment={marksTarget} onClose={() => setMarksTarget(null)} />
      )}
    </>
  );
}

function MarksSheet({ assignment, onClose }: { assignment: DutyAssignment; onClose: () => void }) {
  const { user } = useAuth();
  const marksQuery = useAssignmentMarks(assignment._id, true);
  const saveMark = useSaveMark(assignment._id);
  const data = marksQuery.data;
  const [drafts, setDrafts] = useState<Record<string, { conduct: string; comments: string }>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const draftKey = (studentId: string, componentKey: string) => `${studentId}:${componentKey}`;
  const panelistId = (m: { panelistId: { _id: string; name?: string } | string }) =>
    typeof m.panelistId === 'string' ? m.panelistId : m.panelistId._id;
  const panelistName = (m: { panelistId: { _id: string; name?: string } | string }) =>
    typeof m.panelistId === 'string' ? 'Panelist' : (m.panelistId.name ?? 'Panelist');

  const seededRef = useRef(false);
  useEffect(() => {
    if (data && !seededRef.current && user) {
      seededRef.current = true;
      const seeded: Record<string, { conduct: string; comments: string }> = {};
      for (const mark of data.marks) {
        if (panelistId(mark) === user.id) {
          seeded[draftKey(mark.studentId, mark.componentKey)] = {
            conduct: String(mark.conduct),
            comments: mark.comments ?? '',
          };
        }
      }
      setDrafts(seeded);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, user]);

  const save = (studentId: string, component: ExternalComponent) => {
    const key = draftKey(studentId, component.key);
    const draft = drafts[key];
    const conduct = Number(draft?.conduct);
    if (draft?.conduct === undefined || draft.conduct === '' || Number.isNaN(conduct)) {
      toast.error('Enter a score first');
      return;
    }
    if (conduct < 0 || conduct > component.conductedMarks) {
      toast.error(`Score must be between 0 and ${component.conductedMarks}`);
      return;
    }
    setSavingKey(key);
    saveMark.mutate({
      studentId,
      componentKey: component.key,
      conduct,
      comments: draft.comments || undefined,
    }, {
      onSuccess: () => toastAfterClose('Marks saved'),
      onSettled: () => setSavingKey(null),
    });
  };

  const students = data?.assignment.studentIds ?? assignment.studentIds;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <DialogTitle className="truncate font-heading text-lg font-semibold text-text">
                {assignment.groupId?.groupCode ? `Group ${assignment.groupId.groupCode}` : 'Solo'} — {assignment.projectId?.title ?? 'Project'}
              </DialogTitle>
              <p className="text-xs text-textSecondary">
                {formatDate(assignment.date)} · {assignment.slot} — marks sync across panel dashboards automatically.
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={() => marksQuery.refetch()} title="Refresh now">
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={onClose}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-6 overflow-y-auto p-4">
          {marksQuery.isLoading && !data ? (
            <EmptyState
              variant="empty"
              size="sm"
              title="Loading marks"
              description="Fetching the latest marks sheet for this assignment."
            />
          ) : (
            students.map((student: { _id: string; name: string; studentId?: string; email?: string }) => (
              <SurfaceCard key={student._id} static className="space-y-4 p-4">
                <div>
                  <p className="font-medium text-text">{student.name}</p>
                  <p className="text-xs text-textSecondary">{student.studentId ?? student.email}</p>
                </div>

                {data?.externalComponents.map(component => {
                  const key = draftKey(student._id, component.key);
                  const draft = drafts[key] ?? { conduct: '', comments: '' };
                  const avg = data.averages.find(x => x.studentId === student._id && x.componentKey === component.key);
                  const others = data.marks.filter(m =>
                    m.studentId === student._id && m.componentKey === component.key && panelistId(m) !== user?.id);

                  return (
                    <div key={component.key} className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-text">
                          {component.name}
                          <span className="font-normal text-textSecondary"> · out of {component.conductedMarks}</span>
                        </p>
                        {avg && (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                            Average: {avg.average} ({avg.marksEntered}/3 entered)
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          type="number"
                          min={0}
                          max={component.conductedMarks}
                          value={draft.conduct}
                          onChange={e => setDrafts(prev => ({ ...prev, [key]: { ...draft, conduct: e.target.value } }))}
                          placeholder={`0–${component.conductedMarks}`}
                          className="w-full sm:w-28"
                        />
                        <Input
                          type="text"
                          maxLength={1000}
                          value={draft.comments}
                          onChange={e => setDrafts(prev => ({ ...prev, [key]: { ...draft, comments: e.target.value } }))}
                          placeholder="Comments (optional)"
                          className="flex-1"
                        />
                        <Button
                          size="sm"
                          loading={savingKey === key}
                          onClick={() => save(student._id, component)}
                        >
                          Save
                        </Button>
                      </div>

                      {others.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {others.map((m, i) => (
                            <span key={i} className="rounded-full border border-border/60 bg-background px-2 py-0.5 text-xs text-textSecondary">
                              {panelistName(m)}: <span className="font-medium text-text">{m.conduct}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </SurfaceCard>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
