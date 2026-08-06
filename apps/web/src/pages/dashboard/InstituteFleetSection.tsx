import { useNavigate } from 'react-router-dom';
import { Building2, Users, CalendarRange, TrendingUp, ChevronRight } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { Skeleton } from '../../components/ui/skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { useInstituteFleetStats, InstituteFleetStat } from '../../hooks/useInstituteFleetStats';

const STATUS_VARIANT: Record<InstituteFleetStat['status'], 'default' | 'success' | 'warning' | 'error'> = {
  pending: 'warning',
  approved: 'success',
  active: 'success',
  rejected: 'error',
  suspended: 'default',
};

/**
 * G6: admin-only cross-institute breakdown — `<StatsCards>` above this stays
 * a single system-wide total (unchanged), which stops being distinguishable
 * once a second institute exists. This is the "which institute is which"
 * view that was missing.
 */
export function InstituteFleetSection() {
  const navigate = useNavigate();
  const { stats, loading, error } = useInstituteFleetStats();

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (error) return null;

  if (stats.length === 0) {
    return (
      <EmptyState
        variant="empty"
        size="sm"
        title="No institutes yet"
        description="Generate an enrolment link to bring the first institute onto the platform."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-textSecondary uppercase tracking-wide">Institute fleet</h2>
        <button
          onClick={() => navigate('/dashboard/admin/institutes')}
          className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1"
        >
          Manage institutes <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((institute) => (
          <GlassCard key={institute.instituteId} className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 rounded-lg bg-surfaceAlt shrink-0">
                  <Building2 className="w-4 h-4 text-textSecondary" />
                </div>
                <p className="font-medium text-text truncate">{institute.name}</p>
              </div>
              <Badge variant={STATUS_VARIANT[institute.status]} size="sm" className="shrink-0">{institute.status}</Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="flex items-center justify-center gap-1 text-text font-semibold">
                  <Users className="w-3.5 h-3.5 text-textSecondary" />
                  {institute.userCount}
                </div>
                <p className="text-[11px] text-textSecondary mt-0.5">Users</p>
              </div>
              <div>
                <div className="flex items-center justify-center gap-1 text-text font-semibold">
                  <CalendarRange className="w-3.5 h-3.5 text-textSecondary" />
                  {institute.activeTermCount}
                </div>
                <p className="text-[11px] text-textSecondary mt-0.5">Active terms</p>
              </div>
              <div>
                <div className="flex items-center justify-center gap-1 text-text font-semibold">
                  <TrendingUp className="w-3.5 h-3.5 text-textSecondary" />
                  {institute.recentSignups}
                </div>
                <p className="text-[11px] text-textSecondary mt-0.5">New (7d)</p>
              </div>
            </div>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
