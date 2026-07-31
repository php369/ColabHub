import { Users, Briefcase, UsersRound, CalendarClock, GraduationCap, Eye, RotateCw } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { AnalyticsPage } from '../coordinator/ControlPanel/AnalyticsPage';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';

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

function StatCard({ icon: Icon, label, value, sub, iconClass = 'bg-chart-1/10 text-chart-1' }: { icon: any; label: string; value: number | string; sub?: string; iconClass?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5 flex items-center gap-4 shadow-sm">
      <div className={`p-3 rounded-xl ${iconClass}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div>
        <div className="text-2xl font-black text-text">{value}</div>
        <div className="text-xs font-bold text-textSecondary uppercase tracking-wider">{label}</div>
        {sub && <div className="text-xs text-textSecondary mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

export function ViewOnlyDashboard() {
  const overviewQuery = useApiQuery<Overview>(
    queryKeys.viewOnly.overview(),
    () => api.get<Overview>('/view-only/overview'),
    { staleTime: staleTimes.standard }
  );
  const overview = overviewQuery.data ?? null;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex items-center gap-2 text-textSecondary text-sm">
        <Eye className="w-4 h-4" /> Institute-wide read-only view — nothing on this page can be edited.
      </div>

      {overviewQuery.isLoading ? (
        <SkeletonStatRow count={5} className="md:grid-cols-3 lg:grid-cols-5" />
      ) : overviewQuery.isError ? (
        // O2: a failed fetch is a distinct state from "no data yet" — this
        // used to be indistinguishable from `overview` simply being null.
        <EmptyState
          variant="error"
          title="Couldn't load the institute overview"
          description="Something went wrong while fetching institute-wide stats."
          action={
            <Button onClick={() => overviewQuery.refetch()} className="gap-2">
              <RotateCw className="w-4 h-4" /> Retry
            </Button>
          }
        />
      ) : overview ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatCard icon={Users} label="Total Users" value={overview.users.total}
            sub={Object.entries(overview.users.byRole).map(([r, c]) => `${c} ${r}`).join(', ')}
            iconClass="bg-chart-1/10 text-chart-1" />
          <StatCard icon={Briefcase} label="Projects" value={overview.projects.total} iconClass="bg-chart-4/10 text-chart-4" />
          <StatCard icon={UsersRound} label="Groups" value={overview.groups.total} iconClass="bg-chart-2/10 text-chart-2" />
          <StatCard icon={CalendarClock} label="Active Windows" value={overview.activeWindows} iconClass="bg-chart-3/10 text-chart-3" />
          <StatCard icon={GraduationCap} label="Evaluations Published" value={`${overview.evaluations.published}/${overview.evaluations.total}`} iconClass="bg-chart-5/10 text-chart-5" />
        </div>
      ) : null}

      {overview?.activeTerm ? (
        <div>
          <h2 className="text-lg font-semibold text-text mb-3">
            {overview.activeTerm.academicYear} {overview.activeTerm.name} — Performance & Marks
          </h2>
          <AnalyticsPage embedded />
        </div>
      ) : overviewQuery.isSuccess ? (
        <EmptyState
          variant="not-yet-open"
          title="No active term"
          description="There's no active term to show track analytics for yet."
        />
      ) : null}
    </div>
  );
}
