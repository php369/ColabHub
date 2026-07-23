import { cn } from '../../utils/cn';

interface AvatarProps {
  name?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-sm',
  lg: 'h-11 w-11 text-base',
};

/** Initials-in-circle avatar — formalizes the idiom already used ad hoc in Sidebar/StudentDashboard. */
export function Avatar({ name, size = 'md', className }: AvatarProps) {
  const initial = name?.trim()?.charAt(0)?.toUpperCase() || '?';
  return (
    <div
      title={name}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-primary/10 font-bold text-primary',
        SIZE_CLASSES[size],
        className
      )}
    >
      {initial}
    </div>
  );
}

/** Overlapping avatar stack for a group of people (e.g. internal-meeting attendees). */
export function AvatarGroup({ names, max = 4, size = 'sm' }: { names: string[]; max?: number; size?: AvatarProps['size'] }) {
  const shown = names.slice(0, max);
  const overflow = names.length - shown.length;
  return (
    <div className="flex -space-x-2">
      {shown.map((n, i) => (
        <Avatar key={i} name={n} size={size} className="ring-2 ring-white" />
      ))}
      {overflow > 0 && (
        <div className={cn('flex items-center justify-center rounded-full bg-slate-200 font-bold text-slate-600 ring-2 ring-white', SIZE_CLASSES[size ?? 'sm'])}>
          +{overflow}
        </div>
      )}
    </div>
  );
}
