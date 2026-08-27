import { Routes, Route } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import { useRouteTransitionLocation } from '../../../contexts/RouteTransitionContext';
import { PageHeader } from '../../../components/layout/PageHeader';
import { TermPlanListSkeleton } from '../AdminPageSkeletons';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageEmptyRegion, PageRoot } from '../../../components/layout/PageEmptyRegion';
import { useInstituteScope, useDefaultInstituteSelection, InstituteScopeProvider } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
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
 * `/admin/terms/*` is admin-only, and admin has no institute of its own
 * (GD8) — every term/track view below needs a picked institute before it can
 * render anything, so `useDefaultInstituteSelection` auto-picks the first one
 * here, above the route switch.
 *
 * `InstituteScopeProvider` is mounted here with `storageKey="term-plan"` so
 * the pick is scoped to this page family and namespaced apart from every
 * other gated admin page (see the hook's own doc for why a storage key,
 * not just component state, is what makes it survive navigating between Term
 * Plan's own sub-routes — list → detail → track wizard).
 */
export function AdminTermPlan() {
  return (
    <InstituteScopeProvider storageKey="term-plan">
      <AdminTermPlanRoutes />
    </InstituteScopeProvider>
  );
}

function AdminTermPlanRoutes() {
  const location = useRouteTransitionLocation((pathname) => pathname.includes(TERM_PLAN_BASE_PATH));
  const scope = useInstituteScope();
  // M3: GET /institutes/admin is admin-only, and useDefaultInstituteSelection already no-ops for
  // any non-admin role (its own doc) — skip the call entirely rather than a wasted 403 on every
  // institute-admin visit to this route.
  const { institutes, loading } = useActiveInstitutes(scope.isAdminScope);
  useDefaultInstituteSelection(scope, institutes, loading);

  if (!scope.instituteId) {
    if (loading) {
      return <TermPlanListSkeleton />;
    }
    return (
      <PageRoot>
        <PageHeader title="Term Plan" icon={<CalendarRange className="w-6 h-6" />} />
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
      <Route index element={<TermListPage />} />
      <Route path="archive" element={<ArchiveBrowserPage />} />
      <Route path="archive/:termId" element={<ArchiveTermDetailPage />} />
      <Route path="archive/:termId/tracks/:trackId" element={<TrackWizardPage forceReadOnly />} />
      <Route path=":termId" element={<TermDetailPage />} />
      <Route path=":termId/tracks/:trackId" element={<TrackWizardPage />} />
    </Routes>
  );
}
