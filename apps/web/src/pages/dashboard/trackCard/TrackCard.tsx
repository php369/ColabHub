import { useState } from 'react';
import { GraduationCap, CalendarClock } from 'lucide-react';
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
 * The shared Home card — track picker, term timeline, current phase block,
 * and mark distribution side by side.
 */
export function TrackCard({ data, scope, onScopeChange }: TrackCardProps) {
    const tracks = data?.tracks ?? [];
    const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);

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
    const hasDom = track.dom.components.length > 0;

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
                        <TrackPickerSelect
                            options={tracks.map(t => ({
                                value: t.trackId,
                                label: t.trackLabel || t.trackCode || 'Track',
                            }))}
                            value={activeTrackId ?? ''}
                            onValueChange={(id) => setSelectedTrackId(id)}
                        />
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

                {hasDom ? (
                    <TrackDomCard dom={track.dom} />
                ) : (
                    <DashedEmptyRegion
                        title="No mark distribution yet"
                        description="Assessment components appear here once the track DOM is configured."
                    />
                )}
            </div>
        </section>
    );
}
