import { useMemo, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    FileText, CalendarClock, Users, ClipboardCheck, Video, RefreshCcw,
    GraduationCap, ArrowRight, MapPin, Inbox, BarChart3,
} from 'lucide-react';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Progress } from '../../components/ui/Progress';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import { Reveal } from '../../components/ui/Reveal';
import { cn } from '../../utils/cn';
import { TrackDomCard } from './studentHome/TrackDomCard';
import { TrackPathTimeline } from './studentHome/TrackPathTimeline';
import type { TrackWindow } from './studentHome/types';
import type { FacultyDashboardData } from '../../hooks/api/useFacultyDashboard';

interface FacultyDashboardProps {
    data: FacultyDashboardData | null;
}

/**
 * Faculty home — command centre mirroring student TrackWorkspace patterns:
 * track selector, term-path timeline, mark distribution, and always-visible
 * action sections (never hide empty).
 */
export function FacultyDashboard({ data }: FacultyDashboardProps) {
    const navigate = useNavigate();
    const tracks = data?.tracks ?? [];
    const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);

    const activeTrackId = selectedTrackId && tracks.some(t => t.trackId === selectedTrackId)
        ? selectedTrackId
        : tracks[0]?.trackId ?? null;
    const selectedTrack = tracks.find(t => t.trackId === activeTrackId) ?? null;

    const selectedWindows: TrackWindow[] = useMemo(() => {
        if (!data || !activeTrackId) return [];
        const out: TrackWindow[] = [];
        for (const w of data.proposalWindows) {
            if (w.trackId === activeTrackId) {
                out.push({ windowType: 'proposal', startDate: w.startDate, endDate: w.endDate, state: w.state });
            }
        }
        for (const w of data.applicationWindows) {
            if (w.trackId === activeTrackId) {
                out.push({ windowType: 'application', startDate: w.startDate, endDate: w.endDate, state: w.state });
            }
        }
        for (const w of data.submissionWindows) {
            if (w.trackId === activeTrackId) {
                out.push({
                    windowType: 'submission',
                    componentKey: w.componentKey,
                    componentName: w.componentName,
                    startDate: w.startDate,
                    endDate: w.endDate,
                    state: w.state,
                });
            }
        }
        for (const w of data.assessmentWindows) {
            if (w.trackId === activeTrackId) {
                out.push({
                    windowType: 'assessment',
                    componentKey: w.componentKey,
                    componentName: w.componentName,
                    startDate: w.startDate,
                    endDate: w.endDate,
                    state: w.state,
                });
            }
        }
        return out;
    }, [data, activeTrackId]);

    if (!data) return null;

    const trackGrading = data.gradingProgress.filter(g => !activeTrackId || g.trackId === activeTrackId);
    const pendingApps = data.pendingApplications.total;
    const pendingMom = data.pendingMomApprovals.total;
    const upcomingCount = data.meetings.upcomingCount;
    const panelCount = data.panelDuties.assignmentCount;

    return (
        <div className="space-y-8 pb-4 animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
            {/* Metrics — always visible */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                <MetricTile
                    icon={FileText}
                    label="Pending applications"
                    value={pendingApps}
                    onClick={() => navigate('/dashboard/faculty/applications?tab=applications&status=pending')}
                    delay={0}
                />
                <MetricTile
                    icon={ClipboardCheck}
                    label="MoM awaiting review"
                    value={pendingMom}
                    onClick={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                    delay={50}
                />
                <MetricTile
                    icon={Video}
                    label="Upcoming meetings"
                    value={upcomingCount}
                    onClick={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                    delay={100}
                />
                <MetricTile
                    icon={Users}
                    label="Panel duties"
                    value={panelCount}
                    onClick={() => navigate('/dashboard/faculty/panels')}
                    delay={150}
                />
            </div>

            {(data.pendingRescheduleCount > 0 || data.pendingMeetingRequestCount > 0) && (
                <SurfaceCard
                    className="flex cursor-pointer items-center justify-between gap-4 border-warning/30 bg-warning/10 p-4"
                    onClick={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                >
                    <div className="flex items-center gap-3">
                        <RefreshCcw className="h-5 w-5 shrink-0 text-warning" />
                        <p className="text-sm font-medium text-text">
                            {data.pendingMeetingRequestCount > 0 && `${data.pendingMeetingRequestCount} meeting request${data.pendingMeetingRequestCount === 1 ? '' : 's'} awaiting a slot`}
                            {data.pendingMeetingRequestCount > 0 && data.pendingRescheduleCount > 0 && ' · '}
                            {data.pendingRescheduleCount > 0 && `${data.pendingRescheduleCount} reschedule request${data.pendingRescheduleCount === 1 ? '' : 's'} pending`}
                        </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-warning" />
                </SurfaceCard>
            )}

            {/* Track workspace — timeline + mark distribution */}
            {tracks.length === 0 ? (
                <EmptyState
                    variant="not-yet-open"
                    theme="indigo"
                    size="lg"
                    icon={GraduationCap}
                    subtitle="Home"
                    title="No supervised tracks yet"
                    description="Once a student or group is assigned to one of your projects, their track workspace and mark distribution will appear here."
                />
            ) : (
                <Reveal delay={80}>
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
                                        {selectedTrack?.trackLabel || selectedTrack?.trackCode || 'Track'}
                                    </h2>
                                    <p className="mt-1 text-sm text-textSecondary">
                                        {selectedTrack
                                            ? `${selectedTrack.supervisedGroupCount} group${selectedTrack.supervisedGroupCount === 1 ? '' : 's'} · ${selectedTrack.supervisedSoloCount} solo · ${selectedTrack.projectCount} project${selectedTrack.projectCount === 1 ? '' : 's'}`
                                            : 'Select a track to load its term plan'}
                                    </p>
                                </div>
                                {tracks.length > 1 && (
                                    <div className="flex flex-wrap gap-1 rounded-lg bg-surfaceAlt p-1">
                                        {tracks.map(t => (
                                            <button
                                                key={t.trackId}
                                                type="button"
                                                onClick={() => setSelectedTrackId(t.trackId)}
                                                className={cn(
                                                    'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                                                    activeTrackId === t.trackId
                                                        ? 'bg-surface text-text shadow-sm'
                                                        : 'text-textSecondary hover:text-text'
                                                )}
                                            >
                                                {t.trackLabel || t.trackCode || 'Track'}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {selectedTrack && (
                                <div className="mt-5">
                                    <TrackPathTimeline windows={selectedWindows} dom={selectedTrack.dom} />
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-4 p-5 sm:p-6 md:grid-cols-2 md:items-stretch">
                            {selectedTrack?.dom?.components?.length ? (
                                <TrackDomCard dom={selectedTrack.dom} />
                            ) : (
                                <DashedEmptyRegion
                                    icon={BarChart3}
                                    title="No mark distribution yet"
                                    description="Components for this track will appear here once the coordinator configures the DOM."
                                />
                            )}

                            <SurfaceCard static className="flex h-full flex-col">
                                <div className="mb-4 flex items-center gap-2">
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                        <ClipboardCheck className="h-4 w-4" />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-semibold text-text">Grading progress</h3>
                                        <p className="text-xs text-textSecondary">Internal components on this track</p>
                                    </div>
                                </div>
                                {trackGrading.length === 0 ? (
                                    <EmptyState
                                        variant="empty"
                                        size="sm"
                                        icon={Inbox}
                                        title="Nothing to grade yet"
                                        description="Progress appears here once students submit work."
                                        action={
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => navigate(`/dashboard/faculty/assessment${activeTrackId ? `?trackId=${activeTrackId}` : ''}`)}
                                            >
                                                Open assessment
                                            </Button>
                                        }
                                    />
                                ) : (
                                    <div className="space-y-3">
                                        {trackGrading.map(g => (
                                            <button
                                                key={`${g.trackId}-${g.componentKey}`}
                                                type="button"
                                                className="w-full text-left"
                                                onClick={() => navigate(`/dashboard/faculty/assessment?trackId=${g.trackId}`)}
                                            >
                                                <div className="mb-1 flex items-center justify-between text-xs">
                                                    <span className="font-medium text-text">{g.componentName}</span>
                                                    <span className="text-textSecondary">{g.graded} / {g.total}</span>
                                                </div>
                                                <Progress
                                                    value={g.graded}
                                                    max={g.total || 1}
                                                    variant={g.graded === g.total ? 'success' : 'default'}
                                                    className="h-1.5"
                                                />
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </SurfaceCard>
                        </div>
                    </section>
                </Reveal>
            )}

            {/* Always-visible action queues */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <SectionCard
                    title="Awaiting MoM review"
                    icon={ClipboardCheck}
                    onSeeAll={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                    hasItems={data.pendingMomApprovals.recent.length > 0}
                >
                    {data.pendingMomApprovals.recent.length === 0 ? (
                        <DashedEmptyRegion
                            icon={ClipboardCheck}
                            title="Nothing pending review"
                            description="Meeting minutes waiting for your approval will appear here."
                        />
                    ) : (
                        <MeetingRows
                            meetings={data.pendingMomApprovals.recent}
                            onClick={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                        />
                    )}
                </SectionCard>

                <SectionCard
                    title="Upcoming meetings"
                    icon={CalendarClock}
                    onSeeAll={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                    hasItems={data.meetings.upcoming.length > 0}
                >
                    {data.meetings.upcoming.length === 0 ? (
                        <DashedEmptyRegion
                            icon={CalendarClock}
                            title="No meetings scheduled"
                            description="Scheduled meetings with your students will appear here."
                        />
                    ) : (
                        <MeetingRows
                            meetings={data.meetings.upcoming}
                            onClick={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                            showDate
                        />
                    )}
                </SectionCard>
            </div>

            <section>
                <div className="mb-3 flex items-center justify-between gap-3">
                    <h2 className="font-heading text-lg font-bold tracking-tight text-text">Pending applications</h2>
                    {pendingApps > 0 && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate('/dashboard/faculty/applications?tab=applications&status=pending')}
                            className="gap-1 text-xs text-textSecondary hover:text-text"
                        >
                            Review all
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                    )}
                </div>
                {pendingApps === 0 ? (
                    <DashedEmptyRegion
                        icon={FileText}
                        size="lg"
                        title="No pending applications"
                        description="When students apply to your projects, they will appear here for review."
                        action={
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => navigate('/dashboard/faculty/applications')}
                            >
                                Open applications
                            </Button>
                        }
                    />
                ) : (
                    <SurfaceCard
                        className="flex cursor-pointer items-center justify-between gap-4 p-5"
                        onClick={() => navigate('/dashboard/faculty/applications?tab=applications&status=pending')}
                    >
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <FileText className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-sm font-semibold text-text">
                                    {pendingApps} application{pendingApps === 1 ? '' : 's'} waiting for a decision
                                </p>
                                <p className="text-xs text-textSecondary">Accept, reject, or cherry-pick into an assigned project</p>
                            </div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-textSecondary" />
                    </SurfaceCard>
                )}
            </section>

            <section>
                <div className="mb-3 flex items-center justify-between gap-3">
                    <h2 className="font-heading text-lg font-bold tracking-tight text-text">Panel duties</h2>
                    {panelCount > 0 && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate('/dashboard/faculty/panels')}
                            className="gap-1 text-xs text-textSecondary hover:text-text"
                        >
                            View panels
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                    )}
                </div>
                {panelCount === 0 ? (
                    <DashedEmptyRegion
                        icon={MapPin}
                        size="lg"
                        title="No panel duties yet"
                        description="External evaluation panels you sit on will appear here once assigned."
                    />
                ) : (
                    <SurfaceCard
                        className="flex cursor-pointer items-center justify-between gap-4 p-5"
                        onClick={() => navigate('/dashboard/faculty/panels')}
                    >
                        <div className="flex items-center gap-3">
                            <MapPin className="h-5 w-5 shrink-0 text-primary" />
                            <p className="text-sm font-medium text-text">
                                {panelCount} panel evaluation{panelCount === 1 ? '' : 's'} across {data.panelDuties.publishedPanelCount} published panel{data.panelDuties.publishedPanelCount === 1 ? '' : 's'}
                                {data.panelDuties.nextDate && ` — next on ${new Date(data.panelDuties.nextDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`}
                            </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-textSecondary" />
                    </SurfaceCard>
                )}
            </section>
        </div>
    );
}

function MetricTile({
    icon: Icon,
    label,
    value,
    onClick,
    delay = 0,
}: {
    icon: ComponentType<{ className?: string }>;
    label: string;
    value: number;
    onClick: () => void;
    delay?: number;
}) {
    return (
        <Reveal delay={delay}>
            <button
                type="button"
                onClick={onClick}
                className="group relative w-full overflow-hidden rounded-lg border border-border bg-surface p-4 text-left transition-[border-color] duration-200 hover:border-primary/30 sm:p-5"
            >
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                    style={{
                        background: 'radial-gradient(circle at 100% 0%, color-mix(in oklch, var(--primary) 8%, transparent) 0%, transparent 55%)',
                    }}
                />
                <div className="relative">
                    <div className="mb-3 flex items-center justify-between">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Icon className="h-4 w-4" />
                        </div>
                        <span className="font-heading text-2xl font-bold tabular-nums leading-none text-text sm:text-3xl">
                            {value}
                        </span>
                    </div>
                    <p className="text-xs font-medium text-textSecondary">{label}</p>
                </div>
            </button>
        </Reveal>
    );
}

function SectionCard({
    title,
    icon: Icon,
    children,
    onSeeAll,
    hasItems,
}: {
    title: string;
    icon: ComponentType<{ className?: string }>;
    children: React.ReactNode;
    onSeeAll: () => void;
    hasItems: boolean;
}) {
    return (
        <SurfaceCard static className="flex flex-col p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-semibold text-text">{title}</h3>
                </div>
                {hasItems && (
                    <button type="button" onClick={onSeeAll} className="text-xs font-medium text-primary hover:underline">
                        See all
                    </button>
                )}
            </div>
            {children}
        </SurfaceCard>
    );
}

function MeetingRows({
    meetings,
    onClick,
    showDate,
}: {
    meetings: Array<{ _id: string; meetingDate: string; groupName?: string; studentName?: string; projectTitle?: string }>;
    onClick: () => void;
    showDate?: boolean;
}) {
    return (
        <div className="space-y-2">
            {meetings.map(m => (
                <button
                    key={m._id}
                    type="button"
                    onClick={onClick}
                    className="flex w-full items-center justify-between rounded-lg border border-border bg-surfaceAlt p-2.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                    <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text">
                            {m.groupName || m.studentName || 'Meeting'}
                        </p>
                        <p className="truncate text-xs text-textSecondary">{m.projectTitle}</p>
                    </div>
                    {showDate && (
                        <span className="ml-2 shrink-0 text-xs text-textSecondary">
                            {new Date(m.meetingDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        </span>
                    )}
                </button>
            ))}
        </div>
    );
}
