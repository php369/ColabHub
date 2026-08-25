import { cn } from '../../../utils/cn';
import type { TrackHealthScope } from '../../../hooks/api/useTrackHealth';

/**
 * Coordinator-only switch between institute-wide oversight and their own
 * faculty work — a coordinator is a faculty member with extra privilege, so
 * both views are legitimately theirs.
 */
export function ScopeToggle({
    scope,
    onChange,
}: {
    scope: TrackHealthScope;
    onChange: (scope: TrackHealthScope) => void;
}) {
    return (
        <div
            role="group"
            aria-label="Data scope"
            className="inline-flex shrink-0 items-center rounded-lg border border-border bg-surface p-0.5"
        >
            {(['total', 'me'] as const).map(value => (
                <button
                    key={value}
                    type="button"
                    onClick={() => onChange(value)}
                    aria-pressed={scope === value}
                    className={cn(
                        'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                        scope === value
                            ? 'bg-primary/10 text-primary'
                            : 'text-textSecondary hover:text-text'
                    )}
                >
                    {value === 'total' ? 'Everyone' : 'Just me'}
                </button>
            ))}
        </div>
    );
}
