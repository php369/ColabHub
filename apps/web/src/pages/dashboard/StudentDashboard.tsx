import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
    Inbox, Users, User as UserIcon, GraduationCap, MapPin, Award, ArrowRight,
    Crown, ClipboardList,
} from 'lucide-react';
import { api } from '../../utils/api';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { GlassCard } from '../../components/ui/GlassCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DomDistribution } from '../../components/DomDistribution';
import { WindowStatusRow, type WindowPillItem } from '../../components/common/WindowStatusRow';
import { StudentPanelCard } from './StudentPanelCard';
import { cn } from '../../utils/cn';

interface StudentDashboardProps {
    user: any;
    dashboardData: any;
    refreshData: () => void;
}

interface TrackWindow {
    windowType: 'proposal' | 'application' | 'submission' | 'assessment';
    componentKey?: string;
    componentName?: string;
    startDate: string;
    endDate: string;
    state: 'open' | 'upcoming' | 'closed';
}

interface TrackSummary {
    enrollmentId: string;
    trackId: string;
    trackCode?: string;
    trackLabel?: string;
    dom: {
        components: Array<{ key: string; name: string; kind: 'internal' | 'external'; conductedMarks: number; convertedWeight: number; order: number }>;
        gradingMode: 'internal-only' | 'internal-external';
        internalSplit?: number;
        externalSplit?: number;
    };
    groupRules: { maxSize: number; allowSolo: boolean };
    applicationPath?: 'solo' | 'group';
    group: {
        _id: string;
        groupCode: string;
        groupName?: string;
        status: string;
        leaderId: any;
        members: any[];
        effectiveMaxSize: number;
    } | null;
    faculty: { _id: string; name: string; email: string; cabinLocation?: string } | null;
    project: { _id: string; projectId: string; title: string; brief: string } | null;
    windows: TrackWindow[];
}

const WINDOW_TYPE_LABEL: Record<TrackWindow['windowType'], string> = {
    proposal: 'Proposal window',
    application: 'Application window',
    submission: 'Submission',
    assessment: 'Assessment',
};

function windowLabel(w: TrackWindow): string {
    const base = WINDOW_TYPE_LABEL[w.windowType];
    return w.componentName && (w.windowType === 'submission' || w.windowType === 'assessment')
        ? `${w.componentName} — ${base}`
        : base;
}

const getLeaderId = (leaderId: any) => {
    if (!leaderId) return null;
    if (typeof leaderId === 'object' && leaderId._id) return leaderId._id;
    return leaderId;
};

/**
 * P9A.4 — the student home page becomes a lifecycle-aware landing page.
 * One card-stack per active track enrollment (a student can hold more than
 * one at once, D3): pre-formation CTA → group/solo card → faculty card
 * → project card, plus a "what's next" windows timeline per track. Group
 * capacity always reads `group.effectiveMaxSize` (maxSizeOverride if an
 * extension was granted, else the track's own `groupRules.maxSize`) — never
 * a hardcoded number.
 */
