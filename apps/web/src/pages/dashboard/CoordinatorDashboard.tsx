import { useState } from 'react';
import { RotateCw } from 'lucide-react';
import { useTrackHealth, type TrackHealthScope } from '../../hooks/api/useTrackHealth';
import { useFacultyDashboard } from '../../hooks/api/useFacultyDashboard';
import { TrackCard } from './trackCard/TrackCard';
import { FacultyActionCards } from './FacultyActionCards';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { CoordinatorHomeSkeleton, TrackCardSkeleton } from './homeSkeletons';

/**
 * Coordinator home — institute-wide track card with Me/Total toggle, plus
 * the faculty worklist underneath.
 */
export function CoordinatorDashboard() {
    const [scope, setScope] = useState<TrackHealthScope>('total');
    const { data, isLoading, isError, refetch } = useTrackHealth(true, scope);
    const facultyQuery = useFacultyDashboard(true);

    if (isLoading && !data) {
        return <CoordinatorHomeSkeleton />;
    }

    if (isError && !data) {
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
        <div className="space-y-8 animate-in fade-in duration-500 motion-reduce:animate-none">
            {isLoading
                ? <TrackCardSkeleton />
                : <TrackCard data={data ?? null} scope={scope} onScopeChange={setScope} />}

            {facultyQuery.isLoading && !facultyQuery.data
                ? null
                : facultyQuery.data
                    ? <FacultyActionCards data={facultyQuery.data} />
                    : facultyQuery.isError
                        ? (
                            <EmptyState
                                variant="error"
                                size="sm"
                                title="Couldn't load your worklist"
                                description="Your track overview loaded, but the personal queue didn't."
                                action={
                                    <Button variant="secondary" size="sm" onClick={() => facultyQuery.refetch()} className="gap-2">
                                        <RotateCw className="h-3.5 w-3.5" /> Retry
                                    </Button>
                                }
                            />
                        )
                        : null}
        </div>
    );
}
