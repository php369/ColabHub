import { useEffect, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Toaster } from './components/ui/sonner';
import { Analytics } from '@vercel/analytics/react';

// Stores
import { useAuthStore, useIsAuthenticated } from './stores/authStore';

// Components
import { AuthGuard } from './components/auth/AuthGuard';
import { SessionExpiredOverlay } from './components/auth/SessionExpiredOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageLoader } from './components/common/PageLoader';
import {
  EligibilityUploadSkeleton,
  FeedbackPageSkeleton,
  PromoCodesPageSkeleton,
  InstituteEnrolmentsSkeleton,
  NotificationChannelsSkeleton,
  TermPlanListSkeleton,
  MasterControlPageSkeleton,
} from './pages/admin/AdminPageSkeletons';
import { SRMPageLoader } from './components/common/SRMPageLoader';
import { ScrollProvider } from './components/ui/ScrollProvider';
import { PublicRouteThemeGuard } from './components/routing/PublicRouteThemeGuard';
import { OnboardingFunnelThemeGuard } from './components/routing/OnboardingFunnelThemeGuard';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { SidebarProvider } from './contexts/SidebarContext';
import { FormGuardProvider } from './contexts/FormGuardContext';
import { useRouteTransitionLocation } from './contexts/RouteTransitionContext';

import { LegalPageSkeleton } from './pages/legal/LegalPageSkeleton';
import { InstituteOnboardingSkeleton } from './pages/public/instituteOnboarding/InstituteOnboardingSkeleton';

// Pages
import { LandingPage } from './pages/public/LandingPage';
import { LoginPage } from './pages/auth/LoginPage';
import { AuthCallbackPage } from './pages/auth/AuthCallbackPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { NotificationsPage } from './pages/notifications/NotificationsPage';

// Dev-only — dynamic import keeps the devtools package out of the production
// bundle entirely (import.meta.env.DEV is statically false in prod builds,
// so this import() call is dead code and never emitted).
const ReactQueryDevtools = lazy(() =>
  import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools }))
);

// Lazy loaded pages

const ApplicationPage = lazy(() => import('./pages/student/ApplicationPage').then(m => ({ default: m.ApplicationPage })));
const SubmissionPage = lazy(() => import('./pages/student/SubmissionPage').then(m => ({ default: m.SubmissionPage })));
const AssessmentPage = lazy(() => import('./pages/student/AssessmentPage').then(m => ({ default: m.AssessmentPage })));
const MeetingsPage = lazy(() => import('./pages/student/MeetingsPage').then(m => ({ default: m.MeetingsPage })));
const ControlPanel = lazy(() => import('./pages/coordinator/ControlPanel').then(m => ({ default: m.ControlPanel })));
const FacultyProjectsPage = lazy(() => import('./pages/faculty/ProjectsPage').then(m => ({ default: m.FacultyProjectsPage })));
const FacultyApplicationsPage = lazy(() => import('./pages/faculty/ApplicationsPage').then(m => ({ default: m.FacultyApplicationsPage })));
const FacultyAssessmentPage = lazy(() => import('./pages/faculty/AssessmentPage').then(m => ({ default: m.FacultyAssessmentPage })));
const FacultyMeetingsPage = lazy(() => import('./pages/faculty/MeetingsPage').then(m => ({ default: m.FacultyMeetingsPage })));
const PanelDutiesPage = lazy(() => import('./pages/faculty/PanelDutiesPage').then(m => ({ default: m.PanelDutiesPage })));
const EligibilityUpload = lazy(() => import('./pages/admin/EligibilityUpload').then(m => ({ default: m.EligibilityUpload })));
const CalendarCallbackPage = lazy(() => import('./pages/meetings/CalendarCallbackPage').then(m => ({ default: m.CalendarCallbackPage })));
const AdminTermPlan = lazy(() => import('./pages/admin/TermPlan').then(m => ({ default: m.AdminTermPlan })));
const PrivacyPolicyPage = lazy(() => import('./pages/legal/PrivacyPolicyPage').then(m => ({ default: m.PrivacyPolicyPage })));
const TermsOfServicePage = lazy(() => import('./pages/legal/TermsOfServicePage').then(m => ({ default: m.TermsOfServicePage })));
const CancellationPolicyPage = lazy(() => import('./pages/legal/CancellationPolicyPage').then(m => ({ default: m.CancellationPolicyPage })));
const RefundPolicyPage = lazy(() => import('./pages/legal/RefundPolicyPage').then(m => ({ default: m.RefundPolicyPage })));
const ContactPage = lazy(() => import('./pages/legal/ContactPage').then(m => ({ default: m.ContactPage })));
const VerifyDocumentPage = lazy(() => import('./pages/legal/VerifyDocumentPage').then(m => ({ default: m.VerifyDocumentPage })));
const BillingPortalPage = lazy(() => import('./pages/billing/BillingPortalPage').then(m => ({ default: m.BillingPortalPage })));
const BillingInvoicePage = lazy(() => import('./pages/billing/BillingInvoicePage').then(m => ({ default: m.BillingInvoicePage })));
const BillingResumePage = lazy(() => import('./pages/billing/BillingResumePage').then(m => ({ default: m.BillingResumePage })));

