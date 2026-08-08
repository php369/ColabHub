import { Building2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { ActiveInstitute } from '../../hooks/useActiveInstitutes';

interface InstituteSelectProps {
  institutes: ActiveInstitute[];
  value: string | null;
  onChange: (id: string) => void;
  className?: string;
}

/**
 * Header-slot institute switcher for gated admin surfaces (Term Plan,
 * Eligibility Upload, Control Panel, Notification Rules) — replaces the old
 * "Switch institute" button that dropped back to a full-page picker grid.
 * No "All institutes" option (unlike Master Control's filter, GD8): these
 * pages always need exactly one institute to scope reads/writes to.
 */
export function InstituteSelect({ institutes, value, onChange, className }: InstituteSelectProps) {
  return (
    <Select value={value ?? undefined} onValueChange={onChange}>
      <SelectTrigger className={className ?? 'w-full sm:w-[220px] h-10 bg-surface'}>
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-4 h-4 text-textSecondary flex-shrink-0" />
          <SelectValue placeholder="Institute" />
        </div>
      </SelectTrigger>
      <SelectContent>
        {institutes.map((inst) => (
          <SelectItem key={inst._id} value={inst._id}>{inst.shortName || inst.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
