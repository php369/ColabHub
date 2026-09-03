/**
 * Query-key registry (P9A.1) — the single source of truth for every TanStack
 * Query cache key in the app. One typed factory per domain so invalidation is
 * precise and greppable: `queryClient.invalidateQueries({ queryKey: queryKeys.windows.all })`
 * hits every windows query; `queryKeys.windows.byTrack(id)` hits exactly one.
 *
 * Conventions:
 * - Every domain exposes `all` (the root segment) for broad invalidation.
 * - Factories return `as const` tuples — never build keys inline in components.
 * - Params that change the response belong in the key (filters, pagination);
 *   params that don't (e.g. an auth token) never do.
 */

export const queryKeys = {
  /** /users/dashboard-data + active-term lookups shown on the home pages. */
  dashboard: {
    all: ['dashboard'] as const,
    data: () => ['dashboard', 'data'] as const,
    /** /users/faculty-dashboard (P9A.5) — the faculty home action-queue aggregate. */
    faculty: () => ['dashboard', 'faculty'] as const,
  },

  /** Terms, tracks, project types — admin-configured, changes rarely. */
  terms: {
    all: ['terms'] as const,
    active: () => ['terms', 'active'] as const,
    detail: (termId: string) => ['terms', 'detail', termId] as const,
    list: (status?: string, instituteId?: string | null) =>
      ['terms', 'list', status ?? 'any', instituteId ?? 'any'] as const,
    /** Per-institute project-type list. instituteId: admin's Term Plan picker selection (G4); undefined for every other role, which the server pins to its own session institute. */
    projectTypes: (instituteId?: string | null) => ['terms', 'project-types', instituteId ?? 'own'] as const,
    /** Active term + its finalized tracks + project-type labels (useTermTracks). instituteId: admin's ControlPanel picker selection (G8); undefined for every other role, which the server pins to its own session institute regardless. */
    activeTracks: (instituteId?: string | null) => ['terms', 'active-tracks', instituteId ?? 'own'] as const,
    /** Lean track-option list for non-coordinator consumers (useActiveTracks). instituteId: G10's Add User drawer (admin only); undefined for every other caller. */
    finalizedTrackOptions: (instituteId?: string | null) => ['terms', 'finalized-track-options', instituteId ?? 'own'] as const,
  },

  /** Assessment/application/etc. windows. */
  windows: {
    all: ['windows'] as const,
    /** G8: instituteId is the admin ControlPanel picker's selection (undefined for every other role). */
    control: (instituteId?: string | null) => ['windows', 'control', instituteId ?? 'own'] as const,
    /** Raw window list for a track — shared fetch shape (array). */
    listByTrack: (trackId: string) => ['windows', 'list', trackId] as const,
    /** Derived: is the proposal window open right now? (boolean — never reuse listByTrack). */
    proposalOpen: (trackId: string) => ['windows', 'proposal-open', trackId] as const,
    /** Derived: application window status object for the student application phase. */
    applicationPhase: (trackId: string) => ['windows', 'application-phase', trackId] as const,
    /** @deprecated Prefer listByTrack / proposalOpen / applicationPhase — kept for broad invalidation greps. */
    byTrack: (trackId: string) => ['windows', trackId] as const,
  },

  /** Groups and group membership. */
  groups: {
    all: ['groups'] as const,
    mine: () => ['groups', 'mine'] as const,
    detail: (groupId: string) => ['groups', 'detail', groupId] as const,
  },

  /** P3 application-phase surfaces (split flow, marketplace, join requests). */
  applicationPhase: {
    all: ['application-phase'] as const,
    enrollments: () => ['application-phase', 'enrollments'] as const,
    state: (trackId: string) => ['application-phase', 'state', trackId] as const,
    marketplace: (trackId: string, filters: Record<string, string>) =>
      ['application-phase', 'marketplace', trackId, filters] as const,
    joinIncoming: () => ['application-phase', 'join-requests', 'incoming'] as const,
    joinOutgoing: (trackId?: string) =>
      ['application-phase', 'join-requests', 'outgoing', trackId] as const,
    meetingRequests: (trackId?: string) =>
      ['application-phase', 'meeting-requests', trackId] as const,
    facultyMeetingRequests: (status?: string) =>
      ['application-phase', 'meeting-requests', 'faculty', status ?? 'any'] as const,
    eligibleSourceProjects: () =>
      ['application-phase', 'carry-forward', 'eligible-projects'] as const,
    myCarryForward: (trackId: string) =>
      ['application-phase', 'carry-forward', 'mine', trackId] as const,
  },

  /** Faculty-side application triage. */
  applications: {
    all: ['applications'] as const,
    faculty: (filters?: Record<string, string>) =>
      ['applications', 'faculty', filters ?? {}] as const,
  },

  /** Meetings + MoM lifecycle. */
  meetings: {
    all: ['meetings'] as const,
    mine: () => ['meetings', 'mine'] as const,
    detail: (meetingId: string) => ['meetings', 'detail', meetingId] as const,
    /** /meetings/student (P9A.6). */
    student: () => ['meetings', 'student'] as const,
    /** /meetings/faculty (P9A.6). */
    faculty: () => ['meetings', 'faculty'] as const,
    /** /meetings/reschedule-requests/faculty (P9A.6). */
    rescheduleRequests: (status?: string) => ['meetings', 'reschedule-requests', status ?? 'any'] as const,
  },

  /** Faculty-owned projects (P9A.6: meetings schedule dropdown, faculty ProjectsPage). */
  projects: {
    all: ['projects'] as const,
    faculty: (filters?: Record<string, string>) => ['projects', 'faculty', filters ?? {}] as const,
  },

  /** Submissions (solo + group) and the student's per-track bundle. */
  submissions: {
    all: ['submissions'] as const,
    my: () => ['submissions', 'my'] as const,
    /** Composite: solo submissions + evaluations + per-component group submissions
     *  for one (track, group) pair — what useStudentTrackData renders from. */
    studentBundle: (trackId: string, groupId?: string) =>
      ['submissions', 'student-bundle', trackId, groupId ?? 'solo'] as const,
  },

  /** StudentEvaluation reads (grades). */
  evaluations: {
    all: ['evaluations'] as const,
    my: () => ['evaluations', 'my'] as const,
    releasedCount: (trackId: string) => ['evaluations', 'released-count', trackId] as const,
    /** Grade-release eligibility (every DOM component's windows closed) for a track. */
    gradeReleaseEligibility: (trackId: string) => ['evaluations', 'grade-release-eligibility', trackId] as const,
  },

  /** Notification center (bell + page). List params are part of the key. */
  notifications: {
    all: ['notifications'] as const,
    list: (params: { limit: number; skip?: number }) =>
      ['notifications', 'list', params.limit, params.skip ?? 0] as const,
  },

  /** P3 item 6 — coordinator/admin group-size extension request decisions. */
  extensions: {
    all: ['extensions'] as const,
    /** instituteId: admin's ControlPanel picker selection (G8); undefined for every other role, server-scoped to its own institute. */
    list: (status?: string, instituteId?: string | null) =>
      ['extensions', 'list', status ?? 'any', instituteId ?? 'own'] as const,
  },

  /** External evaluation panels (P6). */
  panels: {
    all: ['panels'] as const,
    byTrack: (trackId: string) => ['panels', trackId] as const,
    duties: () => ['panels', 'duties'] as const,
    conflicts: (trackId: string) => ['panels', 'conflicts', trackId] as const,
    /** /panels/assignments/:id/marks (P9A.6) — 10s-polled near-realtime co-panelist sync. */
    assignmentMarks: (assignmentId: string) => ['panels', 'assignment-marks', assignmentId] as const,
  },

  /** Admin/coordinator: audit viewer, analytics, exports, system config. */
  admin: {
    all: ['admin'] as const,
    /** G10: Master Control's Audit tab — instituteId is the picker's selection ('all' when unset). */
    audit: (filters: Record<string, unknown> | undefined, instituteId?: string | null) =>
      ['admin', 'audit', filters ?? {}, instituteId ?? 'all'] as const,
    auditFacets: () => ['admin', 'audit-facets'] as const,
    analytics: (kind: string, params?: Record<string, string>) =>
      ['admin', 'analytics', kind, params ?? {}] as const,
    /** Stub key — no admin UI reads/writes SystemConfig yet (P9A.7 named gap). */
    systemConfig: () => ['admin', 'system-config'] as const,
    /** G9: instituteId is the admin's picked institute for this page (required — no cross-institute view). */
    notificationChannels: (instituteId?: string | null) => ['admin', 'notification-channels', instituteId ?? 'none'] as const,
    emailVolume: () => ['admin', 'email-volume'] as const,
    emailProvider: () => ['admin', 'email-provider'] as const,
    /** Global-admin master switch for the self-serve institute-onboarding funnel. */
    onboardingEnabled: () => ['admin', 'onboarding-enabled'] as const,
    institutes: () => ['admin', 'institutes'] as const,
    /** M5: promo-code management panel — list + per-code redemptions. */
    promoCodes: () => ['admin', 'promo-codes'] as const,
    promoCodeRedemptions: (id: string) => ['admin', 'promo-codes', id, 'redemptions'] as const,
    instituteFleetStats: () => ['admin', 'institute-fleet-stats'] as const,
    /** Global admin home: revenue, growth, attention list, sign-up funnel. */
    platformOverview: () => ['admin', 'platform-overview'] as const,
    feedback: (filters?: Record<string, string>) => ['admin', 'feedback', filters ?? {}] as const,
    /** G10: Master Control's institute filter threads through every tab's own query key below. */
    users: (filters?: Record<string, string>) => ['admin', 'users', filters ?? {}] as const,
    projects: (filters?: Record<string, string>) => ['admin', 'projects', filters ?? {}] as const,
    eligibility: (filters?: Record<string, string>) => ['admin', 'eligibility', filters ?? {}] as const,
    /** Master Control's Applications tab (D9; G10 added instituteId) — GET /applications. */
    applications: (instituteId?: string | null) => ['admin', 'applications', instituteId ?? 'all'] as const,
    /** Master Control's Groups tab (D9; G10 added instituteId) — one /groups?trackId= fetch per active track, merged client-side. */
    groups: (trackIds: string[], instituteId?: string | null) => ['admin', 'groups', trackIds, instituteId ?? 'all'] as const,
    /** Master Control's Meetings tab (D9; G10 added instituteId) — GET /meetings/admin. */
    meetings: (instituteId?: string | null) => ['admin', 'meetings', instituteId ?? 'all'] as const,
  },

  /** Coordinator ControlPanel aggregates not covered by another domain. */
  control: {
    all: ['control'] as const,
    stats: () => ['control', 'stats'] as const,
    /** Shared Home card. Scope and admin's institute pick both vary the result. */
    trackHealth: (scope: string, instituteId?: string | null) =>
      ['control', 'track-health', scope, instituteId ?? 'own'] as const,
    /** Institute-admin's recent-activity counts. */
    userStats: (instituteId?: string | null) =>
      ['control', 'users-stats', instituteId ?? 'own'] as const,
    panels: (trackId: string) => ['control', 'panels', trackId] as const,
    exports: () => ['control', 'exports'] as const,
    /** PanelsPage's swap-modal candidate pool — instituteId is the admin ControlPanel picker's selection (G8; undefined for every other role, server-scoped to their own institute). */
    facultyPool: (instituteId?: string | null) => ['control', 'faculty-pool', instituteId ?? 'own'] as const,
  },

  /** M3: institute-admin's own Billing page. */
  billing: {
    all: ['billing'] as const,
    status: () => ['billing', 'status'] as const,
    invoices: () => ['billing', 'invoices'] as const,
  },

  /** Institution-wide, read-only view for the D11 view-only role. */
  viewOnly: {
    all: ['view-only'] as const,
    /** instituteId: admin's picker selection (G10) or the view-only user's own institute (G11); undefined = every institute. */
    overview: (instituteId?: string | null) => ['view-only', 'overview', instituteId ?? 'all'] as const,
  },

  /** Public, unauthenticated data (institute info for legal/landing pages). */
  publicData: {
    all: ['public'] as const,
    instituteInfo: () => ['public', 'institute-info'] as const,
    /** Logged-out read of the onboarding master switch (funnel entry points). */
    onboardingStatus: () => ['public', 'onboarding-status'] as const,
  },

  /** Per-user settings (P9A.6): Google Calendar connection. */
  settings: {
    all: ['settings'] as const,
    calendarStatus: () => ['settings', 'calendar-status'] as const,
  },
} as const;

/**
 * Per-domain staleTime policy (ms). The QueryClient default stays 5 min;
 * these are the deliberate deviations — pass them where a domain's hooks
 * create queries. `refetchOnWindowFocus` stays OFF globally until 9A.2's
 * dirty-form guard exists (P9A_PLAN 9A.1 note).
 */
export const staleTimes = {
  /** Admin-configured, changes rarely mid-session: tracks, DOM, project types. */
  config: 10 * 60 * 1000,
  /** Default-ish live data: dashboards, lists the user acts on. */
  standard: 2 * 60 * 1000,
  /** Hot data that other actors mutate: notifications, panel marks sync. */
  live: 30 * 1000,
} as const;
