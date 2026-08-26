import { RotateCw } from 'lucide-react';
import { useTrackHealth } from '../../hooks/api/useTrackHealth';
import { TrackCard } from './trackCard/TrackCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { TrackCardSkeleton } from './homeSkeletons';

/**
 * View-only home — institute-admin Track Card without billing/plan or
 * recent-activity cards. Analytics stay in the sidebar.
 */
export function ViewOnlyDashboard() {
  const { data, isLoading, isError, refetch } = useTrackHealth(true, 'total');

  if (isLoading && !data) {
    return <TrackCardSkeleton />;
  }

  if (isError && !data) {
    return (
      <EmptyState
        variant="error"
        title="Couldn't load track health"
        description="We couldn't reach the data server."
        action={
          <Button onClick={() => refetch()} className="gap-2">
            <RotateCw className="h-4 w-4" /> Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className="animate-in fade-in space-y-6 duration-500 motion-reduce:animate-none">
      <TrackCard data={data ?? null} scope="total" />
    </div>
  );
}
