import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, RotateCw, Users } from 'lucide-react';
import { api } from '../../utils/api';
import { Button } from '../../components/ui/Button';

/**
 * P6 — the student's external evaluation assignment on the home page.
 * The backend returns null until the coordinator/admin publishes the panels,
 * so before publish this card renders nothing at all — that's the 'empty'
 * state below, distinct from 'error' (a failed fetch used to be swallowed
 * identically to 'empty', silently hiding a real assignment from a student
 * whose panel *was* published).
 */

type Status = 'loading' | 'ready' | 'empty' | 'error';

interface StudentPanelView {
  project?: { title?: string; projectId?: string };
  panelNumber: number;
  panelists: Array<{ _id: string; name?: string; designation?: string; department?: string; cabinLocation?: string }>;
  date: string;
  slot: 'forenoon' | 'afternoon';
}

export function StudentPanelCard() {
  const [status, setStatus] = useState<Status>('loading');
  const [view, setView] = useState<StudentPanelView | null>(null);

  const load = useCallback(() => {
    setStatus('loading');
    api.get<StudentPanelView | null>('/panels/my-assignment')
      .then(res => {
        if (!res.success) { setStatus('error'); return; }
        setView(res.data ?? null);
        setStatus(res.data ? 'ready' : 'empty');
      })
      .catch(() => setStatus('error'));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (status === 'loading' || status === 'empty') return null;

  if (status === 'error') {
    return (
      <div className="p-4 rounded-xl border border-dashed border-border bg-surface flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-textSecondary">Couldn't check your external evaluation panel assignment.</p>
        <Button variant="ghost" size="sm" onClick={load} className="gap-1.5 shrink-0">
          <RotateCw className="w-3.5 h-3.5" /> Retry
        </Button>
      </div>
    );
  }

  const dateLabel = new Date(view!.date).toLocaleDateString('en-US', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  return (
    <div className="p-6 rounded-xl border border-primary/20 bg-primary/5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold text-text flex items-center gap-2">
          <Users className="w-5 h-5 text-primary" />
          External Evaluation — Panel {view!.panelNumber}
        </h3>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-semibold self-start sm:self-auto">
          <CalendarDays className="w-4 h-4" />
          {dateLabel} · {view!.slot === 'forenoon' ? 'Forenoon' : 'Afternoon'}
        </span>
      </div>

      {view!.project?.title && (
        <p className="text-sm text-textSecondary mb-4">
          Project: <b>{view!.project.title}</b>
          {view!.project.projectId && <span className="font-mono text-xs ml-2 text-muted-foreground">{view!.project.projectId}</span>}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {view!.panelists.map(p => (
          <div key={p._id} className="p-3 rounded-lg bg-surface border border-primary/15">
            <p className="text-sm font-medium text-text">{p.name}</p>
            <p className="text-xs text-textSecondary">
              {[p.designation, p.department].filter(Boolean).join(' · ')}
            </p>
            {p.cabinLocation && (
              <p className="text-xs text-muted-foreground mt-1">Cabin: {p.cabinLocation}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