const MasterControlPage = lazy(() => import('./pages/admin/MasterControlPage').then(m => ({ default: m.MasterControlPage })));
const FeedbackPage = lazy(() => import('./pages/admin/FeedbackPage').then(m => ({ default: m.FeedbackPage })));
const NotificationChannelsPage = lazy(() => import('./pages/admin/NotificationChannelsPage').then(m => ({ default: m.NotificationChannelsPage })));
const InstituteEnrolmentsPage = lazy(() => import('./pages/admin/InstituteEnrolmentsPage').then(m => ({ default: m.InstituteEnrolmentsPage })));
const PromoCodesPage = lazy(() => import('./pages/admin/PromoCodesPage').then(m => ({ default: m.PromoCodesPage })));
const InstituteOnboardingPage = lazy(() => import('./pages/public/InstituteOnboardingPage').then(m => ({ default: m.InstituteOnboardingPage })));
const InstituteEnrollLandingPage = lazy(() => import('./pages/public/InstituteEnrollLandingPage').then(m => ({ default: m.InstituteEnrollLandingPage })));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage').then(m => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('./pages/profile/SettingsPage').then(m => ({ default: m.SettingsPage })));
const VerifyDomainPage = lazy(() => import('./pages/institute/VerifyDomainPage').then(m => ({ default: m.VerifyDomainPage })));
const ViewOnlyStudentPerformancePage = lazy(() => import('./pages/dashboard/ViewOnlyStudentPerformancePage').then(m => ({ default: m.ViewOnlyStudentPerformancePage })));
const ViewOnlyFacultyPerformancePage = lazy(() => import('./pages/dashboard/ViewOnlyFacultyPerformancePage').then(m => ({ default: m.ViewOnlyFacultyPerformancePage })));
const ViewOnlyMarkDistributionPage = lazy(() => import('./pages/dashboard/ViewOnlyMarkDistributionPage').then(m => ({ default: m.ViewOnlyMarkDistributionPage })));
const InstituteRegistryPage = lazy(() => import('./pages/dashboard/InstituteRegistryPage').then(m => ({ default: m.InstituteRegistryPage })));

// Layout
import { AppLayout } from './components/layout/AppLayout';

// Constants
import { ROUTES } from './utils/constants';

// Theme preloader and styles

// Create React Query client — P9A.1 policy:
// - keys come from src/lib/queryKeys.ts (never inline);
// - per-domain staleTime deviations live in `staleTimes` there (config 10m /
//   standard 2m / live 30s), passed by each domain's hooks; 5 min is the default;
// - refetchOnWindowFocus stays OFF globally until 9A.2's dirty-form guard
//   exists — a focus refetch must never clobber in-progress form input (item 7).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000, // 5 minutes
    },
  },
});

