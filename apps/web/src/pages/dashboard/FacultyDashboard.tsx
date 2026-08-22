import type { ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    FileText, CalendarClock, Users, ClipboardCheck, Video, RefreshCcw,
    GraduationCap, ArrowRight, MapPin, ClipboardList, Upload, Inbox,
} from 'lucide-react';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Badge } from '../../components/ui/Badge';
import { Progress } from '../../components/ui/Progress';
import { EmptyState } from '../../components/ui/EmptyState';
import { DomDistribution } from '../../components/DomDistribution';
import { RubricsViewer } from '../../components/RubricsViewer';
import { WindowStatusRow, type WindowPillItem } from '../../components/common/WindowStatusRow';
import type { FacultyDashboardData, FacultyDashboardProposalWindow, FacultyDashboardWindow } from '../../hooks/api/useFacultyDashboard';

function proposalWindowLabel(w: FacultyDashboardProposalWindow): string {
    return `${w.trackLabel || w.trackCode || 'Track'} — proposal window`;
}

function applicationWindowLabel(w: FacultyDashboardWindow): string {
    return `${w.trackLabel || w.trackCode || 'Track'} — application window`;
}

function submissionWindowLabel(w: FacultyDashboardWindow): string {
    return `${w.trackLabel || w.trackCode || 'Track'} — ${w.componentName || 'Submission'} window`;
}

function assessmentWindowLabel(w: FacultyDashboardWindow): string {
    return `${w.trackLabel || w.trackCode || 'Track'} — ${w.componentName || 'Assessment'} window`;
}

interface FacultyDashboardProps {
    data: FacultyDashboardData | null;
}

