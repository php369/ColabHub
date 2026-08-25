import { useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    FileText, CalendarClock, ClipboardCheck, RefreshCcw, ArrowRight, MapPin, UserX, ChevronUp,
} from 'lucide-react';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Button } from '../../components/ui/Button';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import type { FacultyDashboardData } from '../../hooks/api/useFacultyDashboard';

/**
 * The faculty worklist — pending applications, MoM review, meetings, panel
 * duties and overdue check-ins. Shared by the faculty and coordinator homes,
 * since a coordinator is a faculty member with extra privilege and has the
 * same personal queue to work through.
 */
export function FacultyActionCards({ data }: { data: FacultyDashboardData }) {
    const navigate = useNavigate();
    const [showStale, setShowStale] = useState(false);

    const pendingApps = data.pendingApplications.total;
    const panelCount = data.panelDuties.assignmentCount;
    const staleCount = data.staleSupervision?.count ?? 0;

    return (
        <div className="space-y-8">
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

            {/* Overdue check-ins — accepted applications, solo or group, with no
                supervisor meeting logged in the last three weeks. */}
            {staleCount > 0 && (
                <SurfaceCard static className="p-5">
                    <button
                        type="button"
                        onClick={() => setShowStale(v => !v)}
                        className="flex w-full items-center justify-between gap-4 text-left"
                    >
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning">
                                <UserX className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-sm font-semibold text-text">
                                    {staleCount} overdue check-in{staleCount === 1 ? '' : 's'}
                                </p>
                                <p className="text-xs text-textSecondary">
                                    No meeting logged in the last three weeks
                                </p>
                            </div>
                        </div>
                        {showStale
                            ? <ChevronUp className="h-4 w-4 shrink-0 text-textSecondary" />
                            : <span className="shrink-0 text-xs font-medium text-primary">See which</span>}
                    </button>

                    {showStale && (
                        <ul className="mt-4 space-y-1.5 border-t border-border pt-3">
                            {data.staleSupervision.units.map(unit => (
                                <li key={unit.unitId} className="flex items-center justify-between gap-3 text-sm">
                                    <span className="truncate text-text">{unit.label}</span>
                                    <span className="shrink-0 text-xs text-textSecondary">
                                        {unit.lastMeetingDate
                                            ? `Last met ${new Date(unit.lastMeetingDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
                                            : 'Never met'}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </SurfaceCard>
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {data.pendingMomApprovals.recent.length === 0 ? (
                    <DashedEmptyRegion
                        icon={ClipboardCheck}
                        title="Nothing pending review"
                        description="Meeting minutes waiting for your approval will appear here."
                    />
                ) : (
                    <SectionCard
                        title="Awaiting MoM review"
                        icon={ClipboardCheck}
                        onSeeAll={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                        hasItems
                    >
                        <MeetingRows
                            meetings={data.pendingMomApprovals.recent}
                            onClick={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                        />
                    </SectionCard>
                )}

                {data.meetings.upcoming.length === 0 ? (
                    <DashedEmptyRegion
                        icon={CalendarClock}
                        title="No meetings scheduled"
                        description="Scheduled meetings with your students will appear here."
                    />
                ) : (
                    <SectionCard
                        title="Upcoming meetings"
                        icon={CalendarClock}
                        onSeeAll={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                        hasItems
                    >
                        <MeetingRows
                            meetings={data.meetings.upcoming}
                            onClick={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                            showDate
                        />
                    </SectionCard>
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
                <section>
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <h2 className="font-heading text-lg font-bold tracking-tight text-text">Pending applications</h2>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate('/dashboard/faculty/applications?tab=applications&status=pending')}
                            className="gap-1 text-xs text-textSecondary hover:text-text"
                        >
                            Review all
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                    </div>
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
                </section>
            )}

            {panelCount === 0 ? (
                <DashedEmptyRegion
                    icon={MapPin}
                    size="lg"
                    title="No panel duties yet"
                    description="External evaluation panels you sit on will appear here once assigned."
                />
            ) : (
                <section>
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <h2 className="font-heading text-lg font-bold tracking-tight text-text">Panel duties</h2>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate('/dashboard/faculty/panels')}
                            className="gap-1 text-xs text-textSecondary hover:text-text"
                        >
                            View panels
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                    </div>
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
                </section>
            )}
        </div>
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
