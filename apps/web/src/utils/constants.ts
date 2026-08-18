// API Configuration
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001';
export const API_VERSION = 'v1';
export const API_URL = `${API_BASE_URL}/api/${API_VERSION}`;

// Google OAuth Configuration
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
export const GOOGLE_REDIRECT_URI = import.meta.env.VITE_GOOGLE_REDIRECT_URI || `${window.location.origin}/auth/callback`;

// Application Routes
export const ROUTES = {
  HOME: '/',
  PROJECTS: '/projects',
  LOGIN: '/login',
  AUTH_CALLBACK: '/auth/callback',
  DASHBOARD: '/dashboard',
  LANDING_PAGE: '/', // Use absolute path to ensure browser reset
  APPLICATION: '/dashboard/application',
  SUBMISSION: '/dashboard/submission',
  ASSESSMENT: '/dashboard/assessment',
  MEETINGS: '/dashboard/meetings',
  ASSESSMENTS: '/dashboard/assessments',
  ASSESSMENT_DETAIL: '/dashboard/assessments/:id',
  SUBMISSIONS: '/dashboard/submissions',
  SUBMISSION_DETAIL: '/dashboard/submissions/:id',

  FACULTY_PROJECTS: '/dashboard/projects',

  PROFILE: '/dashboard/profile',
  SETTINGS: '/dashboard/settings',
  ADMIN: '/dashboard/admin',
  ADMIN_USERS: '/dashboard/admin/users',
  ADMIN_REPORTS: '/dashboard/admin/reports',
  ADMIN_FEEDBACK: '/dashboard/admin/feedback',
  ADMIN_TERMS: '/dashboard/admin/terms',
  MASTER_CONTROL: '/dashboard/admin/system',
  ADMIN_INSTITUTES: '/dashboard/admin/institutes',
  /** M5: global-admin promo-code management panel. */
  ADMIN_PROMO_CODES: '/dashboard/admin/promo-codes',
  /** Public, unauthenticated — the point-of-contact's enrollment-request form (G2) */
  INSTITUTE_ONBOARDING: '/institute-onboarding/:token',

  /** G11: view-only role's dedicated analytics pages (GD10). */
  VIEW_ONLY_STUDENTS: '/dashboard/view-only/students',
  VIEW_ONLY_FACULTY: '/dashboard/view-only/faculty',
  VIEW_ONLY_MARKS: '/dashboard/view-only/marks',
  /** G11: view-only role's read-only mirror of admin's Master Control. */
  VIEW_ONLY_REGISTRY: '/dashboard/view-only/registry',
} as const;

// Modern SRM Gold Color Palette
export const MODERN_PALETTE = {
  SRM_400: '#f5bb3e', // Primary Light
  SRM_600: '#c49b60', // Primary Dark
  INDIGO_50: '#eef2ff', // Keeping for soft backgrounds if needed, or replace
  SLATE_900: '#0f172a',
  SLATE_800: '#1e293b',
  SLATE_600: '#475569',
  SLATE_500: '#64748b',
  SLATE_200: '#e2e8f0',
  SLATE_100: '#f1f5f9',
  SLATE_50: '#f8fafc',
  WHITE: '#ffffff',
  EMERALD_600: '#059669',
  AMBER_500: '#f59e0b',
  RED_500: '#ef4444',
  BLUE_500: '#3b82f6',
} as const;

// Theme Configuration
export const THEMES = {
  LIGHT: {
    mode: 'light' as const,
    colors: {
      primary: MODERN_PALETTE.SRM_400,
      primaryGradient: `linear-gradient(135deg, ${MODERN_PALETTE.SRM_400} 0%, ${MODERN_PALETTE.SRM_600} 100%)`,
      secondary: MODERN_PALETTE.SLATE_500,
      accent: MODERN_PALETTE.SRM_600,
      background: MODERN_PALETTE.SLATE_50,
      surface: MODERN_PALETTE.WHITE,
      glass: 'rgba(255, 255, 255, 0.9)', // More opaque for modern clean look
      text: MODERN_PALETTE.SLATE_900,
      textSecondary: MODERN_PALETTE.SLATE_600,
      border: MODERN_PALETTE.SLATE_200,
      success: MODERN_PALETTE.EMERALD_600,
      warning: MODERN_PALETTE.AMBER_500,
      error: MODERN_PALETTE.RED_500,
      info: MODERN_PALETTE.BLUE_500,
    },
  },
} as const;

