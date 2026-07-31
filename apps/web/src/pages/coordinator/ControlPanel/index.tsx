import { Routes, Route } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

// Components
import { Breadcrumb } from '../../../components/ui/Breadcrumb';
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

export function ControlPanel() {
  const location = useRouteTransitionLocation((pathname) => pathname.includes('/control'));

  // Smart Breadcrumb Logic
  const getBreadcrumbs = () => {
    // Determine base path based on current location (admin vs coordinator)
    const isAdmin = location.pathname.includes('/admin/control');
    const basePath = isAdmin ? '/dashboard/admin/control' : '/dashboard/control';

    const crumbs: { label: string; path?: string }[] = [
      { label: 'Dashboard', path: '/dashboard' },
      { label: isAdmin ? 'Coordinator Control' : 'Control Panel', path: basePath }
    ];

    if (location.pathname.includes('/windows')) {
      crumbs.push({ label: 'Manage Windows', path: `${basePath}/windows` });
    } else if (location.pathname.includes('/wizard')) {
      crumbs.push(
        { label: 'Manage Windows', path: `${basePath}/windows` },
        { label: 'Setup Semester Plan', path: `${basePath}/wizard` }
      );
    } else if (location.pathname.includes('/individual')) {
      crumbs.push(
        { label: 'Manage Windows', path: `${basePath}/windows` },
        { label: 'Create Window', path: `${basePath}/individual` }
      );
    } else if (location.pathname.includes('/panels')) {
      crumbs.push({ label: 'Evaluation Panels', path: `${basePath}/panels` });
    } else if (location.pathname.includes('/extensions')) {
      crumbs.push({ label: 'Size Extensions', path: `${basePath}/extensions` });
    } else if (location.pathname.includes('/exports')) {
      crumbs.push({ label: 'Exports', path: `${basePath}/exports` });
    } else if (location.pathname.includes('/analytics')) {
      crumbs.push({ label: 'Analytics', path: `${basePath}/analytics` });
    }

    // Don't link to the current page's breadcrumb
    if (crumbs.length > 0) {
      // Create a new object for the last item without the path, 
      // avoiding direct mutation or delete operator issues on references
      const lastItem = crumbs[crumbs.length - 1];
      crumbs[crumbs.length - 1] = { label: lastItem.label };
    }

    return crumbs;
  };

  return (
    <div className="flex-1">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6">
          <Breadcrumb items={getBreadcrumbs()} className="mb-4" />
        </div>

        <Routes location={location}>
          <Route index element={<ControlPanelHome />} />
          <Route path="windows" element={<ManageWindowsPage />} />
          <Route path="wizard" element={<SemesterPlanWizardPage />} />
          <Route path="individual" element={<IndividualWindowWizardPage />} />
          <Route path="panels" element={<PanelsPage />} />
          <Route path="extensions" element={<ExtensionApprovalsPage />} />
          <Route path="exports" element={<ExportsPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
        </Routes>
      </div>
    </div>
  );
}