export function FacultyDashboard({ data }: FacultyDashboardProps) {
    const navigate = useNavigate();

    if (!data) return null;

    const hasSupervision = data.tracks.length > 0;

    const proposalWindowItems: WindowPillItem[] = data.proposalWindows.map(w => ({
        key: w.trackId,
        label: proposalWindowLabel(w),
        state: w.state,
        date: w.state === 'upcoming' ? w.startDate : w.endDate,
    }));

    const applicationWindowItems: WindowPillItem[] = data.applicationWindows.map(w => ({
        key: w.trackId,
        label: applicationWindowLabel(w),
        state: w.state,
        date: w.state === 'upcoming' ? w.startDate : w.endDate,
    }));

    const submissionWindowItems: WindowPillItem[] = data.submissionWindows.map(w => ({
        key: `${w.trackId}-${w.componentKey ?? 'submission'}`,
        label: submissionWindowLabel(w),
        state: w.state,
        date: w.state === 'upcoming' ? w.startDate : w.endDate,
    }));

    const assessmentWindowItems: WindowPillItem[] = data.assessmentWindows.map(w => ({
        key: `${w.trackId}-${w.componentKey ?? 'assessment'}`,
        label: assessmentWindowLabel(w),
        state: w.state,
        date: w.state === 'upcoming' ? w.startDate : w.endDate,
    }));

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
            {proposalWindowItems.length > 0 && (
                <SurfaceCard static className="p-4">
                    <WindowStatusRow items={proposalWindowItems} leadingIcon={ClipboardList} />
                </SurfaceCard>
            )}

            {applicationWindowItems.length > 0 && (
                <SurfaceCard static className="p-4">
                    <WindowStatusRow items={applicationWindowItems} leadingIcon={FileText} />
                </SurfaceCard>
            )}

            {submissionWindowItems.length > 0 && (
                <SurfaceCard static className="p-4">
                    <WindowStatusRow items={submissionWindowItems} leadingIcon={Upload} />
                </SurfaceCard>
            )}

            {assessmentWindowItems.length > 0 && (
                <SurfaceCard static className="p-4">
                    <WindowStatusRow items={assessmentWindowItems} leadingIcon={ClipboardCheck} />
                </SurfaceCard>
            )}

            <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-4">
                <StatTile
                    icon={FileText}
                    label="Pending applications"
                    value={data.pendingApplications.total}
                    accent="indigo"
                    delay={0}
                    onClick={() => navigate('/dashboard/faculty/applications?tab=applications&status=pending')}
                />
                <StatTile
                    icon={ClipboardCheck}
                    label="MoM awaiting review"
                    value={data.pendingMomApprovals.total}
                    accent="amber"
                    delay={60}
                    onClick={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                />
                <StatTile
                    icon={Video}
                    label="Upcoming meetings"
                    value={data.meetings.upcomingCount}
                    accent="emerald"
                    delay={120}
                    onClick={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                />
                <StatTile
                    icon={Users}
                    label="Panel duties"
                    value={data.panelDuties.assignmentCount}
                    accent="violet"
                    delay={180}
                    onClick={() => navigate('/dashboard/faculty/panels')}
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

            {!hasSupervision ? (
                <EmptyState
                    variant="empty"
                    theme="indigo"
                    size="lg"
                    icon={GraduationCap}
                    subtitle="Home"
                    title="No assigned projects yet"
                    description="Once a student or group is assigned to one of your projects, they will appear here."
                />
            ) : (
                <div
                    className="grid grid-cols-1 gap-4 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none lg:grid-cols-2"
                    style={{ animationDelay: '150ms', animationDuration: '450ms' }}
                >
                    <SurfaceCard static className="p-6">
                        <div className="mb-4 flex items-center gap-2">
                            <Users className="h-4 w-4 text-primary" />
                            <h3 className="text-sm font-semibold text-text">Supervised this term</h3>
                        </div>
                        <div className="space-y-3">
                            {data.tracks.map(t => (
                                <div key={t.trackId} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surfaceAlt p-3">
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-medium text-text">{t.trackLabel || t.trackCode || 'Track'}</p>
                                        <p className="text-xs text-textSecondary">
                                            {t.supervisedGroupCount} group{t.supervisedGroupCount === 1 ? '' : 's'} · {t.supervisedSoloCount} solo · {t.projectCount} project{t.projectCount === 1 ? '' : 's'}
                                        </p>
                                    </div>
                                    <Badge variant="secondary" size="sm" className="shrink-0">{t.projectCount}</Badge>
                                </div>
                            ))}
                        </div>
                    </SurfaceCard>

                    <SurfaceCard
                        className="cursor-pointer p-6"
                        onClick={() => navigate(`/dashboard/faculty/assessment${data.gradingProgress[0] ? `?trackId=${data.gradingProgress[0].trackId}` : ''}`)}
                    >
                        <div className="mb-4 flex items-center gap-2">
                            <ClipboardCheck className="h-4 w-4 text-primary" />
                            <h3 className="text-sm font-semibold text-text">Grading progress</h3>
                        </div>
                        {data.gradingProgress.length === 0 ? (
                            <EmptyState
                                variant="empty"
                                size="sm"
                                icon={Inbox}
                                title="Nothing to grade yet"
                                description="Internal components will appear here once students submit work."
                            />
                        ) : (
                            <div className="space-y-3">
                                {data.gradingProgress.map(g => (
                                    <div key={`${g.trackId}-${g.componentKey}`}>
                                        <div className="mb-1 flex items-center justify-between text-xs">
                                            <span className="font-medium text-text">{g.componentName}</span>
                                            <span className="text-textSecondary">{g.graded} / {g.total}</span>
                                        </div>
                                        <Progress value={g.graded} max={g.total || 1} variant={g.graded === g.total ? 'success' : 'default'} className="h-1.5" />
                                    </div>
                                ))}
                            </div>
                        )}
                    </SurfaceCard>

                    <MeetingListCard
                        title="Awaiting MoM review"
                        icon={ClipboardCheck}
                        meetings={data.pendingMomApprovals.recent}
                        emptyTitle="Nothing pending review"
                        emptyDescription="Meeting minutes you need to approve will appear here."
                        onSeeAll={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                    />

                    <MeetingListCard
                        title="Upcoming meetings"
                        icon={CalendarClock}
                        meetings={data.meetings.upcoming}
                        emptyTitle="No meetings scheduled"
                        emptyDescription="Scheduled meetings with your students will appear here."
                        onSeeAll={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                        showDate
                    />
                </div>
            )}

            {hasSupervision && data.tracks.some(t => t.dom?.components?.length > 0) && (
                <div className="space-y-4">
                    {data.tracks.filter(t => t.dom?.components?.length > 0).map(t => (
                        <SurfaceCard key={t.trackId} static className="p-6">
                            <h3 className="mb-4 text-sm font-semibold text-text">
                                {t.trackLabel || t.trackCode || 'Track'} — grading reference
                            </h3>
                            <DomDistribution dom={t.dom} />
                            <RubricsViewer components={t.dom.components} className="pt-4" />
                        </SurfaceCard>
                    ))}
                </div>
            )}

            {data.panelDuties.assignmentCount > 0 && (
                <SurfaceCard
                    className="flex cursor-pointer items-center justify-between gap-4 p-4"
                    onClick={() => navigate('/dashboard/faculty/panels')}
                >
                    <div className="flex items-center gap-3">
                        <MapPin className="h-5 w-5 shrink-0 text-chart-4" />
                        <p className="text-sm font-medium text-text">
                            {data.panelDuties.assignmentCount} panel evaluation{data.panelDuties.assignmentCount === 1 ? '' : 's'} across {data.panelDuties.publishedPanelCount} published panel{data.panelDuties.publishedPanelCount === 1 ? '' : 's'}
                            {data.panelDuties.nextDate && ` — next on ${new Date(data.panelDuties.nextDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`}
                        </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-textSecondary" />
                </SurfaceCard>
            )}
        </div>
    );
}

function StatTile({ icon: Icon, label, value, accent, onClick, delay = 0 }: {
    icon: ComponentType<{ className?: string }>;
    label: string;
    value: number;
    accent: 'indigo' | 'amber' | 'emerald' | 'violet';
    onClick: () => void;
    delay?: number;
}) {
    const accentClasses = {
        indigo: 'text-info bg-info/10',
        amber: 'text-warning bg-warning/10',
        emerald: 'text-success bg-success/10',
        violet: 'text-chart-4 bg-chart-4/10',
    } as const;

    return (
        <SurfaceCard
            className="cursor-pointer p-3 animate-in fade-in slide-in-from-bottom-1 fill-mode-both motion-reduce:animate-none md:p-6"
            style={{ animationDelay: `${delay}ms`, animationDuration: '400ms' }}
            onClick={onClick}
        >
            <div className={`mb-2 inline-flex rounded-lg p-2 md:mb-4 md:rounded-lg md:p-3 ${accentClasses[accent]}`}>
                <Icon className="h-4 w-4 md:h-6 md:w-6" />
            </div>
            <p className="text-xl font-semibold tracking-tight text-text md:text-3xl">{value}</p>
            <p className="mt-1 text-[10px] font-medium text-textSecondary md:text-sm">{label}</p>
        </SurfaceCard>
    );
}

function MeetingListCard({ title, icon: Icon, meetings, emptyTitle, emptyDescription, onSeeAll, showDate }: {
    title: string;
    icon: ComponentType<{ className?: string }>;
    meetings: Array<{ _id: string; meetingDate: string; groupName?: string; studentName?: string; projectTitle?: string }>;
    emptyTitle: string;
    emptyDescription: string;
    onSeeAll: () => void;
    showDate?: boolean;
}) {
    return (
        <SurfaceCard static className="p-6">
            <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-semibold text-text">{title}</h3>
                </div>
                {meetings.length > 0 && (
                    <button type="button" onClick={onSeeAll} className="text-xs font-medium text-primary hover:underline">See all</button>
                )}
            </div>
            {meetings.length === 0 ? (
                <EmptyState variant="empty" size="sm" icon={Inbox} title={emptyTitle} description={emptyDescription} />
            ) : (
                <div className="space-y-2">
                    {meetings.map(m => (
                        <button
                            key={m._id}
                            type="button"
                            onClick={onSeeAll}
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
            )}
        </SurfaceCard>
    );
}
