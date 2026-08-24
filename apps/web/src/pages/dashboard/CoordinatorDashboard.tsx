import { useInstituteTrackHealth } from '../../hooks/api/useInstituteTrackHealth';
import { TrackHealthRollup } from './TrackHealthRollup';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { RotateCw } from 'lucide-react';

/**
 * Coordinator's Home shares the exact same institute-wide Track Health
 * Rollup as institute-admin — `isCoordinator` is a flat, institute-wide flag
 * with no per-track assignment anywhere in the schema, so there's no
 * narrower "tracks this coordinator runs" scope to show instead.
 */
export function CoordinatorDashboard() {
    const { data, isLoading, isError, refetch } = useInstituteTrackHealth(true);

    if (isLoading) {
        return <SkeletonStatRow count={4} />;
    }

    if (isError) {
        return (
            <EmptyState
                variant="error"
                title="Couldn't load track health"
                description="We couldn't reach the server. Check your connection and try again."
                action={
                    <Button onClick={() => refetch()} className="gap-2">
                        <RotateCw className="w-4 h-4" /> Retry
                    </Button>
                }
            />
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <TrackHealthRollup data={data ?? null} />
        </div>
    );
}
