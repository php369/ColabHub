import { Routes, Route } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import { useRouteTransitionLocation } from '../../../contexts/RouteTransitionContext';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstitutePickerGrid } from '../../../components/admin/InstitutePickerGrid';
import { TermListPage } from './components/TermListPage';
import { TermDetailPage } from './components/TermDetailPage';
import { TrackWizardPage } from './components/TrackWizardPage';
import { ArchiveBrowserPage } from './components/ArchiveBrowserPage';
import { ArchiveTermDetailPage } from './components/ArchiveTermDetailPage';
import { TERM_PLAN_BASE_PATH } from './termPlanPaths';

/**
 * Each sub-page below owns its own `PageHeader` (title/breadcrumb/actions) —
 * D7.4 moved the breadcrumb logic that used to live here (one shared
 * `Breadcrumb` above a nested `<Routes>`, the same anti-pattern `ControlPanel/
 * index.tsx` had before D7.3) down into each page, so this is now a plain
 * route switcher with no chrome of its own, matching every other route in
 * the app.
 *
 * G4: `/admin/terms/*` is admin-only, and admin has no institute of its own
 * (GD8) — every term/track view below needs a picked institute before it can
 * render anything, so that gate lives here, above the route switch.
 */
export function AdminTermPlan() {
  const location = useRouteTransitionLocation((pathname) => pathname.includes(TERM_PLAN_BASE_PATH));
  const { instituteId, setInstituteId } = useInstituteScope();
  const { institutes, loading } = useActiveInstitutes();

  if (!instituteId) {
    return (
      <>
        <PageHeader
          title="Term Plan"
          description="Pick an institute to manage its terms and tracks."
          icon={<CalendarRange className="w-6 h-6" />}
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
      <Route index element={<TermListPage />} />
      <Route path="archive" element={<ArchiveBrowserPage />} />
      <Route path="archive/:termId" element={<ArchiveTermDetailPage />} />
      <Route path="archive/:termId/tracks/:trackId" element={<TrackWizardPage forceReadOnly />} />
      <Route path=":termId" element={<TermDetailPage />} />
      <Route path=":termId/tracks/:trackId" element={<TrackWizardPage />} />
    </Routes>
  );
}
