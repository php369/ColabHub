import { useNavigate } from 'react-router-dom';
import {
    FileText, CalendarClock, Users, ClipboardCheck, Video, RefreshCcw,
    GraduationCap, ArrowRight, MapPin,
} from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { Progress } from '../../components/ui/Progress';
import { EmptyState } from '../../components/ui/EmptyState';
import { DomDistribution } from '../../components/DomDistribution';
import { RubricsViewer } from '../../components/RubricsViewer';
import type { FacultyDashboardData } from '../../hooks/api/useFacultyDashboard';

interface FacultyDashboardProps {
    data: FacultyDashboardData | null;
}

/**
 * P9A.5 — the faculty home page becomes an action queue, not a stub. Every
 * card deep-links to the filtered surface that resolves it (query params
 * read once on mount by the target page — see AssessmentPage/MeetingsPage/
 * FacultyApplicationsPage). One aggregate query (`useFacultyDashboard`)
 * feeds the whole page — no per-card fan-out fetches.
 */
export function FacultyDashboard({ data }: FacultyDashboardProps) {
    const navigate = useNavigate();

    if (!data) return null;

    const hasSupervision = data.tracks.length > 0;

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                    icon={FileText}
                    label="Pending Applications"
                    value={data.pendingApplications.total}
                    accent="indigo"
                    delay={0}
                    onClick={() => navigate('/dashboard/faculty/applications?tab=applications&status=pending')}
                />
                <StatTile
                    icon={ClipboardCheck}
                    label="MoM Awaiting Review"
                    value={data.pendingMomApprovals.total}
                    accent="amber"
                    delay={60}
                    onClick={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                />
                <StatTile
                    icon={Video}
                    label="Upcoming Meetings"
                    value={data.meetings.upcomingCount}
                    accent="emerald"
                    delay={120}
                    onClick={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                />
                <StatTile
                    icon={Users}
                    label="Panel Duties"
                    value={data.panelDuties.assignmentCount}
                    accent="violet"
                    delay={180}
                    onClick={() => navigate('/dashboard/faculty/panels')}
                />
            </div>

            {(data.pendingRescheduleCount > 0 || data.pendingMeetingRequestCount > 0) && (
                <GlassCard
                    className="p-4 flex items-center justify-between gap-4 cursor-pointer border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20"
                    onClick={() => navigate('/dashboard/faculty/applications?tab=meetings')}
                >
                    <div className="flex items-center gap-3">
                        <RefreshCcw className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                            {data.pendingMeetingRequestCount > 0 && `${data.pendingMeetingRequestCount} meeting request${data.pendingMeetingRequestCount === 1 ? '' : 's'} awaiting a slot`}
                            {data.pendingMeetingRequestCount > 0 && data.pendingRescheduleCount > 0 && ' · '}
                            {data.pendingRescheduleCount > 0 && `${data.pendingRescheduleCount} reschedule request${data.pendingRescheduleCount === 1 ? '' : 's'} pending`}
                        </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                </GlassCard>
            )}

            {!hasSupervision ? (
                <EmptyState
                    variant="empty"
                    icon={GraduationCap}
                    title="No assigned projects yet"
                    description="Once a student or group is assigned to one of your projects, they'll show up here."
                />
            ) : (
                <div
                    className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-in fade-in slide-in-from-bottom-2 fill-mode-both"
                    style={{ animationDelay: '150ms', animationDuration: '450ms' }}
                >
                    <GlassCard className="p-6">
                        <div className="flex items-center gap-2 mb-4">
                            <Users className="w-4 h-4 text-primary" />
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Supervised This Term</h3>
                        </div>
                        <div className="space-y-3">
                            {data.tracks.map(t => (
                                <div key={t.trackId} className="flex items-center justify-between p-3 rounded-lg bg-slate-50/60 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                                    <div>
                                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{t.trackLabel || t.trackCode || 'Track'}</p>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            {t.supervisedGroupCount} group{t.supervisedGroupCount === 1 ? '' : 's'} · {t.supervisedSoloCount} solo · {t.projectCount} project{t.projectCount === 1 ? '' : 's'}
                                        </p>
                                    </div>
                                    <Badge variant="secondary" size="sm">{t.projectCount}</Badge>
                                </div>
                            ))}
                        </div>
                    </GlassCard>

                    <GlassCard
                        className="p-6 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate(`/dashboard/faculty/assessment${data.gradingProgress[0] ? `?trackId=${data.gradingProgress[0].trackId}` : ''}`)}
                    >
                        <div className="flex items-center gap-2 mb-4">
                            <ClipboardCheck className="w-4 h-4 text-primary" />
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Grading Progress</h3>
                        </div>
                        {data.gradingProgress.length === 0 ? (
                            <p className="text-sm text-slate-500 dark:text-slate-400">No internal components to grade yet.</p>
                        ) : (
                            <div className="space-y-3">
                                {data.gradingProgress.map(g => (
                                    <div key={`${g.trackId}-${g.componentKey}`}>
                                        <div className="flex items-center justify-between text-xs mb-1">
                                            <span className="font-medium text-slate-700 dark:text-slate-300">{g.componentName}</span>
                                            <span className="text-slate-500 dark:text-slate-400">{g.graded} / {g.total}</span>
                                        </div>
                                        <Progress value={g.graded} max={g.total || 1} variant={g.graded === g.total ? 'success' : 'default'} className="h-1.5" />
                                    </div>
                                ))}
                            </div>
                        )}
                    </GlassCard>

                    <MeetingListCard
                        title="Awaiting MoM Review"
                        icon={ClipboardCheck}
                        meetings={data.pendingMomApprovals.recent}
                        emptyLabel="Nothing pending review."
                        onSeeAll={() => navigate('/dashboard/faculty/meetings?tab=logs&sub=pending')}
                    />

                    <MeetingListCard
                        title="Upcoming Meetings"
                        icon={CalendarClock}
                        meetings={data.meetings.upcoming}
                        emptyLabel="No meetings scheduled."
                        onSeeAll={() => navigate('/dashboard/faculty/meetings?tab=meetings&sub=upcoming')}
                        showDate
                    />
                </div>
            )}

            {hasSupervision && data.tracks.some(t => t.dom?.components?.length > 0) && (
                <div className="space-y-4">
                    {data.tracks.filter(t => t.dom?.components?.length > 0).map(t => (
                        <GlassCard key={t.trackId} className="p-6">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
                                {t.trackLabel || t.trackCode || 'Track'} — Grading Reference
                            </h3>
                            <DomDistribution dom={t.dom} />
                            <RubricsViewer components={t.dom.components} className="pt-4" />
                        </GlassCard>
                    ))}
                </div>
            )}

            {data.panelDuties.assignmentCount > 0 && (
                <GlassCard
                    className="p-4 flex items-center justify-between gap-4 cursor-pointer"
                    onClick={() => navigate('/dashboard/faculty/panels')}
                >
                    <div className="flex items-center gap-3">
                        <MapPin className="w-5 h-5 text-violet-500 shrink-0" />
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                            {data.panelDuties.assignmentCount} panel evaluation{data.panelDuties.assignmentCount === 1 ? '' : 's'} across {data.panelDuties.publishedPanelCount} published panel{data.panelDuties.publishedPanelCount === 1 ? '' : 's'}
                            {data.panelDuties.nextDate && ` — next on ${new Date(data.panelDuties.nextDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}`}
                        </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </GlassCard>
            )}
        </div>
    );
}

function StatTile({ icon: Icon, label, value, accent, onClick, delay = 0 }: {
    icon: any; label: string; value: number;
    accent: 'indigo' | 'amber' | 'emerald' | 'violet';
    onClick: () => void;
    delay?: number;
}) {
    const accentClasses = {
        indigo: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/30',
        amber: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30',
        emerald: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30',
        violet: 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/30',
    } as const;

    return (
        <GlassCard
            className="p-5 cursor-pointer hover:shadow-md transition-shadow animate-in fade-in slide-in-from-bottom-1 fill-mode-both"
            style={{ animationDelay: `${delay}ms`, animationDuration: '400ms' }}
            onClick={onClick}
        >
            <div className={`inline-flex p-2 rounded-lg mb-3 ${accentClasses[accent]}`}>
                <Icon className="w-4 h-4" />
            </div>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{label}</p>
        </GlassCard>
    );
}

function MeetingListCard({ title, icon: Icon, meetings, emptyLabel, onSeeAll, showDate }: {
    title: string;
    icon: any;
    meetings: Array<{ _id: string; meetingDate: string; groupName?: string; studentName?: string; projectTitle?: string }>;
    emptyLabel: string;
    onSeeAll: () => void;
    showDate?: boolean;
}) {
    return (
        <GlassCard className="p-6">
            <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
                </div>
                {meetings.length > 0 && (
                    <button onClick={onSeeAll} className="text-xs font-medium text-primary hover:underline">See all</button>
                )}
            </div>
            {meetings.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">{emptyLabel}</p>
            ) : (
                <div className="space-y-2">
                    {meetings.map(m => (
                        <button
                            key={m._id}
                            onClick={onSeeAll}
                            className="w-full text-left flex items-center justify-between p-2.5 rounded-lg bg-slate-50/60 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 hover:bg-slate-100/60 dark:hover:bg-slate-800/60 transition-colors"
                        >
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {m.groupName || m.studentName || 'Meeting'}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{m.projectTitle}</p>
                            </div>
                            {showDate && (
                                <span className="text-xs text-slate-400 shrink-0 ml-2">
                                    {new Date(m.meetingDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            )}
        </GlassCard>
    );
}
