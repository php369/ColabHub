import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWindowManagement } from './hooks/useWindowManagement';
import { useGradeRelease } from './hooks/useGradeRelease';
import { useTermTracks } from './hooks/useTermTracks';
import { ControlPanelLanding } from './components/Dashboard/ControlPanelLanding';
import { GradeReleaseSection } from './components/Dashboard/GradeReleaseSection';
import { ConfirmationModal } from '../../../components/ui/ConfirmationModal';
import { SkeletonStatRow, SkeletonList } from '../../../components/ui/skeletons';
import { TrackOption } from './types';
import { toast } from 'sonner';

export function ControlPanelHome() {
    const navigate = useNavigate();
    // P9A.1: both hooks are cache-backed queries that fetch themselves —
    // no fetch-on-mount effects, so tab returns render instantly from cache.
    const { windows, windowsLoading } = useWindowManagement();
    const { trackOptions, loading: tracksLoading } = useTermTracks();

    // Grade Release Logic
    const {
        releasedGrades,
        checkReleasedGrades,
        releaseGrades,
        isGradeReleaseWindowActive
    } = useGradeRelease();

    const [showGradeReleaseModal, setShowGradeReleaseModal] = useState(false);
    const [gradeReleaseTrack, setGradeReleaseTrack] = useState<TrackOption | null>(null);

    useEffect(() => {
        if (trackOptions.length > 0) {
            checkReleasedGrades(trackOptions);
        }
    }, [trackOptions, checkReleasedGrades]);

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
            <div className="space-y-6">
                <SkeletonStatRow count={3} className="lg:grid-cols-3" />
                <SkeletonList count={3} />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Grade Release Section - Only when active */}
            {isGradeReleaseWindowActive(windows) && (
                <div className="mb-6">
                    <GradeReleaseSection
                        trackOptions={trackOptions}
                        releasedGrades={releasedGrades}
                        onReleaseGrades={handleReleaseFinalGrades}
                    />
                </div>
            )}

            <ControlPanelLanding
                windows={windows}
                onManageWindows={() => navigate('windows')}
                onManagePanels={() => navigate('panels')}
                onManageExtensions={() => navigate('extensions')}
                onManageExports={() => navigate('exports')}
                onManageAnalytics={() => navigate('analytics')}
            />

            {/* Grade Release Confirmation Modal */}
            <ConfirmationModal
                isOpen={showGradeReleaseModal}
                onClose={() => {
                    setShowGradeReleaseModal(false);
                    setGradeReleaseTrack(null);
                }}
                onConfirm={confirmGradeRelease}
                title="Release Final Grades"
                message={`Are you sure you want to release FINAL grades for ${gradeReleaseTrack?.label ?? ''}?`}
                details={`This will make all completed evaluations (${gradeReleaseTrack?.track.dom.components.map(c => c.name).join(', ') || 'all assessment components'}) visible to students. This action cannot be undone.`}
                confirmText="Yes, Release Grades"
                cancelText="Cancel"
                type="warning"
            />
        </div>
    );
}
