import { cn } from '../../utils/cn';

export type MeetingTypeFilterValue = 'all' | 'internal' | 'faculty';

const OPTIONS: { key: MeetingTypeFilterValue; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'internal', label: 'Internal' },
  { key: 'faculty', label: 'Faculty' },
];

/**
 * Three-state segmented control (All / Internal / Faculty) for the student
 * Meetings page — a pill toggle styled like the existing TabsList (no black
 * border), scoped to the Active and History tabs where meeting volume can
 * actually get large enough to need filtering.
 */
export function MeetingTypeFilter({ value, onChange }: {
  value: MeetingTypeFilterValue;
  onChange: (value: MeetingTypeFilterValue) => void;
}) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-1">
      {OPTIONS.map(o => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          aria-pressed={value === o.key}
          className={cn(
            'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
            value === o.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
