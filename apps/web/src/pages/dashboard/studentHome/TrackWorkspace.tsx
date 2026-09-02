import {
    ArrowRight, Award, Crown, GraduationCap, MapPin, Sparkles, User, Users, X,
} from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { Reveal } from '../../../components/ui/Reveal';
import { cn } from '../../../utils/cn';
import { SurfaceCard } from './SurfaceCard';
import { TrackDomCard } from './TrackDomCard';
import { TrackPathTimeline } from './TrackPathTimeline';
import { TrackPickerSelect, type TrackPickerOption } from './TrackPickerSelect';
import type { TrackSummary } from './types';
import { canRemoveGroupMembers, getLeaderId } from './utils';
import type { StudentEvaluationRecord } from '../../../hooks/api/useMyEvaluations';

function TeamCapacityRing({ current, max }: { current: number; max: number }) {
    const size = 40;
    const stroke = 3;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const fillPct = max > 0 ? Math.min((current / max) * 100, 100) : 0;
    const offset = circumference - (fillPct / 100) * circumference;

    return (
        <div
            className="relative flex shrink-0 items-center justify-center"
            style={{ width: size, height: size }}
            title={`${current} of ${max} members`}
            aria-label={`${current} of ${max} members`}
        >
            <svg
                width={size}
                height={size}
                className="-rotate-90"
                aria-hidden
            >
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    className="stroke-border"
                    strokeWidth={stroke}
                />
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    className="stroke-primary transition-all duration-300"
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                />
            </svg>
            <span className="absolute text-[9px] font-bold tabular-nums leading-none text-text">
                {current}/{max}
            </span>
        </div>
    );
}

interface TrackWorkspaceProps {
    track: TrackSummary;
    userId?: string;
    delay?: number;
    onNavigateToApplication: () => void;
    onRequestRemoveMember: (id: string, name: string) => void;
    /** Track switcher — shown top-right even when only one track. */
    trackPickerOptions?: TrackPickerOption[];
    selectedTrackKey?: string;
    onTrackPickerChange?: (value: string) => void;
    /** Published results for this track, once marks are released. */
    evaluation?: StudentEvaluationRecord;
}