// Role-based Navigation — per-page nav accent colors (Signal design system,
// docs/design/SIGNAL_DESIGN_SYSTEM.md's "Per-page nav accent set"). One OKLCH
// hue per nav CONCEPT, reused across roles when the concept repeats (Home,
// Meetings, Assessment, Control Panel); Application Phase's purple is locked
// from the design mockups. Only the active nav item is ever tinted by its
// color (the "single lamp" effect in Sidebar.tsx) — these never appear next
// to each other at full saturation, so hues only need to be distinct enough
// across a single role's own list, not globally unique.
const studentNavigation = [
  { label: 'Home', path: ROUTES.DASHBOARD, icon: 'Home', color: 'oklch(51% 0.19 262)' },
  { label: 'Application', path: ROUTES.APPLICATION, icon: 'Users', color: 'oklch(55% 0.18 300)' },
  { label: 'Submission', path: ROUTES.SUBMISSION, icon: 'Upload', color: 'oklch(58% 0.13 165)' },
  { label: 'Assessment', path: ROUTES.ASSESSMENT, icon: 'FileText', color: 'oklch(65% 0.15 75)' },
  { label: 'Meetings', path: ROUTES.MEETINGS, icon: 'Calendar', color: 'oklch(58% 0.15 200)' },
];

export const ROLE_NAVIGATION = {
  student: studentNavigation,
  faculty: [
    { label: 'Home', path: ROUTES.DASHBOARD, icon: 'Home', color: 'oklch(51% 0.19 262)' },
    { label: 'Projects', path: ROUTES.FACULTY_PROJECTS, icon: 'FolderOpen', color: 'oklch(60% 0.17 45)' },
    { label: 'Applications', path: '/dashboard/faculty/applications', icon: 'Users', color: 'oklch(60% 0.14 135)' },
    { label: 'Assessment', path: '/dashboard/faculty/assessment', icon: 'Award', color: 'oklch(65% 0.15 75)' },
    { label: 'Meetings', path: '/dashboard/faculty/meetings', icon: 'Calendar', color: 'oklch(58% 0.15 200)' },
    { label: 'Panel Duties', path: '/dashboard/faculty/panels', icon: 'UserCheck', color: 'oklch(58% 0.17 335)' },
  ],
  coordinator: [
    { label: 'Home', path: ROUTES.DASHBOARD, icon: 'Home', color: 'oklch(51% 0.19 262)' },
    { label: 'Projects', path: ROUTES.FACULTY_PROJECTS, icon: 'FolderOpen', color: 'oklch(60% 0.17 45)' },
    { label: 'Applications', path: '/dashboard/faculty/applications', icon: 'Users', color: 'oklch(60% 0.14 135)' },
    { label: 'Assessment', path: '/dashboard/faculty/assessment', icon: 'Award', color: 'oklch(65% 0.15 75)' },
    { label: 'Meetings', path: '/dashboard/faculty/meetings', icon: 'Calendar', color: 'oklch(58% 0.15 200)' },
    { label: 'Panel Duties', path: '/dashboard/faculty/panels', icon: 'UserCheck', color: 'oklch(58% 0.17 335)' },
    { label: 'Control Panel', path: '/dashboard/control', icon: 'Settings', color: 'oklch(50% 0.15 250)' },
  ],
  admin: [
    { label: 'Home', path: ROUTES.DASHBOARD, icon: 'Home', color: 'oklch(51% 0.19 262)' },
    { label: 'Eligibility Upload', path: '/dashboard/admin/eligibility', icon: 'Upload', color: 'oklch(60% 0.15 145)' },
    { label: 'Term Plan', path: '/dashboard/admin/terms', icon: 'CalendarRange', color: 'oklch(58% 0.14 195)' },
    { label: 'Feedback', path: '/dashboard/admin/feedback', icon: 'MessageSquare', color: 'oklch(58% 0.16 300)' },
    { label: 'Control Panel', path: '/dashboard/admin/control', icon: 'Settings', color: 'oklch(50% 0.15 250)' },
    { label: 'Notification Rules', path: '/dashboard/admin/notification-channels', icon: 'Bell', color: 'oklch(60% 0.18 330)' },
    { label: 'Institute Enrolments', path: ROUTES.ADMIN_INSTITUTES, icon: 'Building2', color: 'oklch(56% 0.16 40)' },
    // M5: platform-wide pricing lever, deliberately admin-only (not MD7-widened to
    // institute-admin) — same exclusion category as Institute Enrolments/Feedback.
    { label: 'Promo Codes', path: ROUTES.ADMIN_PROMO_CODES, icon: 'Percent', color: 'oklch(62% 0.16 85)' },
    // Deliberately lower lightness/chroma than the rest of the set — Master
    // Control is the highest-stakes admin surface, so its accent reads as a
    // muted, serious navy rather than another bright category color.
    { label: 'Master Control', path: '/dashboard/admin/system', icon: 'Shield', color: 'oklch(38% 0.06 240)' },
  ],
  'view-only': [
    { label: 'Home', path: ROUTES.DASHBOARD, icon: 'Home', color: 'oklch(51% 0.19 262)' },
    { label: 'Student Performance', path: ROUTES.VIEW_ONLY_STUDENTS, icon: 'BookOpen', color: 'oklch(60% 0.14 135)' },
    { label: 'Faculty Performance', path: ROUTES.VIEW_ONLY_FACULTY, icon: 'Users', color: 'oklch(60% 0.17 45)' },
    { label: 'Mark Distribution', path: ROUTES.VIEW_ONLY_MARKS, icon: 'BarChart3', color: 'oklch(65% 0.15 75)' },
    // Deliberately lower lightness/chroma, same treatment as admin's Master
    // Control accent — this is the highest-stakes read surface for this role.
    { label: 'Institute Registry', path: ROUTES.VIEW_ONLY_REGISTRY, icon: 'Shield', color: 'oklch(38% 0.06 240)' },
  ],
  // M3 (docs/plan/MONETIZATION_PLAN.md): a paying institute's own scoped console — same
  // Term Plan/Eligibility Upload/Control Panel/Notification Rules surfaces the global admin
  // uses (each already institute-scoped server-side for this role since M1), plus a
  // scoped Master Control. Deliberately omits Institute Enrolments and Feedback (MD7
  // exclusions — those stay global-admin-only). Billing (M3.1) is deliberately NOT a nav
  // item here — it's a standalone, new-tab page linked from the sidebar's profile popover
  // (Sidebar.tsx), not part of the in-app page set.
  'institute-admin': [
    { label: 'Home', path: ROUTES.DASHBOARD, icon: 'Home', color: 'oklch(51% 0.19 262)' },
    { label: 'Term Plan', path: '/dashboard/admin/terms', icon: 'CalendarRange', color: 'oklch(58% 0.14 195)' },
    { label: 'Eligibility Upload', path: '/dashboard/admin/eligibility', icon: 'Upload', color: 'oklch(60% 0.15 145)' },
    { label: 'Control Panel', path: '/dashboard/admin/control', icon: 'Settings', color: 'oklch(50% 0.15 250)' },
    { label: 'Notification Rules', path: '/dashboard/admin/notification-channels', icon: 'Bell', color: 'oklch(60% 0.18 330)' },
    // Same deliberately muted accent as the global admin's Master Control — highest-stakes
    // surface in this role's own list too.
    { label: 'Master Control', path: '/dashboard/admin/system', icon: 'Shield', color: 'oklch(38% 0.06 240)' },
  ],

} as const;

