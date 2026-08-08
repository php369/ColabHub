import { Users, Briefcase, UsersRound, CalendarClock, GraduationCap, RotateCw, BarChart3, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../utils/api';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';

/**
 * Institute-wide read-only overview (D11, P8) — deans/HODs. Zero write
 * ability (enforced server-side, verified by __tests__/p8/viewOnlyGuard.test.ts).
 * G11: this is now the "Home" page of a 4-page section (GD10) — stat cards
 * plus links out to the 3 dedicated analytics pages (student/faculty
 * performance, mark distribution), which used to be crammed in here as one
 * embedded AnalyticsPage instance.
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
      <div className={`p-3 rounded-xl flex-shrink-0 ${iconClass}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div className="min-w-0">
        <div className="text-2xl font-black text-text">{value}</div>
        <div className="text-xs font-bold text-textSecondary uppercase tracking-wider">{label}</div>
        {sub && <div className="text-xs text-textSecondary mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

const ANALYTICS_LINKS = [
  { label: 'Student Performance', description: 'Per-student meetings, MoM uploads, and totals.', path: '/dashboard/view-only/students', icon: GraduationCap },
  { label: 'Faculty Performance', description: 'Per-faculty load, meeting completion, grading progress.', path: '/dashboard/view-only/faculty', icon: Users },
  { label: 'Mark Distribution', description: 'Score distribution and term-over-term comparison.', path: '/dashboard/view-only/marks', icon: BarChart3 },
];

export function ViewOnlyDashboard() {
  const overviewQuery = useApiQuery<Overview>(
    queryKeys.viewOnly.overview(),
    () => api.get<Overview>('/view-only/overview'),
    { staleTime: staleTimes.standard }
  );
  const overview = overviewQuery.data ?? null;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {overviewQuery.isLoading ? (
        <SkeletonStatRow count={5} className="md:grid-cols-3 xl:grid-cols-5" />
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
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
          <StatCard icon={Users} label="Total Users" value={overview.users.total}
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
            {overview.activeTerm.academicYear} {overview.activeTerm.name} — Analytics
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {ANALYTICS_LINKS.map(({ label, description, path, icon: Icon }) => (
              <Link
                key={path}
                to={path}
                className="group rounded-2xl border border-border bg-surface p-5 shadow-sm hover:border-primary/40 transition-colors flex flex-col gap-3"
              >
                <div className="p-2.5 rounded-xl bg-chart-1/10 text-chart-1 w-fit">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-bold text-text">
                    {label}
                    <ArrowRight className="w-3.5 h-3.5 text-textSecondary group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-textSecondary mt-1">{description}</p>
                </div>
              </Link>
            ))}
          </div>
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
