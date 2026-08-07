import { useNavigate } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { useWindowManagement } from './hooks/useWindowManagement';
import { useControlPanelBase } from './useControlPanelBase';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { ControlPanelLanding } from './components/Dashboard/ControlPanelLanding';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { SkeletonStatRow, SkeletonList } from '../../../components/ui/skeletons';

export function ControlPanelHome() {
    const navigate = useNavigate();
    const { rootLabel } = useControlPanelBase();
    const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
    // P9A.1: cache-backed query that fetches itself — no fetch-on-mount
    // effects, so tab returns render instantly from cache.
    const { windows, windowsLoading } = useWindowManagement(instituteId);

    // G8: admin's only way back to the institute picker without leaving
    // Control Panel entirely (same pattern as TermPlan's TermListPage).
    const switchInstituteAction = isAdminScope ? (
        <Button variant="outline" onClick={() => setInstituteId(null)}>
            <Building2 className="w-4 h-4 mr-2" />
            Switch institute
        </Button>
    ) : undefined;

    // First-ever load only (no cached data): shaped skeleton instead of
    // rendering the landing with zero-counts that pop in a beat later (O4).
    if (windowsLoading) {
        return (
            <>
                <PageHeader title={rootLabel} description="Manage semester windows, evaluation panels, extensions, exports, and analytics." actions={switchInstituteAction} />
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
            <PageHeader title={rootLabel} description="Manage semester windows, evaluation panels, extensions, exports, and analytics." actions={switchInstituteAction} />

            <div className="lg:px-6 lg:pb-6">
                <div className="max-w-6xl mx-auto space-y-6">
                    <ControlPanelLanding
                        windows={windows}
                        onManageWindows={() => navigate('windows')}
                        onManagePanels={() => navigate('panels')}
                        onManageExtensions={() => navigate('extensions')}
                        onManageExports={() => navigate('exports')}
                        onManageAnalytics={() => navigate('analytics')}
                        onManageGrades={() => navigate('grades')}
                    />
                </div>
            </div>
        </>
    );
}