export function TrackWorkspace({
    track,
    userId,
    delay = 0,
    onNavigateToApplication,
    onRequestRemoveMember,
    trackPickerOptions,
    selectedTrackKey,
    onTrackPickerChange,
    evaluation,
}: TrackWorkspaceProps) {
    const trackName = track.trackLabel || track.trackCode || 'Your track';
    const isPreFormation = !track.applicationPath && !track.group;
    const applicationWindow = track.windows.find(w => w.windowType === 'application');
    const isApplicationWindowOpen = applicationWindow?.state === 'open';
    const hasDomComponents = track.dom.components.length > 0;

    const applicationWindowWaitingCopy =
        applicationWindow?.state === 'upcoming'
            ? `The application window for ${trackName} hasn't opened yet — you'll be able to pick solo or team up once it does.`
            : applicationWindow?.state === 'closed'
                ? `The application window for ${trackName} has closed.`
                : `The application window for ${trackName} hasn't been scheduled yet.`;

    return (
        <Reveal delay={delay}>
            <section className="overflow-hidden rounded-lg border border-border bg-surface">
                <div
                    className="border-b border-border px-5 py-5 sm:px-6"
                    style={{
                        background: 'linear-gradient(180deg, color-mix(in oklch, var(--primary) 4%, var(--surface)) 0%, var(--surface) 100%)',
                    }}
                >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 className="font-heading text-xl font-bold tracking-tight text-text sm:text-2xl">
                                {trackName}
                            </h2>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                            {track.project && (
                                <Badge variant="success" size="sm" className="shrink-0">
                                    Project assigned
                                </Badge>
                            )}
                            {trackPickerOptions && selectedTrackKey && onTrackPickerChange && (
                                <TrackPickerSelect
                                    options={trackPickerOptions}
                                    value={selectedTrackKey}
                                    onValueChange={onTrackPickerChange}
                                />
                            )}
                        </div>
                    </div>

                    <div className="mt-5">
                        <TrackPathTimeline windows={track.windows} dom={track.dom} />
                    </div>
                </div>

                <div className="space-y-6 p-5 sm:p-6">
                    {isPreFormation ? (
                        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
                            {isApplicationWindowOpen ? (
                                <SurfaceCard className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0">
                                        <h3 className="font-heading text-lg font-bold tracking-tight text-text">
                                            Choose how you&apos;ll work
                                        </h3>
                                        <p className="mt-1.5 text-sm leading-relaxed text-textSecondary">
                                            The application window for {trackName} is open — pick solo or team
                                            up with classmates to start your application.
                                        </p>
                                    </div>
                                    <Button variant="primary" onClick={onNavigateToApplication} className="w-full shrink-0 gap-2 sm:w-auto">
                                        Start application
                                        <ArrowRight className="h-4 w-4" />
                                    </Button>
                                </SurfaceCard>
                            ) : (
                                <SurfaceCard static>
                                    <h3 className="font-heading text-lg font-bold tracking-tight text-text">
                                        Choose how you&apos;ll work
                                    </h3>
                                    <p className="mt-1.5 text-sm leading-relaxed text-textSecondary">
                                        {applicationWindowWaitingCopy}
                                    </p>
                                </SurfaceCard>
                            )}
                            {hasDomComponents && <TrackDomCard dom={track.dom} />}
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
                                {track.group ? (
                                    <GroupCard
                                        group={track.group}
                                        track={track}
                                        isGroupLeader={!!(userId && String(getLeaderId(track.group.leaderId)) === String(userId))}
                                        onRemoveMember={onRequestRemoveMember}
                                    />
                                ) : track.applicationPath === 'group' ? (
                                    <SurfaceCard className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="min-w-0">
                                            <div className="mb-3 flex items-center gap-2">
                                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                    <Users className="h-4 w-4" />
                                                </div>
                                                <h3 className="text-sm font-semibold text-text">Team up</h3>
                                            </div>
                                            <p className="text-sm leading-relaxed text-textSecondary">
                                                You chose to work in a team — create a group or accept an invite
                                                from the Application tab.
                                            </p>
                                        </div>
                                        <Button variant="primary" onClick={onNavigateToApplication} className="w-full shrink-0 gap-2 sm:w-auto">
                                            Form your group
                                            <ArrowRight className="h-4 w-4" />
                                        </Button>
                                    </SurfaceCard>
                                ) : (
                                    <SurfaceCard static>
                                        <div className="mb-3 flex items-center gap-2">
                                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                <User className="h-4 w-4" />
                                            </div>
                                            <h3 className="text-sm font-semibold text-text">Solo application</h3>
                                        </div>
                                        <p className="text-sm leading-relaxed text-textSecondary">
                                            {track.project
                                                ? 'Working individually on your assigned project.'
                                                : "You're applying on your own — browse open projects and apply from the Application tab."}
                                        </p>
                                    </SurfaceCard>
                                )}
                                <TrackDomCard dom={track.dom} />
                            </div>

                            {(track.faculty || track.project || evaluation) && (
                                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                    {track.faculty && (
                                        <SurfaceCard static>
                                            <div className="mb-4 flex items-center gap-2">
                                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                    <GraduationCap className="h-4 w-4" />
                                                </div>
                                                <h3 className="text-sm font-semibold text-text">Faculty mentor</h3>
                                            </div>
                                            <p className="text-base font-semibold text-text">{track.faculty.name}</p>
                                            <p className="mt-0.5 text-xs text-textSecondary">{track.faculty.email}</p>
                                            {track.faculty.cabinLocation && (
                                                <p className="mt-3 flex items-center gap-1.5 text-xs text-textSecondary">
                                                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                                                    <span className="truncate">{track.faculty.cabinLocation}</span>
                                                </p>
                                            )}
                                        </SurfaceCard>
                                    )}

                                    {track.project && (
                                        <SurfaceCard static className={cn(!track.faculty && !evaluation && 'lg:col-span-2')}>
                                            <div className="mb-4 flex items-center gap-2">
                                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                    <Award className="h-4 w-4" />
                                                </div>
                                                <h3 className="text-sm font-semibold text-text">Your project</h3>
                                                <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                                                    {track.project.projectId}
                                                </span>
                                            </div>
                                            <p className="text-base font-semibold text-text">{track.project.title}</p>
                                            <p className="mt-1.5 text-sm leading-relaxed text-textSecondary line-clamp-3">
                                                {track.project.brief}
                                            </p>
                                        </SurfaceCard>
                                    )}

                                    {/* Results, once the coordinator releases marks. The
                                        backend already applies the track's visibility rule,
                                        so anything present here is meant to be seen. */}
                                    {evaluation && evaluation.components.length > 0 && (
                                        <SurfaceCard static className={cn(!track.faculty && !track.project && 'lg:col-span-2')}>
                                            <div className="mb-4 flex items-center gap-2">
                                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                    <Sparkles className="h-4 w-4" />
                                                </div>
                                                <h3 className="text-sm font-semibold text-text">Your results</h3>
                                                {typeof evaluation.total === 'number' && (
                                                    <span className="ml-auto font-heading text-base font-bold tabular-nums text-text">
                                                        {evaluation.total}
                                                    </span>
                                                )}
                                            </div>
                                            <ul className="space-y-1.5">
                                                {evaluation.components.map(c => (
                                                    <li key={c.componentKey} className="flex items-center justify-between gap-3 text-sm">
                                                        <span className="truncate text-textSecondary">{c.name}</span>
                                                        <span className="shrink-0 font-medium text-text">
                                                            {c.absent
                                                                ? 'Absent'
                                                                : `${c.convert}${c.convertedWeight ? ` / ${c.convertedWeight}` : ''}`}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </SurfaceCard>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </section>
        </Reveal>
    );
}

function GroupCard({
    group,
    track,
    isGroupLeader,
    onRemoveMember,
}: {
    group: NonNullable<TrackSummary['group']>;
    track: TrackSummary;
    isGroupLeader: boolean;
    onRemoveMember: (id: string, name: string) => void;
}) {
    const leaderId = getLeaderId(group.leaderId);
    const allowRemoval = isGroupLeader && canRemoveGroupMembers(group, track);

    return (
        <SurfaceCard static className="flex h-full flex-col">
            <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Users className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-text">
                            {group.groupName || group.groupCode}
                        </h3>
                        {group.groupName && (
                            <p className="font-mono text-[10px] text-muted-foreground">{group.groupCode}</p>
                        )}
                    </div>
                </div>
                <TeamCapacityRing
                    current={group.members.length}
                    max={group.effectiveMaxSize}
                />
            </div>

            <ul className="mt-auto space-y-1.5">
                {group.members.map(member => (
                    <li
                        key={member._id}
                        className="flex items-center gap-2 rounded-md border border-border/60 bg-surfaceAlt/40 px-2.5 py-2"
                    >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {member.name ? member.name.charAt(0).toUpperCase() : '?'}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1 truncate text-sm font-medium text-text">
                                {member.name || 'Unknown'}
                                {member._id === leaderId && (
                                    <Crown className="h-3 w-3 shrink-0 text-warning" aria-label="Leader" />
                                )}
                            </p>
                            <p className="truncate text-[11px] text-textSecondary">
                                {member.email || member.studentId}
                            </p>
                        </div>
                        {allowRemoval && member._id !== leaderId && (
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => onRemoveMember(member._id, member.name || 'this member')}
                                className="h-7 w-7 shrink-0 text-error/70 hover:bg-error/10 hover:text-error"
                                title="Remove member"
                                aria-label={`Remove ${member.name || 'member'}`}
                            >
                                <X className="h-3.5 w-3.5" />
                            </Button>
                        )}
                    </li>
                ))}
            </ul>
        </SurfaceCard>
    );
}
