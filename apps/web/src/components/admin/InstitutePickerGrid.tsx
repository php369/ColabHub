import { Building2, ChevronRight } from 'lucide-react';
import { GlassCard } from '../ui/GlassCard';
import { Skeleton } from '../ui/skeleton';
import { EmptyState } from '../ui/EmptyState';
import { ActiveInstitute } from '../../hooks/useActiveInstitutes';

interface InstitutePickerGridProps {
  institutes: ActiveInstitute[];
  loading: boolean;
  onSelect: (instituteId: string) => void;
}

/**
 * Reusable "pick an institute to scope into" landing view — G4 is the first
 * consumer; G8/G10 wrap the same admin surfaces with this exact pattern per
 * GENERALIZATION_PLAN.md, so this stays presentational/generic rather than
 * living inside Term Plan.
 */
export function InstitutePickerGrid({ institutes, loading, onSelect }: InstitutePickerGridProps) {
  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  if (institutes.length === 0) {
    return (
      <EmptyState
        variant="empty"
        title="No active institutes yet"
        description="Approve an institute enrolment request first — see Institute Enrolments."
      />
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {institutes.map((institute) => (
        <GlassCard
          key={institute._id}
          className="p-4 flex items-center justify-between gap-3"
          onClick={() => onSelect(institute._id)}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-surfaceAlt shrink-0">
              <Building2 className="w-5 h-5 text-textSecondary" />
            </div>
            <div className="min-w-0">
              <p className="font-medium text-text truncate">{institute.name}</p>
              {institute.shortName && (
                <p className="text-xs text-textSecondary truncate">{institute.shortName}</p>
              )}
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-textSecondary shrink-0" />
        </GlassCard>
      ))}
    </div>
  );
}