export function StudentDashboard({ user, dashboardData, refreshData }: StudentDashboardProps) {
    const navigate = useNavigate();
    const tracks: TrackSummary[] = dashboardData?.tracks ?? [];
    const [memberToRemove, setMemberToRemove] = useState<{ groupId: string; id: string; name: string } | null>(null);

    const handleRemoveMember = async (groupId: string, memberId: string) => {
        try {
            const response = await api.post(`/groups/${groupId}/remove-member`, { memberId });
            if (response.success) {
                toast.success('Member removed successfully');
                refreshData();
            } else {
                toast.error('Failed to remove member');
            }
        } catch (error: any) {
            toast.error(error.response?.data?.error?.message || 'Failed to remove member');
        } finally {
            setMemberToRemove(null);
        }
    };

    const appStatusColors = {
        pending: 'bg-warning/10 text-warning',
        approved: 'bg-success/10 text-success',
        rejected: 'bg-error/10 text-error',
        released: 'bg-surfaceAlt text-muted-foreground',
    } as const;

    const applications = dashboardData?.applications ?? [];
    const groupCount = tracks.filter(t => t.group).length;

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
            <ConfirmDialog
                open={!!memberToRemove}
                onOpenChange={(open) => !open && setMemberToRemove(null)}
                title="Remove member"
                description={`Are you sure you want to remove ${memberToRemove?.name} from the group?`}
                confirmText="Remove"
                destructive
                onConfirm={() => memberToRemove && handleRemoveMember(memberToRemove.groupId, memberToRemove.id)}
            />

            {/* External evaluation panel (P6) — renders nothing until published */}
            <StudentPanelCard />

            {/* At-a-glance strip: promoted from the old buried footer stats so the
                headline numbers read in the first second, not after scrolling past
                every track card. Only shown once there's something to summarize. */}
            {(tracks.length > 0 || applications.length > 0) && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                    <StatTile icon={GraduationCap} label="Active tracks" value={tracks.length} />
                    <StatTile icon={Users} label="In a group" value={groupCount} />
                    <StatTile icon={Inbox} label="Applications" value={dashboardData?.studentStatus?.applicationsCount ?? applications.length} />
                    <StatTile icon={Award} label="Approved" value={dashboardData?.studentStatus?.approvedApplications ?? 0} accent="success" />
                </div>
            )}

            {tracks.length === 0 ? (
                <EmptyState
                    variant="empty"
                    icon={GraduationCap}
                    title="No active enrollment"
                    description="You're not enrolled in any track this term yet."
                    subDescription="Once a coordinator uploads eligibility for a track, it'll show up here."
                />
            ) : (
                <div className="space-y-6">
                    {tracks.map((track, i) => (
                        <div
                            key={track.enrollmentId}
                            className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both"
                            style={{ animationDelay: `${i * 80}ms`, animationDuration: '450ms' }}
                        >
                            <TrackCard
                                track={track}
                                user={user}
                                onNavigateToApplication={() => navigate('/dashboard/application')}
                                onRequestRemoveMember={(id, name) => track.group && setMemberToRemove({ groupId: track.group._id, id, name })}
                            />
                        </div>
                    ))}
                </div>
            )}

            <div>
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-text">Recent Applications</h3>
                    {applications.length > 0 && (
                        <span className="text-xs font-medium px-2 py-1 rounded-md bg-surfaceAlt text-textSecondary">
                            {applications.length} total
                        </span>
                    )}
                </div>

                {applications.length > 0 ? (
                    <div className="space-y-2">
                        {applications.map((application: any, i: number) => (
                            <div
                                key={application._id}
                                className="p-4 rounded-xl bg-surface border border-border transition-all duration-200 hover:border-primary/30 hover:-translate-y-0.5 hover:shadow-sm animate-in fade-in slide-in-from-bottom-1 fill-mode-both"
                                style={{ animationDelay: `${i * 60}ms`, animationDuration: '350ms' }}
                            >
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    <h4 className="font-medium text-text line-clamp-1 min-w-0">{application.projectId?.title}</h4>
                                    <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full shrink-0 ${appStatusColors[application.status as keyof typeof appStatusColors] || appStatusColors.pending}`}>
                                        {application.status}
                                    </span>
                                </div>
                                {application.projectId?.facultyName && (
                                    <p className="text-xs text-textSecondary">Faculty: {application.projectId.facultyName}</p>
                                )}
                                <p className="text-xs text-textSecondary mt-2">Applied on {new Date(application.createdAt || Date.now()).toLocaleDateString()}</p>
                            </div>
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        variant="empty"
                        size="sm"
                        icon={Inbox}
                        title="No applications yet"
                        description="Browse open projects and apply to get started."
                        action={
                            <Button variant="link" onClick={() => navigate('/dashboard/application')} className="text-primary hover:text-primary/80 p-0 h-auto font-normal">
                                Browse Projects
                            </Button>
                        }
                    />
                )}
            </div>
        </div>
    );
}

function StatTile({ icon: Icon, label, value, accent = 'primary' }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: number;
    accent?: 'primary' | 'success';
}) {
    return (
        <div className="p-4 sm:p-5 rounded-xl border border-border bg-surface">
            <div className={cn(
                'w-9 h-9 rounded-lg flex items-center justify-center mb-3',
                accent === 'success' ? 'bg-success/10 text-success' : 'bg-primary/10 text-primary'
            )}>
                <Icon className="w-4 h-4" />
            </div>
            <p className="text-2xl font-bold text-text leading-none">{value}</p>
            <p className="text-xs text-textSecondary mt-1.5">{label}</p>
        </div>
    );
}

function TrackCard({ track, user, onNavigateToApplication, onRequestRemoveMember }: {
    track: TrackSummary;
    user: any;
    onNavigateToApplication: () => void;
    onRequestRemoveMember: (id: string, name: string) => void;
}) {
    const isGroupLeader = track.group && user && String(getLeaderId(track.group.leaderId)) === String(user.id);
    const isPreFormation = !track.applicationPath && !track.group;
    const trackName = track.trackLabel || track.trackCode || 'Your track';
    const applicationWindow = track.windows.find(w => w.windowType === 'application');
    const isApplicationWindowOpen = applicationWindow?.state === 'open';

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-text min-w-0 truncate">{trackName}</h2>
                {track.project && (
                    <Badge variant="success" size="sm" className="shrink-0">Project assigned</Badge>
                )}
            </div>

            {track.windows.length > 0 && <WindowsTimeline windows={track.windows} />}

            {isPreFormation && isApplicationWindowOpen ? (
                <GlassCard className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h3 className="text-lg font-semibold text-text">Choose how you'll work</h3>
                        <p className="text-sm text-textSecondary mt-1">
                            Pick solo or team up with classmates to start your {trackName} application.
                        </p>
                    </div>
                    <Button onClick={onNavigateToApplication} className="gap-2 shrink-0">
                        Get started <ArrowRight className="w-4 h-4" />
                    </Button>
                </GlassCard>
            ) : isPreFormation ? (
                <GlassCard className="p-6">
                    <h3 className="text-lg font-semibold text-text">Choose how you'll work</h3>
                    <p className="text-sm text-textSecondary mt-1">
                        {applicationWindow
                            ? `The application window for ${trackName} hasn't opened yet — you'll be able to pick solo or team up once it does.`
                            : `The application window for ${trackName} hasn't been scheduled yet.`}
                    </p>
                </GlassCard>
            ) : (
                <>
                {/* items-start (not the grid default `stretch`): a team card that grows taller
                    with more members shouldn't force the DOM card to stretch to match — the DOM
                    card just aligns to the same top edge and ends wherever its own content ends. */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                    {track.group ? (
                        <GroupCard group={track.group} isGroupLeader={!!isGroupLeader} onRemoveMember={onRequestRemoveMember} />
                    ) : (
                        <GlassCard className="p-6">
                            <div className="flex items-center gap-2 mb-2">
                                <UserIcon className="w-4 h-4 text-primary" />
                                <h3 className="text-sm font-semibold text-text">Solo project</h3>
                            </div>
                            <p className="text-sm text-textSecondary">
                                {track.project ? 'Working individually on your assigned project.' : 'Your application is being processed — check the Application tab for status.'}
                            </p>
                        </GlassCard>
                    )}

                    {/* Beside the team/solo card on tablet+ (both compact there) so the row's
                        space isn't left half-empty; stacks below on mobile via the grid's own
                        single-column default. */}
                    <DomDistribution dom={track.dom} compact />
                </div>

                {(track.faculty || track.project) && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {track.faculty && (
                            <GlassCard className="p-6">
                                <div className="flex items-center gap-2 mb-3">
                                    <GraduationCap className="w-4 h-4 text-primary" />
                                    <h3 className="text-sm font-semibold text-text">Faculty Mentor</h3>
                                </div>
                                <p className="text-base font-semibold text-text">{track.faculty.name}</p>
                                <p className="text-xs text-textSecondary">{track.faculty.email}</p>
                                {track.faculty.cabinLocation && (
                                    <p className="text-xs text-textSecondary mt-2 flex items-center gap-1.5 min-w-0">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate">{track.faculty.cabinLocation}</span>
                                    </p>
                                )}
                            </GlassCard>
                        )}

                        {track.project && (
                            <GlassCard className={cn('p-6', !track.faculty && 'lg:col-span-2')}>
                                <div className="flex items-center gap-2 mb-3">
                                    <Award className="w-4 h-4 text-primary" />
                                    <h3 className="text-sm font-semibold text-text">Project</h3>
                                    <span className="font-mono text-[10px] text-muted-foreground ml-auto">{track.project.projectId}</span>
                                </div>
                                <p className="text-base font-semibold text-text">{track.project.title}</p>
                                <p className="text-sm text-textSecondary mt-1">{track.project.brief}</p>
                            </GlassCard>
                        )}
                    </div>
                )}
                </>
            )}
        </div>
    );
}

function GroupCard({ group, isGroupLeader, onRemoveMember }: {
    group: NonNullable<TrackSummary['group']>;
    isGroupLeader: boolean;
    onRemoveMember: (id: string, name: string) => void;
}) {
    const groupStatusColors = {
        forming: 'bg-warning/10 text-warning',
        complete: 'bg-info/10 text-info',
        applied: 'bg-primary/10 text-primary',
        approved: 'bg-success/10 text-success',
        frozen: 'bg-surfaceAlt text-muted-foreground',
    } as const;

    return (
        <GlassCard className="p-6">
            <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-semibold text-text">
                        {group.groupName || group.groupCode}
                    </h3>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${groupStatusColors[group.status as keyof typeof groupStatusColors] || groupStatusColors.forming}`}>
                    {group.status.charAt(0).toUpperCase() + group.status.slice(1)}
                </span>
            </div>

            <p className="text-xs text-textSecondary mb-3">
                {group.members.length} / {group.effectiveMaxSize} members
            </p>

            <div className="space-y-2">
                {group.members.map((member: any) => (
                    <div key={member._id} className="flex items-center justify-between p-2.5 rounded-lg bg-surfaceAlt border border-border">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm shrink-0">
                                {member.name ? member.name.charAt(0).toUpperCase() : '?'}
                            </div>
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-text flex items-center gap-1 truncate">
                                    {member.name || 'Unknown'}
                                    {member._id === getLeaderId(group.leaderId) && <Crown className="w-3 h-3 text-warning shrink-0" />}
                                </p>
                                <p className="text-xs text-textSecondary truncate">{member.email || member.studentId}</p>
                            </div>
                        </div>
                        {isGroupLeader && member._id !== getLeaderId(group.leaderId) && (
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => onRemoveMember(member._id, member.name || 'this member')}
                                className="text-error/70 hover:text-error hover:bg-error/10 h-7 w-7 shrink-0"
                                title="Remove member"
                            >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </Button>
                        )}
                    </div>
                ))}
            </div>
        </GlassCard>
    );
}

function WindowsTimeline({ windows }: { windows: TrackWindow[] }) {
    const items: WindowPillItem[] = windows.map((w, idx) => ({
        key: `${w.windowType}-${w.componentKey ?? 'none'}-${idx}`,
        label: windowLabel(w),
        state: w.state,
        date: w.state === 'upcoming' ? w.startDate : w.endDate,
    }));

    return <WindowStatusRow items={items} leadingIcon={ClipboardList} />;
}
