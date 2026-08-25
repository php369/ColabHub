import { useState } from 'react';
import { RotateCw } from 'lucide-react';
import { useTrackHealth, type TrackHealthScope } from '../../hooks/api/useTrackHealth';
import { useFacultyDashboard } from '../../hooks/api/useFacultyDashboard';
import { TrackCard } from './trackCard/TrackCard';
import { FacultyActionCards } from './FacultyActionCards';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';

/**
 * Coordinator home — the same institute-wide track card institute admins see,
 * plus a toggle down to their own faculty work, and the faculty worklist
 * underneath. `isCoordinator` is a flat institute-wide flag with no per-track
 * assignment, so the oversight view is genuinely institute-wide; the toggle
 * exists because a coordinator is also a supervising faculty member.
 */
export function CoordinatorDashboard() {
    const [scope, setScope] = useState<TrackHealthScope>('total');
    const { data, isLoading, isError, refetch } = useTrackHealth(true, scope);
    const facultyQuery = useFacultyDashboard(true);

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
        <div className="space-y-8 animate-in fade-in duration-500">
            <TrackCard data={data ?? null} scope={scope} onScopeChange={setScope} />
            {facultyQuery.data && <FacultyActionCards data={facultyQuery.data} />}
        </div>
    );
}
