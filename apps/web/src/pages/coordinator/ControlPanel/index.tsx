import { Routes, Route } from 'react-router-dom';
import { LayoutGrid } from 'lucide-react';

// Components
import { useRouteTransitionLocation } from '../../../contexts/RouteTransitionContext';
import { useInstituteScope, InstituteScopeProvider } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstitutePickerGrid } from '../../../components/admin/InstitutePickerGrid';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useControlPanelBase } from './useControlPanelBase';

// Pages
import { ControlPanelHome } from './ControlPanelHome';
import { ManageWindowsPage } from './ManageWindowsPage';
import { SemesterPlanWizardPage } from './SemesterPlanWizardPage';
import { IndividualWindowWizardPage } from './IndividualWindowWizardPage';
import { PanelsPage } from './PanelsPage';
import { ExtensionApprovalsPage } from './ExtensionApprovalsPage';
import { ExportsPage } from './ExportsPage';
import { AnalyticsPage } from './AnalyticsPage';
import { GradeReleasePage } from './GradeReleasePage';

/**
 * Each sub-page below owns its own `PageHeader` (title/breadcrumb/actions) —
 * D7.3 moved the breadcrumb logic that used to live here (one shared
 * `Breadcrumb` above a nested `<Routes>`) down into each page via
 * `useControlPanelBase`, so this is now a plain route switcher with no chrome
 * of its own, matching every other route in the app.
 *
 * G8: coordinators are pinned to their own institute (`useInstituteScope()`
 * resolves it from the session automatically, no picker). Admin has no
 * institute of its own (GD8) — same gate TermPlan (`AdminTermPlan`) uses:
 * `InstituteScopeProvider` mounted here so the pick is page-scoped (leaving
 * Control Panel for another admin page and coming back asks again), and no
 * sub-route renders until one is selected.
 */
export function ControlPanel() {
  return (
    <InstituteScopeProvider>
      <ControlPanelRoutes />
    </InstituteScopeProvider>
  );
}

function ControlPanelRoutes() {
  const location = useRouteTransitionLocation((pathname) => pathname.includes('/control'));
  const { instituteId, setInstituteId, isAdminScope } = useInstituteScope();
  const { rootLabel } = useControlPanelBase();
  // ControlPanel is shared between coordinator and admin (both hit this same
  // component) — `GET /institutes/admin` is admin-only, so this must not
  // fire for a coordinator (who already has `instituteId` from their own
  // session and never reaches the branch below that needs it), same
  // `enabled` guard G7's FeedbackPage uses.
  const { institutes, loading } = useActiveInstitutes(isAdminScope);

  if (!instituteId) {
    return (
      <>
        <PageHeader
          title={rootLabel}
          description="Pick an institute to manage its windows, panels, and grades."
          icon={<LayoutGrid className="w-6 h-6" />}
        />
        <div className="lg:px-6 lg:pb-6">
          <div className="max-w-6xl mx-auto">
            <InstitutePickerGrid institutes={institutes} loading={loading} onSelect={setInstituteId} />
          </div>
        </div>
      </>
    );
  }

  return (
    <Routes location={location}>
      <Route index element={<ControlPanelHome />} />
      <Route path="windows" element={<ManageWindowsPage />} />
      <Route path="wizard" element={<SemesterPlanWizardPage />} />
      <Route path="individual" element={<IndividualWindowWizardPage />} />
      <Route path="panels" element={<PanelsPage />} />
      <Route path="extensions" element={<ExtensionApprovalsPage />} />
      <Route path="exports" element={<ExportsPage />} />
      <Route path="analytics" element={<AnalyticsPage />} />
      <Route path="grades" element={<GradeReleasePage />} />
    </Routes>
  );
}