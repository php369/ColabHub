import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Users, CalendarDays, ClipboardList, ChevronRight, X, RefreshCw,
} from 'lucide-react';
import { api } from '../../utils/api';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../contexts/AuthContext';

/**
 * P6 — faculty panel duties (D8). Shows the panels this faculty sits on with
 * their date/slot schedule; once published, the assigned groups appear and each
 * opens a marks sheet where the three panelists enter marks independently.
 * Co-panelists' entries and the running average sync in near-realtime (polling).
 */

interface DutyPanel {
  _id: string;
  panelNumber: number;
  department?: string;
  status: 'draft' | 'published';
  members: Array<{ facultyId: { _id: string; name?: string; department?: string; designation?: string }; seat: number }>;
}

interface DutyAssignment {
  _id: string;
  projectId?: { _id: string; title?: string; projectId?: string };
  groupId?: { _id: string; groupCode?: string; groupName?: string } | null;
  studentIds: Array<{ _id: string; name?: string; studentId?: string }>;
  date: string;
  slot: 'forenoon' | 'afternoon';
  order: number;
}

interface Duty {
  panel: DutyPanel;
  schedule: string[];
  assignments: DutyAssignment[];
  assignmentCount: number;
  published: boolean;
}

interface ExternalComponent {
  key: string;
  name: string;
  conductedMarks: number;
  convertedWeight: number;
}

interface MarkDoc {
  studentId: string;
  panelistId: { _id: string; name?: string } | string;
  componentKey: string;
  conduct: number;
  comments?: string;
}

