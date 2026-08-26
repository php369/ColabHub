import { useAuth } from '../../contexts/AuthContext';
import { DashboardPageSkeleton, StudentDashboardSkeleton } from '../../components/common/DashboardSkeletons';
import { FacultyHomeSkeleton } from './homeSkeletons';
import { useEffect } from 'react';
import { Rocket, Sunrise, Sun, Moon, RotateCw, GraduationCap } from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/layout/PageHeader';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { getAcademicYear } from '../../utils/academicYear';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { useDashboardData, useInvalidateDashboard } from '../../hooks/api/useDashboardData';
import { useFacultyDashboard } from '../../hooks/api/useFacultyDashboard';
import { useMyEvaluations } from '../../hooks/api/useMyEvaluations';
import { displayNameForGreeting } from '../../utils/displayName';
import { queryKeys, staleTimes } from '../../lib/queryKeys';

// Determines the time-based greeting, Lucide icon, and formatted date string.
// `activeTermAcademicYear` (from the DB, when available) takes priority over
// the public/fallback helper — D21: authenticated surfaces prefer the real term.
function getGreetingInfo(activeTermAcademicYear?: string) {
  const now = new Date();
  const hour = now.getHours();
  
  let greeting = "Good evening";
  let GreetingIcon = Moon;

  if (hour >= 5 && hour < 12) {
    greeting = "Good morning";
    GreetingIcon = Sunrise;
  } else if (hour >= 12 && hour < 17) {
    greeting = "Good afternoon";
    GreetingIcon = Sun;
  }
  
  const weekday = now.toLocaleDateString('en-GB', { weekday: 'short' });
  const day = now.getDate();
  const monthStr = now.toLocaleDateString('en-GB', { month: 'short' });
  const ayStr = activeTermAcademicYear ?? getAcademicYear();
  const dateStr = `${weekday}, ${day} ${monthStr} · AY ${ayStr}`;
  
  return { greeting, GreetingIcon, dateStr };
}


import { isStudentRole } from '../../utils/constants';
import { useActiveRole } from '../../hooks/useActiveDashboard';
import { api } from '../../utils/api';
import { StudentDashboard } from './StudentDashboard';
import { FacultyDashboard } from './FacultyDashboard';
import { CoordinatorDashboard } from './CoordinatorDashboard';
import { AdminDashboard } from './AdminDashboard';
import { InstituteAdminDashboard } from './InstituteAdminDashboard';
import { ViewOnlyDashboard } from './ViewOnlyDashboard';



/**
 * P9A.4: /users/dashboard-data now returns one summary per active track
 * enrollment (`tracks[]`, see `studentDashboardService.ts`) instead of a
 * single flattened `group` — a student can hold more than one active
 * enrollment at once (D3). `StudentDashboard` owns the full per-track shape;
 * this interface only types what `DashboardPage` itself touches.
 */
interface DashboardData {
  user: {
    _id: string;
    name: string;
    email: string;
    role: string;
    department?: string;
    studentId?: string;
    facultyId?: string;
  };
  tracks?: any[];
  applications?: any[];
  studentStatus?: {
    applicationsCount: number;
    approvedApplications: number;
  };
}

