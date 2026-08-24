import { useState } from 'react';
import {
    GraduationCap, Users, FileCheck2, UploadCloud, ClipboardCheck, Video,
    ChevronDown, ChevronUp, CheckCircle2,
} from 'lucide-react';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Progress } from '../../components/ui/Progress';
import { Badge } from '../../components/ui/Badge';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import { Reveal } from '../../components/ui/Reveal';
import { TrackDomCard } from './studentHome/TrackDomCard';
import { TrackPathTimeline } from './studentHome/TrackPathTimeline';
import { TrackPickerSelect } from './studentHome/TrackPickerSelect';
import type { InstituteTrackHealthData } from '../../hooks/api/useInstituteTrackHealth';

interface TrackHealthRollupProps {
    data: InstituteTrackHealthData | null;
}

/**
 * Institute-wide, per-active-track lifecycle rollup — shared by institute-admin
 * and coordinator Home (both have identical institute-wide scope; there is no
 * per-track coordinator assignment in the data model). Purely data-driven, no
 * role awareness — the billing widget and recent-activity line are composed
 * by the institute-admin page around this component, not inside it.
 */
export function TrackHealthRollup({ data }: TrackHealthRollupProps) {
    const tracks = data?.tracks ?? [];
    const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
    const [showProposalNames, setShowProposalNames] = useState(false);
    const [showStaleUnits, setShowStaleUnits] = useState(false);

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
                description="Finalize a track for this term and its proposal, application, submission, evaluation and meeting activity will show up here."
            />
        );
    }
    if (!track) return null;

    const applicationTotal = track.application.pending + track.application.approved + track.application.rejected;

    return (
        <div className="space-y-6">
            <div className="overflow-hidden rounded-lg border border-border bg-surface">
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
                                {track.meetings.totalUnits} accepted application{track.meetings.totalUnits === 1 ? '' : 's'}
                            </p>
                        </div>
                        {tracks.length > 1 && (
                            <TrackPickerSelect
                                options={tracks.map(t => ({ value: t.trackId, label: t.trackLabel || t.trackCode || 'Track' }))}
                                value={activeTrackId ?? ''}
                                onValueChange={(id) => {
                                    setSelectedTrackId(id);
                                    setShowProposalNames(false);
                                    setShowStaleUnits(false);
                                }}
                            />
                        )}
                    </div>
                    <div className="mt-5">
                        <TrackPathTimeline windows={track.windows} dom={track.dom} />
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4 p-5 sm:p-6 md:grid-cols-2 md:items-stretch">
                    <TrackDomCard dom={track.dom} />

                    {/* Proposal phase */}
                    <SurfaceCard static className="flex h-full flex-col">
                        <div className="mb-4 flex items-center gap-2">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <Users className="h-4 w-4" />
                            </div>
                            <div>
                                <h3 className="text-sm font-semibold text-text">Proposals</h3>
                                <p className="text-xs text-textSecondary">Faculty who have listed a project so far</p>
                            </div>
                        </div>
                        <div className="flex items-center justify-between">
                            <span className="font-heading text-3xl font-bold tabular-nums text-text">{track.proposal.facultyCount}</span>
                            {track.proposal.facultyCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setShowProposalNames(v => !v)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                >
                                    {showProposalNames ? 'Hide' : 'View faculty'}
                                    {showProposalNames ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                </button>
                            )}
                        </div>
                        {showProposalNames && (
                            <ul className="mt-3 space-y-1 border-t border-border pt-3">
                                {track.proposal.facultyNames.map(name => (
                                    <li key={name} className="text-sm text-text">{name}</li>
                                ))}
                                {track.proposal.facultyNamesTruncated && (
                                    <li className="text-xs text-textSecondary">and more…</li>
                                )}
                            </ul>
                        )}
                    </SurfaceCard>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Application phase */}
                <Reveal>
                    <SurfaceCard static className="flex h-full flex-col p-5 sm:p-6">
                        <div className="mb-4 flex items-center gap-2">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <FileCheck2 className="h-4 w-4" />
                            </div>
                            <h3 className="text-sm font-semibold text-text">Applications</h3>
                        </div>
                        {applicationTotal === 0 ? (
                            <p className="text-sm text-textSecondary">No applications yet.</p>
                        ) : (
                            <div className="grid grid-cols-3 gap-3 text-center">
                                <div>
                                    <p className="font-heading text-xl font-bold tabular-nums text-text">{track.application.pending}</p>
                                    <p className="text-[11px] text-textSecondary">Pending</p>
                                </div>
                                <div>
                                    <p className="font-heading text-xl font-bold tabular-nums text-success">{track.application.approved}</p>
                                    <p className="text-[11px] text-textSecondary">Accepted</p>
                                </div>
                                <div>
                                    <p className="font-heading text-xl font-bold tabular-nums text-textSecondary">{track.application.rejected}</p>
                                    <p className="text-[11px] text-textSecondary">Rejected</p>
                                </div>
                            </div>
                        )}
                    </SurfaceCard>
                </Reveal>

                {/* Meetings phase */}
                <Reveal delay={50}>
                    <SurfaceCard static className="flex h-full flex-col p-5 sm:p-6">
                        <div className="mb-4 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <Video className="h-4 w-4" />
                                </div>
                                <h3 className="text-sm font-semibold text-text">Meetings</h3>
                            </div>
                            {track.meetings.staleCount > 0 && <Badge variant="warning" size="sm">{track.meetings.staleCount} need a check-in</Badge>}
                        </div>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="font-heading text-xl font-bold tabular-nums text-text">{track.meetings.avgPerUnit}</p>
                                <p className="text-[11px] text-textSecondary">avg. per accepted application</p>
                            </div>
                            {track.meetings.staleCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setShowStaleUnits(v => !v)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                >
                                    {showStaleUnits ? 'Hide' : 'View'}
                                    {showStaleUnits ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                </button>
                            )}
                        </div>
                        {showStaleUnits && (
                            <ul className="mt-3 space-y-1 border-t border-border pt-3">
                                {track.meetings.staleUnitNames.map(name => (
                                    <li key={name} className="text-sm text-text">{name}</li>
                                ))}
                                {track.meetings.staleUnitNamesTruncated && (
                                    <li className="text-xs text-textSecondary">and more…</li>
                                )}
                            </ul>
                        )}
                    </SurfaceCard>
                </Reveal>

                {/* Submission phase */}
                <Reveal delay={100}>
                    <SurfaceCard static className="flex h-full flex-col p-5 sm:p-6">
                        <div className="mb-4 flex items-center gap-2">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <UploadCloud className="h-4 w-4" />
                            </div>
                            <h3 className="text-sm font-semibold text-text">Submissions</h3>
                        </div>
                        {track.submission.length === 0 ? (
                            <p className="text-sm text-textSecondary">No components configured.</p>
                        ) : (
                            <div className="space-y-3">
                                {track.submission.map(s => (
                                    <div key={s.componentKey}>
                                        <div className="mb-1 flex items-center justify-between text-xs">
                                            <span className="font-medium text-text">{s.componentName}</span>
                                            <span className="text-textSecondary">{s.submittedUnits} / {s.totalUnits} units</span>
                                        </div>
                                        <Progress value={s.submittedUnits} max={s.totalUnits || 1} variant={s.submittedUnits === s.totalUnits && s.totalUnits > 0 ? 'success' : 'default'} className="h-1.5" />
                                    </div>
                                ))}
                            </div>
                        )}
                    </SurfaceCard>
                </Reveal>

                {/* Evaluation phase */}
                <Reveal delay={150}>
                    <SurfaceCard static className="flex h-full flex-col p-5 sm:p-6">
                        <div className="mb-4 flex items-center gap-2">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <ClipboardCheck className="h-4 w-4" />
                            </div>
                            <h3 className="text-sm font-semibold text-text">Evaluations</h3>
                        </div>
                        {track.evaluation.components.length === 0 ? (
                            <p className="text-sm text-textSecondary">No internal components configured.</p>
                        ) : (
                            <div className="space-y-3">
                                {track.evaluation.components.map(e => (
                                    <div key={e.componentKey}>
                                        <div className="mb-1 flex items-center justify-between text-xs">
                                            <span className="font-medium text-text">{e.componentName}</span>
                                            <span className="text-textSecondary">{e.evaluatedStudents} / {e.totalStudents} students</span>
                                        </div>
                                        <Progress value={e.evaluatedStudents} max={e.totalStudents || 1} variant={e.evaluatedStudents === e.totalStudents && e.totalStudents > 0 ? 'success' : 'default'} className="h-1.5" />
                                    </div>
                                ))}
                                <div className="flex items-center gap-1.5 border-t border-border pt-2 text-xs text-textSecondary">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    {track.evaluation.published.count} of {track.evaluation.published.total} students' marks released
                                </div>
                            </div>
                        )}
                    </SurfaceCard>
                </Reveal>
            </div>
        </div>
    );
}