interface MarksData {
  assignment: DutyAssignment;
  panel: DutyPanel;
  externalComponents: ExternalComponent[];
  marks: MarkDoc[];
  averages: Array<{ studentId: string; componentKey: string; average: number; marksEntered: number }>;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function PanelDutiesPage() {
  const [duties, setDuties] = useState<Duty[]>([]);
  const [loading, setLoading] = useState(true);
  const [marksTarget, setMarksTarget] = useState<DutyAssignment | null>(null);

  const loadDuties = useCallback(async () => {
    try {
      const res = await api.get<Duty[]>('/panels/my-duties');
      if (res.success) setDuties(res.data ?? []);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load panel duties');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadDuties(); }, [loadDuties]);

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex-1 p-4 sm:p-6 max-w-6xl mx-auto w-full space-y-6">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-purple-50 dark:bg-purple-900/20 rounded-xl">
          <ClipboardList className="w-6 h-6 text-purple-600 dark:text-purple-400" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-text">Panel Duties</h1>
          <p className="text-sm text-textSecondary">
            Your external evaluation panels. Enter marks independently — the three panelists' marks are averaged automatically.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="p-10 text-center text-textSecondary">Loading panel duties…</div>
      ) : duties.length === 0 ? (
        <div className="p-10 text-center rounded-xl border border-dashed border-border text-textSecondary">
          You are not assigned to any evaluation panel yet.
        </div>
      ) : (
        <div className="space-y-4">
          {duties.map(duty => (
            <div key={duty.panel._id} className="rounded-xl border border-border bg-surface p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <h2 className="text-lg font-bold text-text">Panel {duty.panel.panelNumber}</h2>
                  {duty.panel.department && (
                    <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400">
                      {duty.panel.department}
                    </span>
                  )}
                  <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
                    duty.published
                      ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                      : 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                  }`}>
                    {duty.published ? 'Published' : 'Draft'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sm text-textSecondary">
                  <CalendarDays className="w-4 h-4" />
                  {duty.schedule.length > 0 ? duty.schedule.join(' · ') : 'Not scheduled yet'}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {duty.panel.members.map(m => (
                  <span key={m.facultyId._id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border/60 text-xs text-text">
                    <Users className="w-3.5 h-3.5 text-textSecondary" />
                    {m.facultyId.name}
                    {m.facultyId.designation && <span className="text-textSecondary">· {m.facultyId.designation}</span>}
                  </span>
                ))}
              </div>

              {duty.published ? (
                duty.assignments.length === 0 ? (
                  <p className="text-sm text-textSecondary">No groups assigned to this panel.</p>
                ) : (
                  <div className="divide-y divide-border/60 rounded-lg border border-border/60 overflow-hidden">
                    {duty.assignments.map(a => (
                      <button
                        key={a._id}
                        onClick={() => setMarksTarget(a)}
                        className="w-full flex items-center justify-between gap-3 p-3 text-left bg-background/40 hover:bg-background transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-text truncate">
                            {a.groupId?.groupCode ? `Group ${a.groupId.groupCode}` : 'Solo'} — {a.projectId?.title ?? 'Project'}
                          </p>
                          <p className="text-xs text-textSecondary truncate">
                            {formatDate(a.date)} · {a.slot} · #{a.order} · {a.studentIds.map(s => s.name).filter(Boolean).join(', ')}
                          </p>
                        </div>
                        <span className="flex items-center gap-1 text-xs font-medium text-purple-600 dark:text-purple-400 flex-shrink-0">
                          Enter marks <ChevronRight className="w-4 h-4" />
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
            </div>
          ))}
        </div>
      )}

      {marksTarget && (
        <MarksSheet assignment={marksTarget} onClose={() => setMarksTarget(null)} />
      )}
    </motion.div>
  );
}

/** Marks entry sheet with near-realtime co-panelist sync (10s polling). */
function MarksSheet({ assignment, onClose }: { assignment: DutyAssignment; onClose: () => void }) {
  const { user } = useAuth();
  const [data, setData] = useState<MarksData | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { conduct: string; comments: string }>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const draftKey = (studentId: string, componentKey: string) => `${studentId}:${componentKey}`;
  const panelistId = (m: MarkDoc) => typeof m.panelistId === 'string' ? m.panelistId : m.panelistId._id;
  const panelistName = (m: MarkDoc) => typeof m.panelistId === 'string' ? 'Panelist' : (m.panelistId.name ?? 'Panelist');

  const load = useCallback(async (initial = false) => {
    try {
      const res = await api.get<MarksData>(`/panels/assignments/${assignment._id}/marks`);
      if (!res.success || !res.data) return;
      setData(res.data);
      if (initial && user) {
        // Seed drafts from my own already-entered marks
        const seeded: Record<string, { conduct: string; comments: string }> = {};
        for (const mark of res.data.marks) {
          if (panelistId(mark) === user.id) {
            seeded[draftKey(mark.studentId, mark.componentKey)] = {
              conduct: String(mark.conduct),
              comments: mark.comments ?? '',
            };
          }
        }
        setDrafts(seeded);
      }
    } catch (error: any) {
      if (initial) toast.error(error.message || 'Failed to load marks');
    }
  }, [assignment._id, user]);

  useEffect(() => {
    load(true);
    pollRef.current = setInterval(() => load(false), 10000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [load]);

  const save = async (studentId: string, component: ExternalComponent) => {
    const draft = drafts[draftKey(studentId, component.key)];
    const conduct = Number(draft?.conduct);
    if (draft?.conduct === undefined || draft.conduct === '' || Number.isNaN(conduct)) {
      toast.error('Enter a score first');
      return;
    }
    if (conduct < 0 || conduct > component.conductedMarks) {
      toast.error(`Score must be between 0 and ${component.conductedMarks}`);
      return;
    }
    setSavingKey(draftKey(studentId, component.key));
    try {
      const res = await api.put('/panels/marks', {
        assignmentId: assignment._id,
        studentId,
        componentKey: component.key,
        conduct,
        comments: draft.comments || undefined,
      });
      if (res.success) {
        toast.success('Mark saved');
        await load(false);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to save mark');
    } finally {
      setSavingKey(null);
    }
  };

  const students = data?.assignment.studentIds ?? assignment.studentIds;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div
        className="w-full max-w-3xl rounded-xl bg-surface border border-border shadow-xl max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="min-w-0">
            <h3 className="font-semibold text-text truncate">
              {assignment.groupId?.groupCode ? `Group ${assignment.groupId.groupCode}` : 'Solo'} — {assignment.projectId?.title ?? 'Project'}
            </h3>
            <p className="text-xs text-textSecondary">
              {formatDate(assignment.date)} · {assignment.slot} — marks sync across panelist dashboards automatically.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => load(false)} title="Refresh now">
              <RefreshCw className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="overflow-y-auto p-4 space-y-6">
          {!data ? (
            <p className="text-center text-textSecondary py-8">Loading marks…</p>
          ) : (
            students.map((student: any) => (
              <div key={student._id} className="rounded-lg border border-border/60 p-4 space-y-4">
                <div>
                  <p className="font-medium text-text">{student.name}</p>
                  <p className="text-xs text-textSecondary">{student.studentId ?? student.email}</p>
                </div>

                {data.externalComponents.map(component => {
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
                          <span className="text-textSecondary font-normal"> · out of {component.conductedMarks}</span>
                        </p>
                        {avg && (
                          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400">
                            Average: {avg.average} ({avg.marksEntered}/3 entered)
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="number"
                          min={0}
                          max={component.conductedMarks}
                          value={draft.conduct}
                          onChange={e => setDrafts(prev => ({ ...prev, [key]: { ...draft, conduct: e.target.value } }))}
                          placeholder={`0–${component.conductedMarks}`}
                          className="w-full sm:w-28 px-3 py-2 rounded-lg border border-border bg-background text-text text-sm"
                        />
                        <input
                          type="text"
                          maxLength={1000}
                          value={draft.comments}
                          onChange={e => setDrafts(prev => ({ ...prev, [key]: { ...draft, comments: e.target.value } }))}
                          placeholder="Comments (optional)"
                          className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-text text-sm"
                        />
                        <Button
                          size="sm"
                          onClick={() => save(student._id, component)}
                          disabled={savingKey === key}
                        >
                          {savingKey === key ? 'Saving…' : 'Save'}
                        </Button>
                      </div>

                      {others.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {others.map((m, i) => (
                            <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-background border border-border/60 text-textSecondary">
                              {panelistName(m)}: <b className="text-text">{m.conduct}</b>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
