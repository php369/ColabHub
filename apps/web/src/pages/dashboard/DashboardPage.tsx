import { useAuth } from '../../contexts/AuthContext';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Rocket, Sunrise, Sun, Moon } from 'lucide-react';
import { getAcademicYear } from '../../utils/academicYear';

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
import { ScrollReveal as Reveal } from '../../components/ui/ScrollReveal';



interface GroupData {
  _id: string;
  groupCode: string;
  groupName?: string;
  leaderId: string;
  members: any[];
  status: 'forming' | 'complete' | 'applied' | 'approved' | 'frozen';
  projectType: string;
  semester: string;
  year: number;
}

interface DashboardData {
  user: {
    _id: string;
    name: string;
    email: string;
    role: string;
    department?: string;
    studentId?: string;
    facultyId?: string;
    assignedProject?: any;
    assignedFaculty?: any;
  };
  group?: GroupData;
  applications?: any[];
  studentStatus?: {
    hasGroup: boolean;
    hasProject: boolean;
    hasFaculty: boolean;
    applicationsCount: number;
    approvedApplications: number;
  };
}

export function DashboardPage() {
  const { user } = useAuth();
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeAcademicYear, setActiveAcademicYear] = useState<string | undefined>(undefined);

  // Prefer the active Term's real academicYear from the DB (D21); silently
  // falls back to the public helper (already the default in getGreetingInfo)
  // if no term is active yet or the request fails.
  useEffect(() => {
    if (!user) return;
    api.get<Array<{ academicYear: string }>>('/terms', { status: 'active' })
      .then((response) => {
        const term = (response.data as Array<{ academicYear: string }> | undefined)?.[0];
        if (term?.academicYear) setActiveAcademicYear(term.academicYear);
      })
      .catch(() => undefined);
  }, [user]);

  // Fetch dashboard data
  const fetchDashboardData = async () => {
    try {
      setLoading(true);

      // For students, use the new comprehensive dashboard endpoint
      if (isStudentRole(user?.role)) {
        try {
          const response = await api.get('/users/dashboard-data');
          if (response.success && response.data) {
            setDashboardData(response.data as DashboardData);
          }
        } catch (err: any) {
          console.error('Error fetching dashboard data:', err);
          // Fallback to old group endpoint if new endpoint fails
          try {
            const groupRes = await api.get('/groups/my-group');
            if (groupRes.success && groupRes.data) {
              setDashboardData({
                user: {
                  _id: user?.id || '',
                  name: user?.name || '',
                  email: user?.email || '',
                  role: user?.role || '',
                  department: user?.department
                },
                group: groupRes.data as any
              });
            }
          } catch (fallbackErr: any) {
            if (fallbackErr.response?.status !== 404) {
              console.error('Error fetching group fallback:', fallbackErr);
            }
          }
        }
      }
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handleRefresh = () => {
      fetchDashboardData();
    };
    document.addEventListener('refresh-active-view', handleRefresh);
    return () => document.removeEventListener('refresh-active-view', handleRefresh);
  }, []);

  useEffect(() => {
    if (user) {
      fetchDashboardData();
    } else {
      setLoading(false);
    }
  }, [user]);

  if (loading) {
    return null; // Parent Suspense / PageLoader handles the initial skeleton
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
        {isStudentRole(user?.role) && (
          <StudentDashboard
            user={user}
            dashboardData={dashboardData}
            refreshData={fetchDashboardData}
          />
        )}

        {user?.role === 'faculty' && <FacultyDashboard />}
        {user?.role === 'coordinator' && <CoordinatorDashboard />}
        {user?.role === 'admin' && <AdminDashboard />}
        {user?.role === 'view-only' && <ViewOnlyDashboard />}
      </div>
    </div>
  );
}