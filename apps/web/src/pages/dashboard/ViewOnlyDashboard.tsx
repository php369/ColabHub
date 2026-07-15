import { useEffect, useState } from 'react';
import { Users, Briefcase, UsersRound, CalendarClock, GraduationCap, Eye } from 'lucide-react';
import { api } from '../../utils/api';
import { AnalyticsPage } from '../coordinator/ControlPanel/AnalyticsPage';

/**
 * Institute-wide read-only dashboard (D11, P8) — deans/HODs. One shared
 * design, zero write ability (enforced server-side, verified by
 * __tests__/p8/viewOnlyGuard.test.ts). Overview stat cards from the new
 * /view-only/overview endpoint, plus the same per-track analytics
 * coordinators see (AnalyticsPage is reused as-is — it never renders a
 * mutating control, and its backend routes now allow the view-only role).
 */

interface Overview {
  users: { total: number; byRole: Record<string, number> };
  projects: { total: number; byStatus: Record<string, number> };
  groups: { total: number };
  activeWindows: number;
  activeTerm: { termId: string; academicYear: string; name: string; tracks: Array<{ trackId: string; label: string }> } | null;
  evaluations: { total: number; published: number };
}

function StatCard({ icon: Icon, label, value, sub }: { icon: any; label: string; value: number | string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 flex items-center gap-4">
      <div className="p-3 rounded-xl bg-slate-100">
        <Icon className="w-6 h-6 text-slate-600" />
      </div>
      <div>
        <div className="text-2xl font-black text-slate-800">{value}</div>
        <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</div>
        {sub && <div className="text-xs text-slate-400 mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

export function ViewOnlyDashboard() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<Overview>('/view-only/overview')
      .then((res) => setOverview(res.data ?? null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex items-center gap-2 text-slate-500 text-sm">
        <Eye className="w-4 h-4" /> Institute-wide read-only view — nothing on this page can be edited.
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5 h-24 animate-pulse" />
          ))}
        </div>
      ) : overview ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatCard icon={Users} label="Total Users" value={overview.users.total}
            sub={Object.entries(overview.users.byRole).map(([r, c]) => `${c} ${r}`).join(', ')} />
          <StatCard icon={Briefcase} label="Projects" value={overview.projects.total} />
          <StatCard icon={UsersRound} label="Groups" value={overview.groups.total} />
          <StatCard icon={CalendarClock} label="Active Windows" value={overview.activeWindows} />
          <StatCard icon={GraduationCap} label="Evaluations Published" value={`${overview.evaluations.published}/${overview.evaluations.total}`} />
        </div>
      ) : (
        <p className="text-slate-400 text-sm">Failed to load institute overview.</p>
      )}

      {overview?.activeTerm ? (
        <div>
          <h2 className="text-lg font-bold text-slate-700 mb-3">
            {overview.activeTerm.academicYear} {overview.activeTerm.name} — Performance & Marks
          </h2>
          <AnalyticsPage />
        </div>
      ) : (
        <p className="text-slate-400 text-sm">No active term to show track analytics for.</p>
      )}
    </div>
  );
}
