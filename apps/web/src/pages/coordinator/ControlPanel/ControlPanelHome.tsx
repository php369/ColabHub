import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWindowManagement } from './hooks/useWindowManagement';
import { useGradeRelease } from './hooks/useGradeRelease';
import { useTermTracks } from './hooks/useTermTracks';
import { ControlPanelLanding } from './components/Dashboard/ControlPanelLanding';
import { GradeReleaseSection } from './components/Dashboard/GradeReleaseSection';
import { ConfirmationModal } from '../../../components/ui/ConfirmationModal';
import { TrackOption } from './types';
import { toast } from 'sonner';

export function ControlPanelHome() {
    const navigate = useNavigate();
    const { windows, fetchWindows } = useWindowManagement();
    const { trackOptions, fetchActiveTermTracks } = useTermTracks();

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
        fetchWindows();
        fetchActiveTermTracks();
    }, [fetchWindows, fetchActiveTermTracks]);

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
