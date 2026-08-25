import { useState } from 'react';
import { GraduationCap, Video, ChevronDown, ChevronUp, CalendarClock } from 'lucide-react';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Badge } from '../../../components/ui/Badge';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { TrackDomCard } from '../studentHome/TrackDomCard';
import { TrackPathTimeline } from '../studentHome/TrackPathTimeline';
import { TrackPickerSelect } from '../studentHome/TrackPickerSelect';
import { PhaseBlock } from './PhaseBlock';
import { ScopeToggle } from './ScopeToggle';
import type { TrackHealthData, TrackHealthScope } from '../../../hooks/api/useTrackHealth';

interface TrackCardProps {
    data: TrackHealthData | null;
    /** Rendered only when a toggle is offered (coordinator). */
    scope: TrackHealthScope;
    onScopeChange?: (scope: TrackHealthScope) => void;
}

/**
 * The shared Home card — track picker, term timeline, mark distribution, the
 * current phase block, and meeting health. Used by global admin, institute
 * admin, coordinator and faculty; only the scope differs.
 */
export function TrackCard({ data, scope, onScopeChange }: TrackCardProps) {
    const tracks = data?.tracks ?? [];
    const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
    const [showStale, setShowStale] = useState(false);

    const activeTrackId = selectedTrackId && tracks.some(t => t.trackId === selectedTrackId)
        ? selectedTrackId
        : tracks[0]?.trackId ?? null;
    const track = tracks.find(t => t.trackId === activeTrackId) ?? null;

    if (tracks.length === 0) {
        return (
            <DashedEmptyRegion
                size="lg"
                icon={GraduationCap}
                title="No active tracks yet"
                description="Finalize a track for this term and its timeline, mark distribution and progress will show up here."
            />
        );
    }
    if (!track) return null;

    const { meetings } = track;

    return (
        <section className="overflow-hidden rounded-lg border border-border bg-surface">
            <div
                className="border-b border-border px-5 py-5 sm:px-6"
                style={{
                    background: 'linear-gradient(180deg, color-mix(in oklch, var(--primary) 4%, var(--surface)) 0%, var(--surface) 100%)',
                }}
            >
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <h2 className="font-heading text-xl font-bold tracking-tight text-text sm:text-2xl">
                            {track.trackLabel || track.trackCode || 'Track'}
                        </h2>
                        <p className="mt-1 text-sm text-textSecondary">
                            {meetings.totalUnits} project{meetings.totalUnits === 1 ? '' : 's'}
                            {scope === 'me' ? ' you supervise' : ' running'}
                        </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                        {onScopeChange && <ScopeToggle scope={scope} onChange={onScopeChange} />}
                        {tracks.length > 1 && (
                            <TrackPickerSelect
                                options={tracks.map(t => ({
                                    value: t.trackId,
                                    label: t.trackLabel || t.trackCode || 'Track',
                                }))}
                                value={activeTrackId ?? ''}
                                onValueChange={(id) => {
                                    setSelectedTrackId(id);
                                    setShowStale(false);
                                }}
                            />
                        )}
                    </div>
                </div>

                <div className="mt-5">
                    <TrackPathTimeline windows={track.windows} dom={track.dom} />
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 p-5 sm:p-6 md:grid-cols-2 md:items-stretch">
                {track.phase ? (
                    <PhaseBlock phase={track.phase} scope={scope} />
                ) : (
                    <DashedEmptyRegion
                        icon={CalendarClock}
                        title="Nothing scheduled yet"
                        description="Once the first window opens on this track, its progress appears here."
                    />
                )}

                {/* Meetings sit alongside whatever phase is current — they aren't a
                    window, so they never compete for the phase slot. */}
                <SurfaceCard static className="flex h-full flex-col p-5 sm:p-6">
                    <div className="mb-4 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <Video className="h-4 w-4" />
                            </div>
                            <div>
                                <h3 className="text-sm font-semibold text-text">Meetings</h3>
                                <p className="text-xs text-textSecondary">Supervision cadence</p>
                            </div>
                        </div>
                        {meetings.staleCount > 0 && (
                            <Badge variant="warning" size="sm">
                                {meetings.staleCount} overdue
                            </Badge>
                        )}
                    </div>

                    <div className="flex items-baseline justify-between">
                        <div>
                            <span className="font-heading text-2xl font-bold tabular-nums text-text">
                                {meetings.avgPerUnit}
                            </span>
                            <p className="mt-1 text-xs text-textSecondary">average meetings per project</p>
                        </div>
                        {meetings.staleCount > 0 && (
                            <button
                                type="button"
                                onClick={() => setShowStale(v => !v)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                                {showStale ? 'Hide' : 'See which'}
                                {showStale ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            </button>
                        )}
                    </div>

                    {showStale && (
                        <div className="mt-3 border-t border-border pt-3">
                            <p className="mb-2 text-xs text-textSecondary">
                                No meeting logged in the last three weeks:
                            </p>
                            <ul className="space-y-1">
                                {meetings.staleUnitNames.map(name => (
                                    <li key={name} className="text-sm text-text">{name}</li>
                                ))}
                                {meetings.staleUnitNamesTruncated && (
                                    <li className="text-xs text-textSecondary">and more…</li>
                                )}
                            </ul>
                        </div>
                    )}
                </SurfaceCard>
            </div>

            <div className="border-t border-border p-5 sm:p-6">
                <TrackDomCard dom={track.dom} />
            </div>
        </section>
    );
}
