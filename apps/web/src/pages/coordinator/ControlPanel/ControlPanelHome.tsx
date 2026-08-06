import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWindowManagement } from './hooks/useWindowManagement';
import { useGradeRelease } from './hooks/useGradeRelease';
import { useTermTracks } from './hooks/useTermTracks';
import { useControlPanelBase } from './useControlPanelBase';
import { ControlPanelLanding } from './components/Dashboard/ControlPanelLanding';
import { GradeReleaseSection } from './components/Dashboard/GradeReleaseSection';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { PageHeader } from '../../../components/layout/PageHeader';
import { SkeletonStatRow, SkeletonList } from '../../../components/ui/skeletons';
import { TrackOption } from './types';
import { toast } from 'sonner';

export function ControlPanelHome() {
    const navigate = useNavigate();
    const { rootLabel } = useControlPanelBase();
    // P9A.1: both hooks are cache-backed queries that fetch themselves —
    // no fetch-on-mount effects, so tab returns render instantly from cache.
    const { windows, windowsLoading } = useWindowManagement();
    const { trackOptions, loading: tracksLoading } = useTermTracks();

    // Grade Release Logic — one cached query per track, driven directly off
    // trackOptions (P9A.7: no more imperative checkReleasedGrades effect).
    const {
        releasedGrades,
        releaseGrades,
    } = useGradeRelease(trackOptions);

    const [showGradeReleaseModal, setShowGradeReleaseModal] = useState(false);
    const [gradeReleaseTrack, setGradeReleaseTrack] = useState<TrackOption | null>(null);

    const handleReleaseFinalGrades = async (option: TrackOption) => {
        if (releasedGrades[option.track._id]) {
            toast.error(`Final grades for ${option.label} have already been released.`);
            return;
        }
        setGradeReleaseTrack(option);
        setShowGradeReleaseModal(true);
    };

    const confirmGradeRelease = async () => {
        if (!gradeReleaseTrack) return;
        await releaseGrades(gradeReleaseTrack.track._id);
        setShowGradeReleaseModal(false);
        setGradeReleaseTrack(null);
    };

    // First-ever load only (no cached data): shaped skeleton instead of
    // rendering the landing with zero-counts that pop in a beat later (O4).
    if (windowsLoading || tracksLoading) {
        return (
            <>
                <PageHeader title={rootLabel} description="Manage semester windows, evaluation panels, extensions, exports, and analytics." />
                <div className="lg:px-6 lg:pb-6">
                    <div className="max-w-6xl mx-auto space-y-6">
                        <SkeletonStatRow count={3} className="lg:grid-cols-3" />
                        <SkeletonList count={3} />
                    </div>
                </div>
            </>
        );
    }

    return (
        <>
            <PageHeader title={rootLabel} description="Manage semester windows, evaluation panels, extensions, exports, and analytics." />

            <div className="lg:px-6 lg:pb-6">
                <div className="max-w-6xl mx-auto space-y-6">
                    {/* Grade Release Section — no longer gated behind the (now-removed,
                        GD4) grade-release window type; the section self-manages via
                        releasedGrades (per-track disabled state, "No finalized tracks"
                        empty state), so it's always shown. */}
                    <div className="mb-6">
                        <GradeReleaseSection
                            trackOptions={trackOptions}
                            releasedGrades={releasedGrades}
                            onReleaseGrades={handleReleaseFinalGrades}
                        />
                    </div>

                    <ControlPanelLanding
                        windows={windows}
                        onManageWindows={() => navigate('windows')}
                        onManagePanels={() => navigate('panels')}
                        onManageExtensions={() => navigate('extensions')}
                        onManageExports={() => navigate('exports')}
                        onManageAnalytics={() => navigate('analytics')}
                    />
                </div>
            </div>

            {/* Grade Release Confirmation Dialog */}
            <ConfirmDialog
                open={showGradeReleaseModal}
                onOpenChange={(open) => {
                    setShowGradeReleaseModal(open);
                    if (!open) setGradeReleaseTrack(null);
                }}
                onConfirm={confirmGradeRelease}
                title="Release Final Grades"
                description={
                    <>
                        Are you sure you want to release FINAL grades for {gradeReleaseTrack?.label ?? ''}?
                        {' '}This will make all completed evaluations (
                        {gradeReleaseTrack?.track.dom.components.map(c => c.name).join(', ') || 'all assessment components'}
                        ) visible to students. This action cannot be undone.
                    </>
                }
                confirmText="Yes, Release Grades"
                cancelText="Cancel"
                destructive
            />
        </>
    );
}