// Any URL that doesn't match a known top-level route (typo'd, stale bookmark,
// direct navigation to something that was never registered) — bounce straight
// to login (if not signed in) or the dashboard home (if signed in), with a
// toast, rather than rendering blank (there was previously no top-level "*"
// route at all, only one nested under /dashboard/*).
function NotFoundRedirect() {
  const isAuthenticated = useIsAuthenticated();

  useEffect(() => {
    if (isAuthenticated) {
      toast.error('Invalid route!');
    }
  }, [isAuthenticated]);

  return <Navigate to={isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN} replace />;
}

// The actual page-routing table for everything under /dashboard/*. Pulled out
// of App() so it can read `useRouteTransitionLocation` instead of a plain
// `useLocation()` — this <Routes> is rendered as AppLayout's `children`, i.e.
// inside its per-transition RouteTransitionProvider. A page still mounted
// mid exit-animation (AnimatePresence popLayout) keeps re-rendering on every
// app-wide location change since it stays subscribed to Router context
// regardless of its frozen props; a plain useLocation() here re-matched the
// *new* route inside the *exiting* instance too, so both the exiting and the
// entering motion.div briefly rendered the same new page — read as "content
// renders twice" (D7.0 item 5) and, because this <Routes> covers every
// dashboard page, was the actual root cause behind ControlPanel/TermPlan
// only ever being a partial fix (those two also nest their own <Routes> one
// level deeper and needed the same treatment, but this outer one was missed).
function DashboardRoutes() {
  const location = useRouteTransitionLocation((pathname) => pathname.startsWith('/dashboard'));
  return (
    <Routes location={location}>
      <Route path="/" element={<DashboardPage />} />
      {/* V10: /assessments and /submissions were the deleted generic list pages —
          send old bookmarks/history entries to the current singular routes rather
          than falling through to the "Invalid route!" catch-all. */}
      <Route path="/assessments" element={<Navigate to={ROUTES.ASSESSMENT} replace />} />
      <Route path="/submissions" element={<Navigate to={ROUTES.SUBMISSION} replace />} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/settings" element={<SettingsPage />} />
      {/* MD15: the single page reachable while `accessState === 'frozen-pending-dns'`
          (AppLayout redirects every other /dashboard/* path here while frozen). */}
      <Route path="/verify-domain" element={
        <AuthGuard requiredRole={['admin', 'institute-admin']}>
          <VerifyDomainPage />
        </AuthGuard>
      } />
      <Route path="/meetings/settings/calendar/callback" element={<CalendarCallbackPage />} />
      <Route path="/application" element={
        <AuthGuard requiredRole="student">
          <ApplicationPage />
        </AuthGuard>
      } />
      <Route path="/submission" element={
        <AuthGuard requiredRole="student">
          <SubmissionPage />
        </AuthGuard>
      } />
      <Route path="/assessment" element={
        <AuthGuard requiredRole="student">
          <AssessmentPage />
        </AuthGuard>
      } />
      <Route path="/meetings" element={
        <AuthGuard requiredRole="student">
          <MeetingsPage />
        </AuthGuard>
      } />

      {/* Faculty routes */}
      <Route path="/projects" element={
        <AuthGuard requiredRole={['faculty', 'coordinator']}>
          <FacultyProjectsPage />
        </AuthGuard>
      } />
      <Route path="/faculty/applications" element={
        <AuthGuard requiredRole={['faculty', 'coordinator']}>
          <FacultyApplicationsPage />
        </AuthGuard>
      } />
      <Route path="/faculty/assessment" element={
        <AuthGuard requiredRole={['faculty', 'coordinator']}>
          <FacultyAssessmentPage />
        </AuthGuard>
      } />
      <Route path="/faculty/meetings" element={
        <AuthGuard requiredRole={['faculty', 'coordinator']}>
          <FacultyMeetingsPage />
        </AuthGuard>
      } />
      <Route path="/faculty/panels" element={
        <AuthGuard requiredRole={['faculty', 'coordinator']}>
          <PanelDutiesPage />
        </AuthGuard>
      } />

      {/* Coordinator routes */}

      <Route path="/control/*" element={
        <AuthGuard requiredRole="coordinator">
          <ControlPanel />
        </AuthGuard>
      } />

      {/* Admin routes — M3: Eligibility Upload/Term Plan/Control Panel/Master Control are
          shared with institute-admin's own scoped console (each page already resolves its
          own institute scope via useInstituteScope(), which no-ops to the caller's session
          instituteId for any non-'admin' role). Notification Rules, Institute Enrolments,
          and the M4 admin-only checkout throwaway stay admin-only (MD7 exclusions). */}
      <Route path="/admin/eligibility" element={
        <AuthGuard requiredRole={['admin', 'institute-admin']}>
          <Suspense fallback={<EligibilityUploadSkeleton />}>
            <EligibilityUpload />
          </Suspense>
        </AuthGuard>
      } />
      <Route path="/admin/feedback" element={
        <AuthGuard requiredRole={['admin', 'coordinator']}>
          <Suspense fallback={<FeedbackPageSkeleton />}>
            <FeedbackPage />
          </Suspense>
        </AuthGuard>
      } />
      <Route path="/admin/system" element={
        <AuthGuard requiredRole={['admin', 'institute-admin']}>
          <Suspense fallback={<MasterControlPageSkeleton />}>
            <MasterControlPage />
          </Suspense>
        </AuthGuard>
      } />
      <Route path="/admin/terms/*" element={
        <AuthGuard requiredRole={['admin', 'institute-admin']}>
          <Suspense fallback={<TermPlanListSkeleton />}>
            <AdminTermPlan />
          </Suspense>
        </AuthGuard>
      } />
      <Route path="/admin/control/*" element={
        <AuthGuard requiredRole={['admin', 'institute-admin']}>
          <ControlPanel />
        </AuthGuard>
      } />
      <Route path="/admin/notification-channels" element={
        <AuthGuard requiredRole="admin">
          <Suspense fallback={<NotificationChannelsSkeleton />}>
            <NotificationChannelsPage />
          </Suspense>
        </AuthGuard>
      } />
      <Route path="/admin/institutes" element={
        <AuthGuard requiredRole="admin">
          <Suspense fallback={<InstituteEnrolmentsSkeleton />}>
            <InstituteEnrolmentsPage />
          </Suspense>
        </AuthGuard>
      } />
      <Route path="/admin/promo-codes" element={
        <AuthGuard requiredRole="admin">
          <Suspense fallback={<PromoCodesPageSkeleton />}>
            <PromoCodesPage />
          </Suspense>
        </AuthGuard>
      } />
      {/* View-only routes (G11) */}
      <Route path="/view-only/students" element={
        <AuthGuard requiredRole="view-only">
          <ViewOnlyStudentPerformancePage />
        </AuthGuard>
      } />
      <Route path="/view-only/faculty" element={
        <AuthGuard requiredRole="view-only">
          <ViewOnlyFacultyPerformancePage />
        </AuthGuard>
      } />
      <Route path="/view-only/marks" element={
        <AuthGuard requiredRole="view-only">
          <ViewOnlyMarkDistributionPage />
        </AuthGuard>
      } />
      <Route path="/view-only/registry" element={
        <AuthGuard requiredRole="view-only">
          <Suspense fallback={<MasterControlPageSkeleton />}>
            <InstituteRegistryPage />
          </Suspense>
        </AuthGuard>
      } />

      {/* Catch all route */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

function App() {
  const { checkAuth, isCheckingAuth } = useAuthStore();

  useEffect(() => {
    // Check authentication status in background (don't block public routes)
    checkAuth();
  }, [checkAuth]);

  // Show a branded full-page loader while the initial auth check is in progress
  // This prevents premature redirects in the Router/AuthGuard
  if (isCheckingAuth) {
    return <SRMPageLoader />;
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <FormGuardProvider>
            <Router>
              <PublicRouteThemeGuard />
              <OnboardingFunnelThemeGuard />
              <ScrollProvider>
                <div className="min-h-screen bg-background text-text">

                    <Routes>
                      {/* Public routes */}
                      <Route path={ROUTES.HOME} element={<LandingPage />} />
                      <Route path={ROUTES.LOGIN} element={<LoginPage />} />
                      <Route path={ROUTES.AUTH_CALLBACK} element={<AuthCallbackPage />} />
                      <Route path="/privacy" element={
                        <Suspense fallback={<LegalPageSkeleton />}>
                          <PrivacyPolicyPage />
                        </Suspense>
                      } />
                      <Route path="/terms" element={
                        <Suspense fallback={<LegalPageSkeleton />}>
                          <TermsOfServicePage />
                        </Suspense>
                      } />
                      <Route path="/cancellation" element={
                        <Suspense fallback={<LegalPageSkeleton />}>
                          <CancellationPolicyPage />
                        </Suspense>
                      } />
                      <Route path="/refund" element={
                        <Suspense fallback={<LegalPageSkeleton />}>
                          <RefundPolicyPage />
                        </Suspense>
                      } />
                      <Route path="/contact" element={
                        <Suspense fallback={<LegalPageSkeleton />}>
                          <ContactPage />
                        </Suspense>
                      } />
                      <Route path="/verify/:docId" element={
                        <Suspense fallback={<LegalPageSkeleton />}>
                          <VerifyDocumentPage />
                        </Suspense>
                      } />
                      <Route path="/institute-onboarding/:token" element={
                        <Suspense fallback={<InstituteOnboardingSkeleton variant="resolving" />}>
                          <InstituteOnboardingPage />
                        </Suspense>
                      } />
                      <Route path="/enroll" element={
                        <Suspense fallback={<InstituteOnboardingSkeleton variant="enroll" statusMessage="Preparing your enrollment…" statusHint="This only takes a moment." />}>
                          <InstituteEnrollLandingPage />
                        </Suspense>
                      } />

                      {/* M3.1: the billing portal — deliberately top-level, outside /dashboard/*,
                          so it renders with no AppLayout/Sidebar chrome at all (a standalone page,
                          same shell-free treatment as the M2 checkout it visually matches). Opened
                          in a new tab from the sidebar's profile popover (Sidebar.tsx) rather than
                          being a nav item, and reachable at plain /billing on this same origin —
                          the "billing.colabhub.in" framing from the design brief is a DNS-level
                          concern outside this app, not a route it needs to construct. Still fully
                          authenticated: AuthGuard reads the same localStorage-backed session any
                          same-origin tab already shares, no token-in-URL needed. */}
                      <Route path="/billing" element={
                        <AuthGuard requiredRole={['admin', 'institute-admin']}>
                          <Suspense fallback={<SRMPageLoader />}>
                            <BillingPortalPage />
                          </Suspense>
                        </AuthGuard>
                      } />
                      <Route path="/billing/invoice/:invoiceNumber" element={
                        <AuthGuard requiredRole={['admin', 'institute-admin']}>
                          <Suspense fallback={<SRMPageLoader />}>
                            <BillingInvoicePage />
                          </Suspense>
                        </AuthGuard>
                      } />
                      <Route path="/resume/:token" element={
                        <Suspense fallback={<SRMPageLoader />}>
                          <BillingResumePage />
                        </Suspense>
                      } />

                      {/* Protected routes */}
                      <Route
                        path="/dashboard/*"
                        element={
                          <AuthGuard>
                            <SidebarProvider>
                              <AppLayout>
                                <DashboardRoutes />
                              </AppLayout>
                            </SidebarProvider>
                          </AuthGuard>
                        }
                      />

                      {/* Any other top-level URL — not just unmatched paths under
                          /dashboard/*, which the nested catch-all above already
                          handles */}
                      <Route path="*" element={<NotFoundRedirect />} />
                    </Routes>

                  {/* Toast notifications */}
                  <Toaster />
                  <Analytics />

                  {/* P9A.2 (O3): background session-expiry overlay — the
                      route tree above stays mounted underneath it. */}
                  <SessionExpiredOverlay />
                </div>
              </ScrollProvider>
            </Router>
            </FormGuardProvider>

            {/* React Query DevTools — dev only, see lazy import above */}
            {import.meta.env.DEV && (
              <Suspense fallback={null}>
                <ReactQueryDevtools initialIsOpen={false} />
              </Suspense>
            )}
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
