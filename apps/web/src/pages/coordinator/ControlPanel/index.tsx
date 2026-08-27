import { Routes, Route } from 'react-router-dom';
import { LayoutGrid } from 'lucide-react';

// Components
import { useRouteTransitionLocation } from '../../../contexts/RouteTransitionContext';
import { useInstituteScope, useDefaultInstituteSelection, InstituteScopeProvider } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageEmptyRegion, PageRoot } from '../../../components/layout/PageEmptyRegion';
import { DashboardPageSkeleton } from '../../../components/common/DashboardSkeletons';
import { EmptyState } from '../../../components/ui/EmptyState';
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
 * Coordinators are pinned to their own institute (`useInstituteScope()`
 * resolves it from the session automatically, no picker). Admin has no
 * institute of its own (GD8) — same as `AdminTermPlan`:
 * `InstituteScopeProvider` mounted here, scoped to this page family via its
 * `storageKey="control"` (see the hook's own doc for why that scoping —
 * rather than plain component state — is what makes the pick survive
 * navigating between Control Panel's own sub-pages), and
 * `useDefaultInstituteSelection` auto-picks the first one on a fresh session
 * before any sub-route renders.
 */
export function ControlPanel() {
  return (
    <InstituteScopeProvider storageKey="control">
      <ControlPanelRoutes />
    </InstituteScopeProvider>
  );
}

function ControlPanelRoutes() {
  const location = useRouteTransitionLocation((pathname) => pathname.includes('/control'));
  const scope = useInstituteScope();
  const { rootLabel } = useControlPanelBase();
  // ControlPanel is shared between coordinator and admin (both hit this same
  // component) — `GET /institutes/admin` is admin-only, so this must not
  // fire for a coordinator (who already has `instituteId` from their own
  // session and never reaches the branch below that needs it), same
  // `enabled` guard G7's FeedbackPage uses.
  const { institutes, loading } = useActiveInstitutes(scope.isAdminScope);
  useDefaultInstituteSelection(scope, institutes, loading);

  if (!scope.instituteId) {
    if (loading) {
      return <DashboardPageSkeleton />;
    }
    return (
      <PageRoot>
        <PageHeader title={rootLabel} icon={<LayoutGrid className="w-6 h-6" />} iconVariant="bare" />
        <PageEmptyRegion variant="belowHeader">
          <EmptyState
            variant="empty"
            title="No active institutes yet"
            description="Approve an institute enrolment request first — see Institute Enrolments."
          />
        </PageEmptyRegion>
      </PageRoot>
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