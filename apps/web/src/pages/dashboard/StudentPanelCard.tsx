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
    <div className="p-6 rounded-xl border border-purple-200 dark:border-purple-900/50 bg-purple-50/50 dark:bg-purple-950/20 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Users className="w-5 h-5 text-purple-600 dark:text-purple-400" />
          External Evaluation — Panel {view.panelNumber}
        </h3>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-sm font-semibold self-start sm:self-auto">
          <CalendarDays className="w-4 h-4" />
          {dateLabel} · {view.slot === 'forenoon' ? 'Forenoon' : 'Afternoon'}
        </span>
      </div>

      {view.project?.title && (
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">
          Project: <b>{view.project.title}</b>
          {view.project.projectId && <span className="font-mono text-xs ml-2 text-slate-500">{view.project.projectId}</span>}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {view.panelists.map(p => (
          <div key={p._id} className="p-3 rounded-lg bg-white dark:bg-slate-900/60 border border-purple-100 dark:border-purple-900/40">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{p.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {[p.designation, p.department].filter(Boolean).join(' · ')}
            </p>
            {p.cabinLocation && (
              <p className="text-xs text-slate-400 mt-1">Cabin: {p.cabinLocation}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
