import { useTrackHealth } from '../../hooks/api/useTrackHealth';
import { TrackCard } from './trackCard/TrackCard';
import { FacultyActionCards } from './FacultyActionCards';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import type { FacultyDashboardData } from '../../hooks/api/useFacultyDashboard';

interface FacultyDashboardProps {
    data: FacultyDashboardData | null;
}

/**
 * Faculty home — the shared track card scoped to this faculty's own work,
 * above their personal worklist. The four summary tiles that used to sit on
 * top are gone: they restated what the sections below already say.
 */
export function FacultyDashboard({ data }: FacultyDashboardProps) {
    // Plain faculty are pinned to 'me' server-side regardless of what is asked.
    const trackHealth = useTrackHealth(true, 'me');

    if (!data) return null;

    return (
        <div className="space-y-8 pb-4 animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
            {trackHealth.isLoading
                ? <SkeletonStatRow count={2} />
                : <TrackCard data={trackHealth.data ?? null} scope="me" />}

            <FacultyActionCards data={data} />
        </div>
    );
}
