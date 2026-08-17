import {
    ArrowRight, Award, Crown, GraduationCap, MapPin, User, Users, X,
} from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { Reveal } from '../../../components/ui/Reveal';
import { cn } from '../../../utils/cn';
import { SurfaceCard } from './SurfaceCard';
import { TrackDomCard } from './TrackDomCard';
import { TrackPathTimeline } from './TrackPathTimeline';
import type { TrackSummary } from './types';
import { canRemoveGroupMembers, getLeaderId } from './utils';

interface TrackWorkspaceProps {
    track: TrackSummary;
    userId?: string;
    delay?: number;
    onNavigateToApplication: () => void;
    onRequestRemoveMember: (id: string, name: string) => void;
}

const GROUP_STATUS: Record<string, { label: string; className: string }> = {
    forming: { label: 'Forming', className: 'bg-warning/10 text-warning' },
    complete: { label: 'Ready', className: 'bg-info/10 text-info' },
    applied: { label: 'Applied', className: 'bg-primary/10 text-primary' },
    approved: { label: 'Approved', className: 'bg-success/10 text-success' },
    frozen: { label: 'Locked', className: 'bg-surfaceAlt text-muted-foreground' },
};

export function TrackWorkspace({
    track,
    userId,
    delay = 0,
    onNavigateToApplication,
    onRequestRemoveMember,
}: TrackWorkspaceProps) {
    const trackName = track.trackLabel || track.trackCode || 'Your track';
    const isPreFormation = !track.applicationPath && !track.group;
    const applicationWindow = track.windows.find(w => w.windowType === 'application');
    const isApplicationWindowOpen = applicationWindow?.state === 'open';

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
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Track</p>
                            <h2 className="mt-1 font-heading text-xl font-bold tracking-tight text-text sm:text-2xl">
                                {trackName}
                            </h2>
                        </div>
                        {track.project && (
                            <Badge variant="success" size="sm" className="shrink-0">
                                Project assigned
                            </Badge>
                        )}
                    </div>

                    <div className="mt-5">
                        <TrackPathTimeline windows={track.windows} dom={track.dom} />
                    </div>
                </div>

                <div className="space-y-6 p-5 sm:p-6">
                    {isPreFormation && isApplicationWindowOpen ? (
                        <SurfaceCard className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                                <h3 className="font-heading text-lg font-bold tracking-tight text-text">
                                    Choose how you&apos;ll work
                                </h3>
                                <p className="mt-1.5 text-sm leading-relaxed text-textSecondary">
                                    Pick solo or team up with classmates to start your {trackName} application.
                                </p>
                            </div>
                            <Button onClick={onNavigateToApplication} className="w-full shrink-0 gap-2 sm:w-auto">
                                Get started
                                <ArrowRight className="h-4 w-4" />
                            </Button>
                        </SurfaceCard>
                    ) : isPreFormation ? (
                        <SurfaceCard static>
                            <h3 className="font-heading text-lg font-bold tracking-tight text-text">
                                Choose how you&apos;ll work
                            </h3>
                            <p className="mt-1.5 text-sm leading-relaxed text-textSecondary">
                                {applicationWindow
                                    ? `The application window for ${trackName} hasn't opened yet — you'll be able to pick solo or team up once it does.`
                                    : `The application window for ${trackName} hasn't been scheduled yet.`}
                            </p>
                        </SurfaceCard>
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
                                ) : (
                                    <SurfaceCard static>
                                        <div className="mb-3 flex items-center gap-2">
                                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                <User className="h-4 w-4" />
                                            </div>
                                            <h3 className="text-sm font-semibold text-text">Solo project</h3>
                                        </div>
                                        <p className="text-sm leading-relaxed text-textSecondary">
                                            {track.project
                                                ? 'Working individually on your assigned project.'
                                                : 'Your application is being processed — check the Application tab for status.'}
                                        </p>
                                    </SurfaceCard>
                                )}
                                <TrackDomCard dom={track.dom} />
                            </div>

                            {(track.faculty || track.project) && (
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
                                        <SurfaceCard static className={cn(!track.faculty && 'lg:col-span-2')}>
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
    const status = GROUP_STATUS[group.status] ?? GROUP_STATUS.forming;
    const fillPct = Math.min((group.members.length / group.effectiveMaxSize) * 100, 100);

    return (
        <SurfaceCard static className="flex h-full flex-col">
            <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Users className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wide text-textSecondary">Your team</p>
                        <h3 className="truncate text-base font-bold text-text">
                            {group.groupName || group.groupCode}
                        </h3>
                        {group.groupName && (
                            <p className="font-mono text-[10px] text-muted-foreground">{group.groupCode}</p>
                        )}
                    </div>
                </div>
                <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide', status.className)}>
                    {status.label}
                </span>
            </div>

            <div className="mb-4 flex items-center gap-3">
                <div className="flex -space-x-2">
                    {group.members.slice(0, 4).map(member => (
                        <div
                            key={member._id}
                            className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-surface bg-primary/10 text-xs font-bold text-primary"
                            title={member.name || 'Member'}
                        >
                            {member.name ? member.name.charAt(0).toUpperCase() : '?'}
                        </div>
                    ))}
                    {group.members.length > 4 && (
                        <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-surface bg-surfaceAlt text-[10px] font-semibold text-textSecondary">
                            +{group.members.length - 4}
                        </div>
                    )}
                </div>
                <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-textSecondary">Capacity</span>
                        <span className="tabular-nums font-semibold text-text">
                            {group.members.length}/{group.effectiveMaxSize}
                        </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-border">
                        <div
                            className="h-full rounded-full bg-primary transition-all duration-300"
                            style={{ width: `${fillPct}%` }}
                        />
                    </div>
                </div>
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
