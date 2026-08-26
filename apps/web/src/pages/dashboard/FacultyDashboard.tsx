import { RotateCw } from 'lucide-react';
import { useTrackHealth } from '../../hooks/api/useTrackHealth';
import { TrackCard } from './trackCard/TrackCard';
import { FacultyActionCards } from './FacultyActionCards';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { FacultyHomeSkeleton, TrackCardSkeleton } from './homeSkeletons';
import type { FacultyDashboardData } from '../../hooks/api/useFacultyDashboard';

interface FacultyDashboardProps {
    data: FacultyDashboardData | null;
}

/**
 * Faculty home — track card scoped to this faculty's work, above their worklist.
 */
export function FacultyDashboard({ data }: FacultyDashboardProps) {
    const trackHealth = useTrackHealth(true, 'me');

    if (!data) return null;

    return (
        <div className="space-y-8 pb-4 animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
            {trackHealth.isLoading && !trackHealth.data
                ? <TrackCardSkeleton />
                : trackHealth.isError
                    ? (
                        <EmptyState
                            variant="error"
                            size="sm"
                            title="Couldn't load track overview"
                            description="Your worklist below is still available."
                            action={
                                <Button variant="secondary" size="sm" onClick={() => trackHealth.refetch()} className="gap-2">
                                    <RotateCw className="h-3.5 w-3.5" /> Retry
                                </Button>
                            }
                        />
                    )
                    : <TrackCard data={trackHealth.data ?? null} scope="me" />}

            <FacultyActionCards data={data} />
        </div>
    );
}
