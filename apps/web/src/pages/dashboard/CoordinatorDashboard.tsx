import { useStats } from '../coordinator/ControlPanel/hooks/useStats';
import { StatsCards } from '../coordinator/ControlPanel/components/Dashboard/StatsCards';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { RotateCw } from 'lucide-react';

export function CoordinatorDashboard() {
    const { stats, statsLoading, statsError, fetchStats } = useStats();

    // First-ever load only: a shaped skeleton instead of the old
    // "Failed to load statistics" frame flashing before the fetch even
    // started (O4). O2: a failed fetch is a distinct state from "no data yet."
    if (statsLoading) {
        return <SkeletonStatRow count={4} />;
    }

    if (statsError) {
        return (
            <EmptyState
                variant="error"
                title="Couldn't load statistics"
                description="We couldn't reach the server. Check your connection and try again."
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
