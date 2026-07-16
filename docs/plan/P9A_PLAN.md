# Phase 9A — UX polish: analysis & sub-phase decomposition

**Created:** 2026-07-16 · **Parent:** [MASTER_PLAN.md](MASTER_PLAN.md) § Phase 9A ·
**Analysis by:** Fable 5 (satisfies the model-usage-policy "validate the plan before executing a
new phase" checkpoint — this document *is* that validation).

Phase 9A as written in the master plan is six workstreams (state layer, session/form safety, home
rebuilds, empty states, responsive retrofit, general polish + shadcn consistency) spanning ~104
page files, ~35 route entries, and 5 roles. Too large for one execution unit. This document splits
it into **eight sub-phases (9A.1–9A.8)**, each independently executable, verifiable, and
committable, following the same protocol as top-level phases (verify N−1 in
[PHASE_STATUS.md](PHASE_STATUS.md), execute, verify, record evidence).

---

## Owner directives (2026-07-16 — locked, apply across all sub-phases)

| # | Directive |
|---|-----------|
| O1 | **Do NOT touch the sidebar's custom liquid-glass component** — the glass-effect indicator that slides on tab changes stays exactly as it is (owner explicitly loves it). Any 9A.3 layout-shell/responsive work wraps *around* it; behavior, visuals, and animation are preserved byte-for-byte. |
| O2 | **Empty states are a logic problem, not just a visual one.** For every empty-state site: verify the *condition* that shows it (loading vs. truly-empty vs. error must be three distinct states — never show "No X yet" while data is still loading or after a failed fetch) and the *content* (message/action must match the actual reason it's empty, e.g. "window not open yet" ≠ "nothing submitted"). Fix wrong conditions found, don't just reskin them. |
| O3 | **"Keep me signed in" is broken in production** — users get signed out quickly even though the refresh token is long-lived (30d). This is a real bug, root-caused and fixed in 9A.2 (see findings §8), and its fix is a hard acceptance criterion for that sub-phase. |
| O4 | **Loading glitches/flicker must be root-caused, not papered over.** Components visibly flicker/double-render before settling — most prominently Control Panel and its sub-pages, but elsewhere too. Find the actual cause(s) (remount-on-tab-change, loading-state resets, Suspense-fallback + data-spinner double flash, auth-gate re-renders…) and eliminate them so every navigation has exactly **one** loading transition. Streamlined, predictable, convenient, modern, polished — crisp on the minute details. |
| O5 | **Aim for perfection.** "Works" is not the bar for this phase; every touched surface should feel finished — no layout shift, no dangling states, no rough edges left "for later." |
| O6 | **Ace the aesthetics — mesmerising.** Visual quality is a first-class goal of 9A, on par with correctness: refined typography/spacing rhythm, intentional motion, cohesive color and depth. 9A.8's polish pass judges surfaces against this bar, not against "acceptable." |

## Current-state findings (2026-07-16 survey, grounding the split)

1. **TanStack Query v5 is already installed and configured** (`@tanstack/react-query` +
   devtools in `apps/web/package.json`; `QueryClientProvider` in `App.tsx` with `retry: 1`,
   `refetchOnWindowFocus: false`, `staleTime: 5 min`) — but only **8 files** use it (the P3-era
   `pages/student/application/hooks.ts`, faculty applications surface, `ProjectLineage`,
   extension approvals). Everything else fetches raw `api.*` inside `useEffect` (~24+ page files
   across coordinator ControlPanel, faculty, dashboard, student, settings, assessments, admin).
   So 9A's "state layer" task is a **migration + patterning problem**, not an introduction.
2. **`components/ui` is a hybrid.** A shadcn-style lowercase set already exists (`dialog`,
   `dropdown-menu`, `select`, `table`, `tabs`, `tooltip`, `popover`, `checkbox`, `switch`,
   `label`, `skeleton`, `sonner`) alongside a legacy PascalCase custom set (`Modal`,
   `ConfirmationModal`, `GlassCard`, `GlowButton`, `CustomCursor`, `Sheet`, `Card`, `Input`,
   `Textarea`, …). The master plan's "use shadcn-styled components for consistency" note means
   converging on the shadcn set and migrating P0–P8-added surfaces off ad-hoc/legacy pieces.
3. **Empty states are ad-hoc** in ~21 page files (inline "No X yet" divs, inconsistent icons/
   spacing); at least one `window.confirm` survives in `StudentDashboard.tsx`.
4. **Spinners vs skeletons is split** ~20 files still spinner-based vs ~27 using some skeleton.
5. **Session machinery partially exists:** `utils/session.ts` (silent refresh on tab focus,
   cross-tab logout, refresh-timer scheduling), `utils/tokenRefreshQueue.ts`,
   `utils/persistent-auth.ts`. Gaps for item 7: no dirty-form protection anywhere (a background
   refetch can remount/reset forms), no draft persistence, no inactivity re-auth UX, and
   `session.ts`'s `handleTokenRefresh` is a stub (`console.log`) — the authStore wiring must be
   verified end-to-end in 9A.2.
6. **Home dashboards are stale P0-era code.** `StudentDashboard.tsx` hardcodes group capacity
   ("Members (x / 4)" — violates the no-hardcoding rule; track `groupRules.maxSize` owns this),
   reads the **pre-P1** `user.assignedProject` shape, and doesn't surface faculty/cabin, project
   ID, timeline, or DOM/rubrics. `FacultyDashboard.tsx` is a 24-line stub. Items 19/20 are full
   rebuilds, likely needing small **read-only** API aggregates (no schema changes).
7. **Responsive baseline unknown for P0–P5-era surfaces** (D22 became a standing rule only at
   5R): the layout shell (`Sidebar.tsx` 522 lines, `AppLayout.tsx`), coordinator ControlPanel
   (wizards, window tables, grading modals), admin TermPlan wizard, eligibility/master-control
   tables are the expected heavy fixes. The sidebar's liquid-glass sliding tab indicator is
   **out of bounds** per O1 — responsive work adapts the shell around it.
8. **Two overlapping session systems coexist** — the prime suspect for O3 (keep-me-logged-in
   bug). `utils/session.ts` (`sessionManager`) always reads/writes **localStorage** (its
   `useSessionStorage` flag is only flipped by dead mock-auth code), while
   `utils/persistent-auth.ts` (`persistentAuth`) picks localStorage **or sessionStorage based on
   `rememberMe`** — and `authStore` writes through *both* on login and refresh. Consequences to
   verify/fix in 9A.2: (a) the two systems can disagree about where tokens live, so a read path
   hitting the "wrong" store sees no token → logout; (b) `LoginPage` stashes the checkbox in
   `sessionStorage['remember_me']` *before* the Google OAuth redirect and `authStore` reads it
   after the callback — any flow that lands the callback in a fresh tab/window context loses the
   flag; (c) `session.ts`'s `handleStorageChange` dispatches `session-expired` when
   `AUTH_TOKEN` disappears "in another tab" — cross-system storage moves can self-trigger this;
   (d) `session.ts`'s `handleTokenRefresh` is a `console.log` stub, and `persistentAuth` runs
   its own `sessionCheckInterval` on top — refresh responsibility is split across three actors
   (session.ts timer, persistentAuth interval, axios 401 path in `tokenRefreshQueue`). 9A.2
   consolidates this into **one** session authority.

## Constraints carried into every sub-phase

- Both builds green at every sub-phase end (`tsc -p apps/api/tsconfig.build.json`, web
  `build:check`); API jest suite green (run with `RESEND_API_KEY` blanked per the documented
  sandbox condition); web `vitest` green.
- **No Mongoose schema changes.** New backend work is limited to read-only aggregate endpoints
  (dashboard data). Anything touching a schema triggers the advisor checkpoint per CLAUDE.md.
- Standing rules apply: no hardcoded institution/track specifics (the dashboards must read
  `TermTrack` config, not literals), audit + notification rules unaffected (read-only phase),
  server-side validation untouched.
- D22 responsive discipline for everything *touched*: 360 / 768 / 1024 / 1440 px, no horizontal
  page scroll, wide tables collapse to cards or scroll in their own container.
- Update PHASE_STATUS.md (sub-phase row + evidence) at each sub-phase end.

---

## Sub-phases

### 9A.1 — State-layer foundation (TanStack Query core)
**Objective:** make the already-installed query layer the app's standard data path, with the
shared patterns every later sub-phase reuses.
- Query-key registry (`src/lib/queryKeys.ts`): one typed factory per domain (dashboard, tracks,
  windows, groups, applications, meetings, submissions, evaluations, notifications, panels…) so
  invalidation is precise and greppable.
- QueryClient policy pass: per-domain `staleTime` conventions (config-ish data like tracks/DOM
  longer; live data like notifications shorter); keep `refetchOnWindowFocus` **off globally** for
  now — 9A.2 decides where it can be safely enabled once dirty-form protection exists.
- Shared helpers: a typed `useApiQuery`/`useApiMutation` wrapper around `utils/api.ts` (error
  toast convention, auth-failure passthrough to the refresh queue); an **optimistic mutation
  helper** (snapshot → optimistic cache write → rollback on error → invalidate on settle); a
  `usePrefetch` hook for hover/route-intent prefetching (used from nav/sidebar links and list
  rows from 9A.4 onward).
- Skeleton primitives: composed skeletons (stat card, table rows, list card, form block) on top
  of the existing `ui/skeleton.tsx`, exported from `components/ui` for the sweeps.
- Reference migrations (proof the patterns work — not the full sweep): `DashboardPage`'s
  dashboard-data fetch, `hooks/useTermTracks.ts`, `pages/student/hooks/useStudentTrackData`,
  and the notification center's list/unread-count polling (P8) onto `useQuery` keys.
- **Flicker root-cause investigation (O4):** before any sweep touches them, diagnose the
  double-flicker on Control Panel and its sub-pages (and catalogue other affected routes).
  Suspects to run down: children remounting on tab change (key/conditional-mount patterns),
  `useEffect` fetch + `loading=true` reset on every mount, lazy-route `<Suspense>` fallback
  flashing *then* the page's own spinner (two visible loading states per navigation), auth-gate
  (`isCheckingAuth`) re-renders unmounting the tree, and state updates landing in two paint
  frames. Deliverable: a written root-cause note per glitch class + the fix pattern each sweep
  must apply (cache-backed `useQuery` with `placeholderData`/`keepPreviousData`, stable mount
  keys, single Suspense boundary per route). Fix the Control Panel instances here as the
  reference implementation.

**Verify:** builds + tests green; devtools show the registry keys on migrated surfaces; a
migrated page reopened within staleTime renders instantly from cache (no spinner) — evidence via
code path + manual check; optimistic helper covered by a small vitest unit test (rollback path);
Control Panel tab switches show exactly one loading transition (no double flash) — root-cause
note committed with the fix patterns named per glitch class (O4).

### 9A.2 — Session & form safety (item 7 + O3)
**Objective:** background auth activity and refetches can never destroy in-progress user input —
and "Keep me signed in" actually keeps users signed in.
- **Fix the keep-me-logged-in bug (O3) via session-system consolidation:** root-cause the
  fast-signout against findings §8 — reproduce which of the four suspects (storage-location
  disagreement between `sessionManager` and `persistentAuth`, the `remember_me` flag lost across
  the OAuth redirect, `handleStorageChange` self-triggering `session-expired`, split refresh
  responsibility) actually fires, then collapse the **two parallel session systems into one
  authority** (one storage decision, one refresh scheduler, one expiry policy) instead of
  patching both. With `rememberMe: true`, a session must survive tab close, browser restart, and
  multi-day gaps up to the backend's 30-day refresh-token lifetime; with it false, exactly the
  browser session. Verify the backend side too (refresh-token rotation/expiry actually honoring
  `JWT_REFRESH_EXPIRES_IN`) before assuming the bug is frontend-only.
- **Invisible token refresh:** trace and finish the `session.ts` → authStore →
  `tokenRefreshQueue` wiring end-to-end (the `handleTokenRefresh` stub); single-flight refresh;
  a 401 mid-session silently refreshes and replays without redirect or state loss; only a failed
  *refresh* logs out.
- **Dirty-form registry:** a small context (`useFormGuard(formId, isDirty)`) that (a) suppresses
  query invalidation-triggered refetches for registered surfaces while dirty (TanStack
  `enabled`/predicate-based invalidation from 9A.1's helpers), (b) arms a react-router blocker +
  `beforeunload` prompt, (c) is consulted before any programmatic `navigate` from background
  events (e.g. session expiry).
- **Draft persistence:** sessionStorage-backed draft store (namespaced per user+form) for the
  long free-text forms — student application/proposal forms, MoM summary, meeting request,
  grading modal entries (marks + absent reason), feedback widget. Restore-on-remount with a
  "draft restored" affordance; clear on successful submit. (Files can't persist — metadata only.)
- **Inactivity handling:** idle detection → on expiry of the *refresh* path, an overlay re-auth
  prompt that keeps the page mounted (state + drafts intact) instead of a hard redirect to
  `/login`; successful re-auth dismisses in place.

**Verify:** with a form dirty, force a token refresh + a query invalidation → input intact
(manual + a vitest test on the draft store and guard reducer); idle → re-auth → same page, same
draft; no full-page redirect on background 401-refresh-success; **keep-me-logged-in: login with
the box checked → close browser → reopen next day (simulated via clock/expiry manipulation) →
still signed in without re-auth; root-cause of the fast-signout documented in evidence** (O3);
exactly one session authority remains (grep: no live call sites on the retired one); builds +
tests green.

### 9A.3 — Shared UI kit: empty states, shadcn convergence, responsive primitives
**Objective:** build (and prove on the layout shell) every shared piece the sweeps will apply.
- **`EmptyState` component** (icon + message + optional action button, size variants, consistent
  with the design system) exported from `components/ui`; adopt it in 3–4 representative places
  now (dashboard "no applications", notifications, meetings) — full adoption happens in the
  sweeps (9A.6/9A.7). Per **O2**, the component's API must force correct semantics: it takes a
  distinct variant/reason (`empty` | `error` | `not-yet-open` | `filtered-out`…) and callers
  must be in a settled non-loading, non-error state to render the `empty` variant — making the
  "shows 'No X yet' while loading/errored" class of bug unrepresentable. Each adoption site's
  existing show-condition and message are **audited against the expected logic and corrected**,
  not transplanted as-is.
- **shadcn convergence:** audit `components/ui`; declare the lowercase shadcn set canonical; add
  the missing pieces the sweeps need (e.g. `alert-dialog` to replace `ConfirmationModal`/
  `window.confirm`, `sheet` normalization for mobile drawers, `command` if the palette stays);
  document the mapping (legacy → canonical) in the component index; migrate **new-in-P0–P8
  components** that used ad-hoc dropdowns/modals per the master-plan note — starting with
  whatever the layout shell and both home pages consume.
- **Responsive primitives:** a wide-table wrapper (`overflow-x-auto` container + optional
  card-collapse-at-`sm` variant), touch-target sizing conventions, and a **mobile-responsive
  layout shell**: Sidebar as a drawer under `lg`, AppLayout header behavior at 360px — the shell
  gates every route, so it lands here, before the per-surface sweeps. **Hard constraint (O1):**
  the sidebar's liquid-glass sliding tab indicator is untouched — identical component, identical
  animation, identical visuals at desktop widths; the drawer work only changes how/when the
  sidebar container is presented on small screens, never what's inside it.

**Verify:** builds green; layout shell + home routes usable at 360/768/1024/1440 with zero
horizontal page scroll; sidebar liquid-glass sliding indicator visually and behaviorally
identical at desktop widths — diff on its component file(s) is empty or whitespace-only (O1);
no `window.confirm` on migrated surfaces; EmptyState rendered in the representative spots with
correct variant semantics (O2); component-mapping doc exists.

### 9A.4 — Student home rebuild (item 19)
**Objective:** the student dashboard becomes the lifecycle-aware landing page.
- Progressive disclosure by enrollment state: pre-formation (path choice CTA) → group card after
  formation (capacity from `groupRules.maxSize`/`maxSizeOverride`, **not** the hardcoded "4") →
  faculty card with `cabinLocation` after assignment → project card with D14 project ID after
  acceptance; `StudentPanelCard` (P6) stays.
- **Timeline:** upcoming/open/closed windows from the track DOM (component names as configured),
  meeting schedule, grade-release events — the "what's next" strip.
- DOM/rubrics link visible from day one of term (item 25 surface, reused not rebuilt).
- Kill the stale pre-P1 data shapes: everything resolves via the Enrollment-based
  dashboard-data; extend that endpoint (read-only) where fields are missing (cabin, project ID,
  window summary) rather than adding client-side fan-out fetches.
- Built on 9A.1 queries + 9A.3 kit (skeletons, EmptyState, canonical components); responsive per
  D22 from the start.

**Verify:** seeded walkthrough at each lifecycle stage shows exactly the right cards (jest-able
at the aggregate-endpoint level + manual UI pass); zero institution/capacity literals (grep);
360px clean; builds + tests green.

### 9A.5 — Faculty home rebuild (item 20)
**Objective:** the faculty dashboard becomes an action queue, not a stub.
- Cards + deep links: supervised groups/projects (per track), pending applications count,
  pending MoM approvals, grading progress per DOM component, panel duties (P6 duties endpoint),
  today's/upcoming meetings + pending reschedule/meeting requests.
- One read-only aggregate endpoint (`GET /api/v1/users/faculty-dashboard` or an extension of the
  existing dashboard-data) so the page is 1–2 queries, not N fan-out calls; coordinator flag
  surfaces coordinator shortcuts.
- Same foundation as 9A.4 (queries, kit, responsive, skeletons).

**Verify:** seeded faculty with pending items in every category sees correct counts and each
deep link lands on the right filtered surface; aggregate endpoint jest-covered; 360px clean;
builds + tests green.

### 9A.6 — Surface sweep I: student + faculty + shared pages
**Objective:** apply the 9A.1–9A.3 system to every remaining student/faculty/shared surface.
Scope: student application workspace + marketplace, submission/assessment pages, meetings
(student + faculty), faculty applications/triage + panels duties, notifications page, settings,
projects, help/support, auth/legal/public pages.
- Migrate remaining raw `useEffect` fetches on these surfaces to the query layer (registry keys,
  skeletons replace spinners, cached back-navigation).
- Optimistic updates where interaction is hot: application actions, meeting confirm/decline,
  mark-read, grading saves (with 9A.2 rollback safety).
- **9A.2 carry-forward (dirty-form guard + drafts):** 9A.2 built `useFormGuard`/`useDraftForm` and
  proved the pattern on one representative form (FeedbackWidget) but explicitly deferred full
  adoption — these surfaces weren't yet query-migrated, so wiring drafts/guard into them first
  would have meant touching each file twice. Wire `useFormGuard`+`useDraftForm` into the student
  application/proposal forms, the MoM summary upload, and the meeting-request form as each is
  migrated in this sweep. Also: `useAnyFormDirty`/`useIsFormDirty` (9A.2's dirty-registry selectors)
  currently have **zero consumers** — item 7a ("suppress query-invalidation-triggered refetches for
  registered surfaces while dirty") is unwired. When migrating these forms onto `useQuery`, gate
  their query's `enabled`/consult the guard before an `invalidateQueries` call touches their data so
  a background invalidation can't clobber in-progress input — this is the actual verification of 7a,
  not yet demonstrated anywhere.
- EmptyState + shadcn adoption per the 9A.3 mapping — every empty-state site's show-condition
  and content audited and corrected per O2, not just reskinned; hover/route-intent prefetch on
  list rows and nav links.
- Flicker elimination per the 9A.1 root-cause note (O4): every swept route gets exactly one
  loading transition per navigation — no fallback-then-spinner double flash, no remount flicker
  on tab/filter changes, no layout shift when data lands.
- Responsive retrofit at 360/768/1024/1440 per route, recorded in the viewport matrix (started
  here, completed in 9A.8): tables → card lists or scroll containers, modals usable on phones,
  touch targets.

**Verify:** zero raw `api.*`-in-`useEffect` fetches left on swept surfaces (grep); spinner count
on swept surfaces = 0; no double-flash on any swept route (manual pass, per O4); empty states on
swept surfaces render the correct variant for loading/error/truly-empty (spot-check each, per
O2); viewport matrix rows for student + faculty routes all pass; builds + tests green.

### 9A.7 — Surface sweep II: coordinator + admin + view-only pages
**Objective:** same treatment for the heaviest, oldest surfaces. Scope: coordinator ControlPanel
(window management, wizards, grading modals/pages, extensions, panels, exports, analytics),
admin TermPlan wizard + archive browser, eligibility, master control (audit viewer, system
config, notification channels, feedback), view-only dashboard.
- Query migration + skeletons + EmptyState + shadcn adoption as in 9A.6 (the 5 ControlPanel
  raw-fetch files are the biggest cluster).
- Responsive retrofit with the wide-table pattern everywhere (audit viewer, eligibility,
  analytics tables, wizard steps at 360px — wizards likely need stacked step navigation on
  phones); matrix rows for coordinator/admin/view-only routes.
- **9A.2 carry-forward:** wire `useFormGuard`+`useDraftForm` into grading modal entries (marks +
  absent reason) — see 9A.6's carry-forward note for the shared rationale and the still-unwired
  `useAnyFormDirty` refetch-suppression mechanic (item 7a).
- Control Panel is where O4's flicker is most prominent — this sweep is where the 9A.1 fix
  patterns get applied to every remaining ControlPanel sub-page and re-verified.

**Verify:** same grep/spinner/matrix/flicker/empty-state criteria as 9A.6 for these roles'
routes; Control Panel and every sub-page confirmed single-transition, no double flash (O4);
wizard completes end-to-end at 360px; builds + tests green.

### 9A.8 — Final polish + phase-level verification (item 34, O5/O6)
**Objective:** cross-cutting consistency pass and the master plan's own 9A verification, judged
against the owner's bar: perfection (O5) and mesmerising aesthetics (O6).
- Item-34 sweep: typography/spacing/color consistency across rebuilt surfaces, focus states,
  toast conventions, transition consistency, dead UI removed (e.g. `components/examples`,
  `design-system` page if unused), interaction feedback <100 ms on primary actions.
- **Aesthetics pass (O6):** a deliberate visual-refinement round over the highest-traffic
  surfaces (home pages, application workspace, grading, notifications) — spacing rhythm on a
  consistent scale, type hierarchy, intentional motion (entrances, hover/press states,
  tab transitions — taking cues from the sidebar's liquid-glass indicator, the owner's stated
  reference point for "great"), depth/elevation coherence, dark/light-surface consistency. Each
  surface is compared against its pre-9A state and must read as unambiguously *finished* — no
  layout shift, no orphaned states, no visual rough edges (O5).
- Complete + commit the **documented viewport test matrix** (per role × per route × 4 widths).
- Lighthouse/UX spot checks on both rebuilt home pages (record scores in evidence).
- Run the master plan's 9A verification criteria end-to-end (form survives background refresh +
  inactivity; responsive matrix passes; builds + tests green); write the consolidated P9A
  evidence block in PHASE_STATUS.md and mark the parent P9A row `DONE`.
- User onboarding modal: redesign completely. We want to collect the same data as currently in the feature each for student and faculty, but the UI experience needs to be upgraded. Redesign the entire onboarding experience for both Faculty and Student users into a modern, premium, production-ready guided onboarding flow instead of a single long form. The experience should begin with a clean welcome screen introducing the onboarding, explaining its purpose, and indicating that it takes approximately 2–3 minutes to complete. The onboarding should then guide users through logically grouped steps with clear progress indication, intuitive navigation (Back/Next), and a final review & confirmation screen before submission. The UI should feel like a polished SaaS application—clean, minimal, responsive, and optimized separately for desktop and mobile rather than simply scaling the same layout. Focus on reducing cognitive load, improving information hierarchy, creating a smooth and engaging first-time user experience with subtle, tasteful animations and transitions, while preserving all existing functionality, validation logic, and business rules. You are free to determine the optimal UX flow, step structure, layouts, interactions, and implementation based on current industry best practices and production-grade design standards. (Currently there issue in viewport, doesnt fit properly)

**Verify:** the master plan Phase 9A "Verify" block, in full. Then the **manual QA gate (D26)**
begins — owner tests every feature end-to-end; bugs fixed as 9A follow-up commits; sign-off
recorded before 9B.

---

## Sequencing rationale (dependencies)

```
9A.1 (query core) ─→ 9A.2 (form safety needs refetch control)
        │                       │
        └────→ 9A.3 (shared kit + layout shell) ─→ 9A.4 (student home) ─→ 9A.5 (faculty home)
                                                          │
                                                          └─→ 9A.6 (sweep I) ─→ 9A.7 (sweep II) ─→ 9A.8 (polish + verify)
```

- Foundation before consumers: every sweep applies 9A.1's patterns and 9A.3's components; doing
  sweeps first would mean touching ~100 files twice.
- 9A.2 immediately after 9A.1 because refetch-suppression is a query-layer concern and every
  later optimistic/refetch behavior must respect the dirty-form guard from day one.
- Home pages before sweeps: they're rebuilds (new code), not retrofits — building them on the
  finished kit avoids retrofitting brand-new pages in 9A.6.
- Responsive work rides **inside** each sweep (one pass per page covering query + shadcn +
  empty-state + responsive together) instead of a separate app-wide responsive phase — each page
  is touched exactly once; 9A.8 only verifies and documents.
