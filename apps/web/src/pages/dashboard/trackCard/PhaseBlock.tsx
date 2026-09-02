import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
    ClipboardCheck, FileCheck2, UploadCloud, Users, ChevronDown, ChevronUp,
    AlertCircle, CheckCircle2, ArrowRight,
} from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Progress } from '../../../components/ui/Progress';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { ROUTES } from '../../../utils/constants';
import type { TrackHealthPhase, TrackHealthScope } from '../../../hooks/api/useTrackHealth';

/** Titles shown inline before the list rolls over to a "view all" link. */
const PROPOSAL_TITLES_SHOWN = 4;

const STATE_BADGE: Record<TrackHealthPhase['state'], { label: string; variant: 'success' | 'secondary' }> = {
    open: { label: 'Open now', variant: 'success' },
    upcoming: { label: 'Not started', variant: 'secondary' },
    closed: { label: 'Closed', variant: 'secondary' },
};

const PHASE_META: Record<TrackHealthPhase['kind'], { title: string; icon: typeof Users }> = {
    proposal: { title: 'Proposals', icon: Users },
    application: { title: 'Applications', icon: FileCheck2 },
    submission: { title: 'Submissions', icon: UploadCloud },
    assessment: { title: 'Evaluations', icon: ClipboardCheck },
};

/**
 * The one phase block on the track card — whatever window is open right now,
 * or the last one that closed. Content and wording change with scope: an admin
 * is reading oversight numbers, a faculty member is reading their own worklist.
 */
export function PhaseBlock({ phase, scope }: { phase: TrackHealthPhase; scope: TrackHealthScope }) {
    const [showNames, setShowNames] = useState(false);
    const meta = PHASE_META[phase.kind];
    const Icon = meta.icon;
    const badge = STATE_BADGE[phase.state];

    return (
        <SurfaceCard static className="flex h-full flex-col p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-4 w-4" />
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-text">
                            {meta.title}
                            {'componentName' in phase && (
                                <span className="text-textSecondary"> · {phase.componentName}</span>
                            )}
                        </h3>
                        <p className="text-xs text-textSecondary">
                            {phase.state === 'closed' ? 'Most recent phase' : 'Current phase'}
                        </p>
                    </div>
                </div>
                <Badge variant={badge.variant} size="sm">{badge.label}</Badge>
            </div>

            {phase.kind === 'proposal' && (
                <div>
                    {phase.actionNeeded ? (
                        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                            <p className="text-sm text-text">
                                You haven&apos;t listed a project yet — proposals are open now.
                            </p>
                        </div>
                    ) : scope === 'me' ? (
                        <>
                            <p className="text-xs text-textSecondary">
                                {phase.count} project{phase.count === 1 ? '' : 's'} you&apos;ve listed
                            </p>
                            {phase.names.length > 0 && (
                                <ul className="mt-2 space-y-1.5">
                                    {phase.names.slice(0, PROPOSAL_TITLES_SHOWN).map(title => (
                                        <li key={title} className="flex items-start gap-2 text-sm text-text">
                                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-textSecondary/60" />
                                            <span className="truncate">{title}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <Link
                                to={ROUTES.FACULTY_PROJECTS}
                                className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                                {phase.count > PROPOSAL_TITLES_SHOWN || phase.namesTruncated
                                    ? `View all ${phase.count}`
                                    : 'Open projects'}
                                <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                        </>
                    ) : (
                        <>
                            <div className="flex items-baseline justify-between">
                                <div>
                                    <span className="font-heading text-xl font-bold tabular-nums text-text">
                                        {phase.count}
                                    </span>
                                    <p className="mt-1 text-xs text-textSecondary">
                                        {`faculty ${phase.count === 1 ? 'has' : 'have'} listed a project`}
                                    </p>
                                </div>
                                {phase.count > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setShowNames(v => !v)}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                    >
                                        {showNames ? 'Hide' : 'See who'}
                                        {showNames ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                    </button>
                                )}
                            </div>
                            {showNames && (
                                <ul className="mt-3 space-y-1 border-t border-border pt-3">
                                    {phase.names.map(name => (
                                        <li key={name} className="text-sm text-text">{name}</li>
                                    ))}
                                    {phase.namesTruncated && (
                                        <li className="text-xs text-textSecondary">and more…</li>
                                    )}
                                </ul>
                            )}
                        </>
                    )}
                </div>
            )}

            {phase.kind === 'application' && (
                <div className="grid grid-cols-3 gap-3 text-center">
                    <div>
                        <p className="font-heading text-lg font-bold tabular-nums text-text">{phase.pending}</p>
                        <p className="text-[11px] text-textSecondary">Awaiting a decision</p>
                    </div>
                    <div>
                        <p className="font-heading text-lg font-bold tabular-nums text-success">{phase.approved}</p>
                        <p className="text-[11px] text-textSecondary">Accepted</p>
                    </div>
                    <div>
                        <p className="font-heading text-lg font-bold tabular-nums text-textSecondary">{phase.rejected}</p>
                        <p className="text-[11px] text-textSecondary">Rejected</p>
                    </div>
                </div>
            )}

            {phase.kind === 'submission' && (
                <div>
                    <div className="mb-2 flex items-baseline justify-between">
                        <span className="font-heading text-xl font-bold tabular-nums text-text">
                            {phase.submittedUnits}
                            <span className="text-sm font-medium text-textSecondary"> / {phase.totalUnits}</span>
                        </span>
                        <span className="text-xs text-textSecondary">
                            {scope === 'me' ? 'of yours submitted' : 'projects submitted'}
                        </span>
                    </div>
                    <Progress
                        value={phase.submittedUnits}
                        max={phase.totalUnits || 1}
                        variant={phase.totalUnits > 0 && phase.submittedUnits === phase.totalUnits ? 'success' : 'default'}
                        className="h-1.5"
                    />
                    <p className="mt-2 text-[11px] text-textSecondary">
                        Counted per project — a group submits once.
                    </p>
                </div>
            )}

            {phase.kind === 'assessment' && (
                <div>
                    <div className="mb-2 flex items-baseline justify-between">
                        <span className="font-heading text-xl font-bold tabular-nums text-text">
                            {phase.evaluatedStudents}
                            <span className="text-sm font-medium text-textSecondary"> / {phase.totalStudents}</span>
                        </span>
                        <span className="text-xs text-textSecondary">students marked</span>
                    </div>
                    <Progress
                        value={phase.evaluatedStudents}
                        max={phase.totalStudents || 1}
                        variant={phase.totalStudents > 0 && phase.evaluatedStudents === phase.totalStudents ? 'success' : 'default'}
                        className="h-1.5"
                    />
                    <p className="mt-2 flex items-center gap-1.5 text-[11px] text-textSecondary">
                        {phase.marksReleased ? (
                            <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                                Marks released to students
                            </>
                        ) : (
                            'Marks not released yet'
                        )}
                    </p>
                </div>
            )}
        </SurfaceCard>
    );
}
