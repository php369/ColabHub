import { Routes, Route } from 'react-router-dom';
import { useRouteTransitionLocation } from '../../../contexts/RouteTransitionContext';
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
 */
export function AdminTermPlan() {
  const location = useRouteTransitionLocation((pathname) => pathname.includes(TERM_PLAN_BASE_PATH));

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
