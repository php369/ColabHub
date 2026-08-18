import { useStats } from '../coordinator/ControlPanel/hooks/useStats';
import { StatsCards } from '../coordinator/ControlPanel/components/Dashboard/StatsCards';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { RotateCw } from 'lucide-react';

/**
 * M3: institute-admin's own Home — institute-scoped stats, reusing the exact
 * StatsCards pattern AdminDashboard.tsx uses (docs/plan/MONETIZATION_PLAN.md
 * M3 explicitly calls for this reuse). `/control/stats` already resolves to
 * the caller's own instituteId for any non-'admin' role (M1), so this needs
 * no institute-admin-specific query param — unlike AdminDashboard, there's no
 * InstituteFleetSection: that's the global admin's cross-institute view
 * (GD8), and an institute-admin only ever has the one institute.
 */
export function InstituteAdminDashboard() {
    const { stats, statsLoading, statsError, fetchStats } = useStats();

    if (statsLoading) {
        return <SkeletonStatRow count={4} />;
    }

    if (statsError) {
        return (
            <EmptyState
                variant="error"
                title="Couldn't load statistics"
                description="We couldn't reach the data server."
                action={
                    <Button onClick={() => fetchStats()} className="gap-2">
                        <RotateCw className="w-4 h-4" /> Retry
                    </Button>
                }
            />
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <StatsCards stats={stats} />
        </div>
    );
}
