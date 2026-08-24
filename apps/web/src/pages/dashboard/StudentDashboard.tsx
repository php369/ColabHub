import { useNavigate } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { api } from '../../utils/api';
import { toast } from 'sonner';
import { toastAfterClose } from '../../hooks/ui/toastAfterClose';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { StudentPanelCard } from './StudentPanelCard';
import { ApplicationsSection } from './studentHome/ApplicationsSection';
import { PriorityAction } from './studentHome/PriorityAction';
import { StudentMetrics } from './studentHome/StudentMetrics';
import { TrackWorkspace } from './studentHome/TrackWorkspace';
import type { TrackSummary } from './studentHome/types';
import { getPriorityAction } from './studentHome/utils';
import type { StudentEvaluationRecord } from '../../hooks/api/useMyEvaluations';

interface StudentDashboardProps {
    user: { id?: string; _id?: string } | null;
    dashboardData: {
        tracks?: TrackSummary[];
        applications?: unknown[];
        studentStatus?: { applicationsCount?: number; approvedApplications?: number };
    } | null;
    /** Published, visibility-gated evaluation results — undefined while loading. */
    evaluations?: StudentEvaluationRecord[];
    refreshData: () => void;
}

/**
 * Student home — lifecycle-aware command centre. One workspace per active
 * track enrollment (D3: a student can hold more than one at once).
 */
export function StudentDashboard({ user, dashboardData, evaluations, refreshData }: StudentDashboardProps) {
    const navigate = useNavigate();
    const tracks: TrackSummary[] = dashboardData?.tracks ?? [];
    const applications = (dashboardData?.applications ?? []) as Parameters<typeof ApplicationsSection>[0]['applications'];
    const [memberToRemove, setMemberToRemove] = useState<{ groupId: string; id: string; name: string } | null>(null);
    const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string | null>(null);

    const activeEnrollmentId = useMemo(() => {
        if (selectedEnrollmentId && tracks.some(t => t.enrollmentId === selectedEnrollmentId)) {
            return selectedEnrollmentId;
        }
        return tracks[0]?.enrollmentId ?? null;
    }, [tracks, selectedEnrollmentId]);

    const selectedTrack = tracks.find(t => t.enrollmentId === activeEnrollmentId) ?? null;
    const trackPickerOptions = tracks.map(t => ({
        value: t.enrollmentId,
        label: t.trackLabel || t.trackCode || 'Your track',
    }));

    const userId = user?.id ?? user?._id;
    const groupCount = tracks.filter(t => t.group).length;
    const priorityAction = getPriorityAction(tracks);

    const handleRemoveMember = async (groupId: string, memberId: string) => {
        try {
            const response = await api.post(`/groups/${groupId}/remove-member`, { memberId });
            if (response.success) {
                toastAfterClose('Member removed');
                refreshData();
            } else {
                toast.error('Failed to remove member');
            }
        } catch (error: unknown) {
            const message = (error as { response?: { data?: { error?: { message?: string } } } })
                ?.response?.data?.error?.message;
            toast.error(message || 'Failed to remove member');
        } finally {
            setMemberToRemove(null);
        }
    };

    const showMetrics = tracks.length > 0 || applications.length > 0;
    const hasAssignedProject = tracks.some(t => t.project);

    return (
        <div className="space-y-8 pb-4">
            <ConfirmDialog
                open={!!memberToRemove}
                onOpenChange={(open) => !open && setMemberToRemove(null)}
                title="Remove member"
                description={`Are you sure you want to remove ${memberToRemove?.name} from the group?`}
                confirmText="Remove"
                destructive
                onConfirm={() => memberToRemove && handleRemoveMember(memberToRemove.groupId, memberToRemove.id)}
            />

            {priorityAction && (
                <PriorityAction
                    label={priorityAction.label}
                    description={priorityAction.description}
                    href={priorityAction.href}
                    actionLabel={priorityAction.actionLabel}
                />
            )}

            <StudentPanelCard />

            {showMetrics && (
                <StudentMetrics
                    trackCount={tracks.length}
                    groupCount={groupCount}
                    applicationCount={dashboardData?.studentStatus?.applicationsCount ?? applications.length}
                    approvedCount={dashboardData?.studentStatus?.approvedApplications ?? 0}
                />
            )}

            {tracks.length === 0 ? (
                <EmptyState
                    variant="not-yet-open"
                    theme="indigo"
                    size="lg"
                    icon={GraduationCap}
                    subtitle="Home"
                    title="No active enrolment"
                    description="You don't have an active enrolment in any track this term yet."
                    subDescription="When eligibility is uploaded for a track, it will appear here."
                />
            ) : selectedTrack ? (
                <TrackWorkspace
                    key={selectedTrack.enrollmentId}
                    track={selectedTrack}
                    evaluation={evaluations?.find(e => e.trackId === selectedTrack.trackId)}
                    userId={userId}
                    trackPickerOptions={trackPickerOptions}
                    selectedTrackKey={activeEnrollmentId ?? undefined}
                    onTrackPickerChange={setSelectedEnrollmentId}
                    onNavigateToApplication={() => navigate('/dashboard/application')}
                    suppressApplicationCta={
                        !!priorityAction &&
                        priorityAction.href === '/dashboard/application' &&
                        !selectedTrack.applicationPath &&
                        !selectedTrack.group
                    }
                    onRequestRemoveMember={(id, name) =>
                        selectedTrack.group && setMemberToRemove({ groupId: selectedTrack.group._id, id, name })
                    }
                />
            ) : null}

            {!hasAssignedProject && (
                <ApplicationsSection applications={applications} />
            )}
        </div>
    );
}
