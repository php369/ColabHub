import { Routes, Route } from 'react-router-dom';

// Components
import { useRouteTransitionLocation } from '../../../contexts/RouteTransitionContext';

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
 */
export function ControlPanel() {
  const location = useRouteTransitionLocation((pathname) => pathname.includes('/control'));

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