function findActiveNavItem(role: string | undefined, pathname: string) {
  const items = role ? (ROLE_NAVIGATION as Record<string, readonly { path: string; color: string }[]>)[role] || [] : [];
  return items.find((item) =>
    pathname === item.path || (item.path !== ROUTES.DASHBOARD && pathname.startsWith(item.path))
  );
}

/**
 * A role's nav accent colors, in nav order, de-duplicated. ShellBackdrop
 * rotates its sphere cluster through this sequence — the active page's color
 * always occupies the dominant slot, with the next colors in the role's own
 * nav order filling the remaining slots, so switching pages visibly rotates
 * the cluster rather than just recoloring one sphere in place.
 */
export function getRoleNavColors(role: string | undefined): string[] {
  const items = role ? (ROLE_NAVIGATION as Record<string, readonly { color: string }[]>)[role] || [] : [];
  const colors: string[] = [];
  for (const item of items) {
    if (!colors.includes(item.color)) colors.push(item.color);
  }
  return colors.length ? colors : ['oklch(51% 0.19 262)'];
}

/** Index of the active nav item's color within getRoleNavColors(role). */
export function getActiveNavColorIndex(role: string | undefined, pathname: string): number {
  const active = findActiveNavItem(role, pathname);
  if (!active) return 0;
  const idx = getRoleNavColors(role).indexOf(active.color);
  return idx === -1 ? 0 : idx;
}

export const DEPARTMENTS = [
  'Computer Science and Engineering',
  'Electronics and Communications Engineering',
  'Electricals and Electronics Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Others',
] as const;

export const SPECIALISATIONS = [
  'Artificial Intelligence and Machine Learning',
  'Big Data Analytics',
  'Cyber Security',
  'Distributed and Cloud Computing',
  'Internet of things (IoT)',
  'Others',
] as const;

export const INITIALS = ['Prof.', 'Dr.', 'Mr.', 'Ms.'] as const;

export const DESIGNATIONS = [
  'Professor',
  'Associate Professor',
  'Assistant Professor',
  'Ad-Hoc',
] as const;

export const GENDERS = ['Male', 'Female', 'Other'] as const;


// Helper function to check if user is a student (P1: single 'student' role;
// project-type membership resolves via Enrollment on the API)
export const isStudentRole = (role: string | undefined): boolean => role === 'student';

// Local Storage Keys
export const STORAGE_KEYS = {
  AUTH_TOKEN: 'srm_portal_token',
  REFRESH_TOKEN: 'srm_portal_refresh_token',
  USER_DATA: 'srm_portal_user',
  THEME: 'srm_portal_theme',
  /** Isolated from THEME on purpose — public marketing/auth surfaces (landing,
   * login, legal, verify) default to dark and never inherit or write the
   * dashboard's own light/dark preference, and vice versa. */
  PUBLIC_THEME: 'colabhub_public_theme',
  SIDEBAR_COLLAPSED: 'srm_portal_sidebar_collapsed',
} as const;