export function DashboardPage() {
  const { user } = useAuth();
  const isStudent = isStudentRole(user?.role);
  const isFaculty = user?.role === 'faculty';
  // MD14: a dual-role institute-admin+coordinator's base `user.role` never
  // changes (stays 'institute-admin' — see roleService.ts), so which of the
  // two dashboards renders here follows their active-dashboard preference.
  const activeRole = useActiveRole();

  // P9A.1 reference migration: both fetches live in the query cache now, so
  // navigating back to the dashboard within staleTime renders instantly.

  // Prefer the active Term's real academicYear from the DB (D21); silently
  // falls back to the public helper (already the default in getGreetingInfo)
  // if no term is active yet or the request fails.
  const activeTermQuery = useApiQuery<Array<{ academicYear: string }>>(
    queryKeys.terms.active(),
    () => api.get('/terms', { status: 'active' }),
    { enabled: !!user, staleTime: staleTimes.config, retry: 0 }
  );
  const activeAcademicYear = activeTermQuery.data?.[0]?.academicYear;

  // Students and faculty each get their own comprehensive aggregate; other
  // roles fetch nothing here (Coordinator/Admin/ViewOnly dashboards fetch
  // their own data).
  const dashboardQuery = useDashboardData(!!user && isStudent);
  const dashboardData = (dashboardQuery.data ?? null) as DashboardData | null;
  const facultyQuery = useFacultyDashboard(!!user && isFaculty);
  // Supplementary — deliberately outside the loading/error gate below, so the
  // rest of the page never waits on it; the results card just appears when ready.
  const evaluationsQuery = useMyEvaluations(!!user && isStudent);
  const invalidateDashboard = useInvalidateDashboard();

  useEffect(() => {
    const handleRefresh = () => { invalidateDashboard(); };
    document.addEventListener('refresh-active-view', handleRefresh);
    return () => document.removeEventListener('refresh-active-view', handleRefresh);
  }, [invalidateDashboard]);

  // First-ever load only (isLoading is false once cached data exists): a
  // dashboard-shaped skeleton instead of the old blank `return null` frame.
  if ((isStudent && dashboardQuery.isLoading) || (isFaculty && facultyQuery.isLoading)) {
    return isStudent ? <StudentDashboardSkeleton /> : <FacultyHomeSkeleton />;
  }

  // O2: a failed fetch is a distinct state from "no data yet" — rendering
  // StudentDashboard/FacultyDashboard with data=null on error would show
  // "No group"/"Nothing pending" etc. for the wrong reason.
  if ((isStudent && dashboardQuery.isError) || (isFaculty && facultyQuery.isError)) {
    const retry = isStudent ? dashboardQuery.refetch : facultyQuery.refetch;
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="error"
            title="Couldn't load your dashboard"
            description="Something went wrong while fetching your dashboard data."
            action={
              <Button onClick={() => retry()} className="gap-2">
                <RotateCw className="w-4 h-4" /> Retry
              </Button>
            }
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  const { greeting, GreetingIcon, dateStr } = getGreetingInfo(activeAcademicYear);
  const studentGreetingName = displayNameForGreeting(user?.name);

  return (
    <>
      <PageHeader
        title={isStudent ? `Hey, ${studentGreetingName}` : `Welcome back, ${user?.name?.split(' ').slice(0, 4).join(' ')}`}
        icon={isStudent ? <GraduationCap /> : <Rocket className="w-6 h-6" />}
        iconVariant="bare"
        actions={
          <div className="flex items-center gap-3 rounded-lg border border-border bg-surface px-3.5 py-2.5 transition-[border-color] duration-200 hover:border-primary/25">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <GreetingIcon className="h-4 w-4 text-primary" />
            </div>
            <div className="flex flex-col text-left">
              <span className="text-sm font-semibold leading-none tracking-tight text-text">
                {greeting}
              </span>
              <span className="mt-1 text-xs font-medium tracking-wide text-textSecondary">
                {dateStr}
              </span>
            </div>
          </div>
        }
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-8">
          {/* Role Specific Content */}
          <div className="min-h-[500px]">
            {isStudent && (
              <StudentDashboard
                user={user}
                dashboardData={dashboardData}
                evaluations={evaluationsQuery.data}
                refreshData={invalidateDashboard}
              />
            )}

            {isFaculty && <FacultyDashboard data={facultyQuery.data ?? null} />}
            {activeRole === 'coordinator' && <CoordinatorDashboard />}
            {user?.role === 'admin' && <AdminDashboard />}
            {activeRole === 'institute-admin' && <InstituteAdminDashboard />}
            {user?.role === 'view-only' && <ViewOnlyDashboard />}
          </div>
        </div>
      </div>
    </>
  );
}