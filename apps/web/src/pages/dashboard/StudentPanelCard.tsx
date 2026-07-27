import { useEffect, useState } from 'react';
import { CalendarDays, Users } from 'lucide-react';
import { api } from '../../utils/api';

/**
 * P6 — the student's external evaluation assignment on the home page.
 * The backend returns null until the coordinator/admin publishes the panels,
 * so before publish this card renders nothing at all.
 */

interface StudentPanelView {
  project?: { title?: string; projectId?: string };
  panelNumber: number;
  panelists: Array<{ _id: string; name?: string; designation?: string; department?: string; cabinLocation?: string }>;
  date: string;
  slot: 'forenoon' | 'afternoon';
}

export function StudentPanelCard() {
  const [view, setView] = useState<StudentPanelView | null>(null);

  useEffect(() => {
    api.get<StudentPanelView | null>('/panels/my-assignment')
      .then(res => { if (res.success) setView(res.data ?? null); })
      .catch(() => undefined); // silent — nothing to show is the default state
  }, []);

  if (!view) return null;

  const dateLabel = new Date(view.date).toLocaleDateString('en-US', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  return (
    <div className="p-6 rounded-xl border border-secondary/20 bg-secondary/5 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold text-text flex items-center gap-2">
          <Users className="w-5 h-5 text-secondary" />
          External Evaluation — Panel {view.panelNumber}
        </h3>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary/10 text-secondary text-sm font-semibold self-start sm:self-auto">
          <CalendarDays className="w-4 h-4" />
          {dateLabel} · {view.slot === 'forenoon' ? 'Forenoon' : 'Afternoon'}
        </span>
      </div>

      {view.project?.title && (
        <p className="text-sm text-textSecondary mb-4">
          Project: <b>{view.project.title}</b>
          {view.project.projectId && <span className="font-mono text-xs ml-2 text-muted-foreground">{view.project.projectId}</span>}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {view.panelists.map(p => (
          <div key={p._id} className="p-3 rounded-lg bg-surface border border-secondary/15">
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
