import { useAuth } from '../../contexts/AuthContext';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Rocket, Sunrise, Sun, Moon, RotateCw } from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { getAcademicYear } from '../../utils/academicYear';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { useDashboardData, useInvalidateDashboard } from '../../hooks/api/useDashboardData';
import { useFacultyDashboard } from '../../hooks/api/useFacultyDashboard';
import { queryKeys, staleTimes } from '../../lib/queryKeys';

// Determines the time-based greeting, Lucide icon, and formatted date string.
// `activeTermAcademicYear` (from the DB, when available) takes priority over
// the public/fallback helper — D21: authenticated surfaces prefer the real term.
function getGreetingInfo(activeTermAcademicYear?: string) {
  const now = new Date();
  const hour = now.getHours();
  
  let greeting = "Good Evening";
  let GreetingIcon = Moon;
  let colorClass = "text-indigo-500 dark:text-indigo-400";
  let bgClass = "bg-indigo-50/80 dark:bg-indigo-950/30";
  
  if (hour >= 5 && hour < 12) {
    greeting = "Good Morning";
    GreetingIcon = Sunrise;
    colorClass = "text-amber-500 dark:text-amber-400";
    bgClass = "bg-amber-50/80 dark:bg-amber-950/30";
  } else if (hour >= 12 && hour < 17) {
    greeting = "Good Afternoon";
    GreetingIcon = Sun;
    colorClass = "text-orange-500 dark:text-orange-400 animate-spin-slow";
    bgClass = "bg-orange-50/80 dark:bg-orange-950/30";
  }
  
  const weekday = now.toLocaleDateString('en-US', { weekday: 'short' });
  const day = now.getDate();
  const monthStr = now.toLocaleDateString('en-US', { month: 'short' });
  const ayStr = activeTermAcademicYear ?? getAcademicYear();
  const dateStr = `${weekday}, ${day} ${monthStr} • AY ${ayStr}`;
  
  return { greeting, GreetingIcon, colorClass, bgClass, dateStr };
}


import { isStudentRole } from '../../utils/constants';
import { api } from '../../utils/api';
import { StudentDashboard } from './StudentDashboard';
import { FacultyDashboard } from './FacultyDashboard';
import { CoordinatorDashboard } from './CoordinatorDashboard';
import { AdminDashboard } from './AdminDashboard';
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
  const invalidateDashboard = useInvalidateDashboard();

  useEffect(() => {
    const handleRefresh = () => { invalidateDashboard(); };
    document.addEventListener('refresh-active-view', handleRefresh);
    return () => document.removeEventListener('refresh-active-view', handleRefresh);
  }, [invalidateDashboard]);

  // First-ever load only (isLoading is false once cached data exists): a
  // dashboard-shaped skeleton instead of the old blank `return null` frame.
  if ((isStudent && dashboardQuery.isLoading) || (isFaculty && facultyQuery.isLoading)) {
    return <DashboardPageSkeleton />;
  }

  // O2: a failed fetch is a distinct state from "no data yet" — rendering
  // StudentDashboard/FacultyDashboard with data=null on error would show
  // "No group"/"Nothing pending" etc. for the wrong reason.
  if ((isStudent && dashboardQuery.isError) || (isFaculty && facultyQuery.isError)) {
    const retry = isStudent ? dashboardQuery.refetch : facultyQuery.refetch;
    return (
      <div className="p-6">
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
      </div>
    );
  }

  return (
    <div className="space-y-8 p-6">
      {/* Header with greeting */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 py-4 border-b border-slate-200/60">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight flex items-center gap-3">
            Welcome back, {user?.name?.split(' ').slice(0, 4).join(' ')}! 
            <motion.div
              animate={{ y: [0, -4, 0] }}
              transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
            >
              <Rocket className="w-8 h-8 text-indigo-500" />
            </motion.div>
          </h1>
        </div>
        {(() => {
          const { greeting, GreetingIcon, colorClass, bgClass, dateStr } = getGreetingInfo(activeAcademicYear);
          return (
            <motion.div 
              whileHover={{ scale: 1.02, y: -2 }}
              className="flex items-center gap-3 bg-white/70 dark:bg-slate-900/70 border border-slate-200/50 dark:border-slate-800/50 shadow-sm rounded-xl p-3 backdrop-blur-md hover:shadow-md transition-all duration-300 self-end md:self-auto flex-shrink-0"
            >
              <div className={`p-2.5 rounded-lg ${bgClass} flex items-center justify-center`}>
                <GreetingIcon className={`w-5 h-5 ${colorClass}`} />
              </div>
              <div className="flex flex-col text-left">
                <span className="text-sm font-semibold text-slate-850 dark:text-slate-200 tracking-tight leading-none mb-1">
                  {greeting}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-medium tracking-wide">
                  {dateStr}
                </span>
              </div>
            </motion.div>
          );
        })()}
      </div>

      {/* Role Specific Content */}
      <div className="min-h-[500px]">
        {isStudent && (
          <StudentDashboard
            user={user}
            dashboardData={dashboardData}
            refreshData={invalidateDashboard}
          />
        )}

        {isFaculty && <FacultyDashboard data={facultyQuery.data ?? null} />}
        {user?.role === 'coordinator' && <CoordinatorDashboard />}
        {user?.role === 'admin' && <AdminDashboard />}
        {user?.role === 'view-only' && <ViewOnlyDashboard />}
      </div>
    </div>
  );
}