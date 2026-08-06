# Generalization Status — execution trace

Companion to [GENERALIZATION_PLAN.md](GENERALIZATION_PLAN.md). **This file is the source of truth
for what has been executed.** Before executing phase N, confirm its stated prerequisite is `DONE`
here and spot-check 2–3 of its evidence bullets — then proceed without re-auditing the codebase.

Update protocol (at the end of each phase): set status `DONE`, fill date + commit hash, and append a
tight evidence section below with 3–8 concrete, checkable claims (files created, tests passing,
behaviors demonstrated). Keep entries short — this file should stay legible, not become a second
`DESIGN_REFRESH_STATUS.md` (305KB).

| Phase | Title | Status | Completed | Commit |
|-------|-------|--------|-----------|--------|
| W1 | Faculty window visibility (application/submission/assessment) | DONE | 2026-08-06 | 57c6c76 |
| W2 | Grade-release fix (window removal + real visibility leak + GD3 enforcement gaps) | DONE | 2026-08-06 | 57c6c76 |
| G0 | Institute model + auth-path institute resolution | DONE | 2026-08-06 | 56e873c |
| G1 | Scoping infrastructure (denormalization + shared frontend context) | DONE | 2026-08-06 | 56e873c |
| G2 | Institute Enrolment admin flow | NOT STARTED | — | — |
| G3 | Generalized user onboarding | NOT STARTED | — | — |
| G4 | Term Plan institute picker | NOT STARTED | — | — |
| G5 | Eligibility Upload institute selector | NOT STARTED | — | — |
| G6 | Admin home: cross-institute fleet view | NOT STARTED | — | — |
| G7 | Feedback page institute filter | NOT STARTED | — | — |
| G8 | Control Panel institute scoping | NOT STARTED | — | — |
| G9 | Notification Rules institute scoping | NOT STARTED | — | — |
| G10 | Master Control institute filter + Add User | NOT STARTED | — | — |
| G11 | View-only dashboard redesign | NOT STARTED | — | — |
| G12 | Cloudflare Turnstile rollout confirmation | NOT STARTED | — | — |
| G13 | WhatsApp OTP mandatory mobile verification | NOT STARTED | — | — |

---

## Evidence log

*(Appended per phase on completion — newest at the bottom.)*

### W1 — Faculty window visibility (2026-08-06)

- `facultyDashboardService.ts` adds `applicationWindows`/`submissionWindows`/`assessmentWindows` to `FacultyDashboardData`, scoped to `projectCountByTrack` (tracks the faculty already has a project on) — same track set `dashboardTracks` uses. `proposalWindows` stays system-wide-active-tracks scoped, unchanged.
- `FacultyDashboard.tsx` renders one `WindowStatusRow` card per window type via the existing `WindowStatusRow` component.
- New test in `p9a5/facultyDashboard.test.ts`: faculty with a project in Track A only sees application/submission/assessment pills for Track A, proposal pills for both active tracks (A and B).
- Both builds green (`tsc` + `vite build`); full API test suite green except one pre-existing unrelated failure in `p3/applicationPhase.test.ts` (confirmed via `git stash` — fails identically on unmodified `main`).

### W2 — Grade-release fix + GD3 enforcement gaps (2026-08-06)

- `grade_release` removed from `Window.ts`'s enum and every consumer (15 files total — plan enumerated 4; the rest found via `grep -ri grade_release apps/`): `windowEnforcement.ts`, `windowHelpers.ts`, both wizard pages, `WindowForm.tsx`, `ManageWindowsPage.tsx`, `StudentDashboard.tsx`, `useTrackWindows.ts`, `types/track.ts`, `windowChecker.ts`, `useWindowStatus.ts`, ControlPanel `types/index.ts`. `grep -ri grade_release apps/ --include=*.ts --include=*.tsx` now returns only the migration script (which must reference the literal to find/delete stale docs) and one explanatory comment in `ControlPanelHome.tsx`.
- **Live-data finding (not in original plan text):** `ControlPanelHome.tsx` gated the entire `GradeReleaseSection` (the real, working release-final UI) behind `isGradeReleaseWindowActive(windows)`, checking for `windowType==='grade_release'`. Deleting the window type without fixing this gate would have made the release button permanently invisible — contradicting GD4's "real release mechanism stays exactly as-is." Fixed by removing the gate; `GradeReleaseSection` now always renders (it already self-manages via per-track `disabled` state and a "no finalized tracks" empty state).
- Migration script `apps/api/src/scripts/delete-grade-release-windows.ts` added (dry-run by default, `--yes` to execute), `pnpm --filter @srm-portal/api delete-grade-release-windows`. **Verified via read-only query against the live DB: 0 `grade_release` window documents exist anywhere (any term/track), so this migration is a no-op** — not yet run with `--yes` since there's nothing to delete.
- External-grade leak (GD5) fixed in `studentEvaluationService.getStudentOwnEvaluation` (external components/`totalExternal` now categorically excluded, not conditional on the visibility toggle; `total` redefined to mean internal-only) and `submissionService.ts` (`getSubmissionsForUser` + `getAllStudentSubmissions` — the latter not in the original plan text, found via code search: `GET /submissions/student/:studentId` is student-reachable with zero frontend callers, same leak class). `AssessmentPage.tsx`'s faculty-comments render is now gated on `released`.
  - **Follow-up fix required after the above:** `AssessmentPage.tsx` rendered `total` as `/100` — wrong once `total` means internal-only on tracks with a non-100 internal split (e.g. 50/50). Fixed to divide by the sum of internal components' `convertedWeight` instead of a hardcoded 100, with an "Internal Total" vs "Overall Result" heading depending on `gradingMode`.
- GD3 enforcement gaps: `requireProposalWindow` mounted on `POST /api/v1/projects`; `requireApplicationWindow` mounted on `POST /api/applications`; enrollment-ownership check added to the same route (`Enrollment.findOne({userId,trackId,status:'active'})` before `createApplications`). Submission/assessment window checks added **inside** `SubmissionService.createSubmission` / `StudentEvaluationService.updateComponentScore` (not as route middleware) — those routes only ever receive `groupId`/`studentId`, never a bare `trackId`, so a pre-route middleware would have had to duplicate the group/enrollment resolution the service already does correctly.
  - **Verified via live DB read (2026-08-06):** the one active-term track has 0 submissions and 0 evaluations recorded — nothing was mid-flight, so this enforcement doesn't freeze in-progress grading. The track's `proposal` and `application` windows have both already elapsed (application closed 2026-08-05); **no `submission`/`assessment` windows exist yet for any of its 4 DOM components** — the coordinator must create those next, before students/faculty can submit or be graded on this track. This was a deliberate, informed decision (confirmed with the user) given the track hasn't reached that phase yet, not an oversight.
- Both builds green. Full API test suite green except the same one pre-existing unrelated failure noted under W1.

**Addendum (2026-08-06, later same day, explicit user request):** removing the `grade_release`
window-type gate (bullet above) made `GradeReleaseSection` an always-visible, prominent card at the
top of Control Panel home with no eligibility check at all — the user flagged this as premature: a
coordinator could release grades the moment a track's DOM was finalized, regardless of whether any
assessment had actually happened yet. Fixed:

- **Moved off the home page into its own sub-page** — `GradeReleasePage.tsx`, routed at
  `control/grades` (6th card in `ControlPanelLanding.tsx`, alongside Manage Windows/Evaluation
  Panels/Size Extensions/Exports/Analytics). `ControlPanelHome.tsx` no longer imports
  `useGradeRelease`/`GradeReleaseSection` or owns any release-modal state; `GradeReleaseSection.tsx`
  deleted (logic absorbed into the new page with an eligibility-aware UI).
- **New eligibility gate, both client and server**: `apps/api/src/services/gradeReleaseEligibilityService.ts`'s
  `getTrackGradeReleaseEligibility(trackId)` — a track is release-eligible only once *every* DOM
  component's `submission` **and** `assessment` `Window` documents have closed (`classifyWindow`
  against `now`), internal and external components alike; a component with no window at all counts
  as not-eligible ("missing"), not skipped. New `GET /control/grades/eligibility?trackId=` surfaces
  this to the UI (per-component status badges: Closed/Open now/Not started/Not scheduled).
  `POST /control/grades/release-final` now calls the same function **before** mutating anything and
  returns `400 ASSESSMENT_CYCLE_NOT_COMPLETE` with the blocking components if not eligible — the
  disabled button is a UI convenience, not the enforcement boundary (verified live: a direct
  unauthenticated-bypass-style `curl POST` to the endpoint while the track's windows are unscheduled
  is correctly rejected server-side).
- **Also added `audit()` to `release-final`** (`entity: 'StudentEvaluation'`, action
  `student-evaluation.release-final`) — a pre-existing gap against the standing "audit every DB
  mutation" rule, fixed while already touching this handler.
- This intentionally **narrows** GD4's "release mechanism stays exactly as-is" for this one route —
  see GD4's entry in `GENERALIZATION_PLAN.md` for the reconciliation note. The deleted `grade_release`
  window *type* stays deleted; this is a new, independent gate built on the real `submission`/
  `assessment` windows that were never removed.
- Both builds green. Full API test suite green (181/182, same pre-existing unrelated failure).
  Live-verified against the real DB/deployment: the one real track (UROP, no submission/assessment
  windows scheduled yet) correctly shows "Cycle in progress" with every component "Not scheduled"
  and a disabled release button, both in the browser and via direct API call.

### G0 — Institute model + auth-path institute resolution (2026-08-06)

- New `Institute` model (`apps/api/src/models/Institute.ts`): tenant record with `status`, `emailDomains` (unique via partial index — `partialFilterExpression: {'emailDomains.0': {$exists:true}}`, not `sparse`, so G2's domain-less `pending` rows won't collide), `studentIdFormat`/`facultyIdFormat`, point-of-contact, `enrollmentToken`.
- `SystemConfig` de-singleton-ized: `key:'system'` unique field replaced with `instituteId` (unique per institute, ref `Institute`). `systemConfigService.ts` rewritten: cache keyed by instituteId (`Map`, was a single module-level variable); `getEffectiveSystemConfig(instituteId?)`/`isEmailAllowed(email, instituteId?)` fall back to the sole provisioned institute when no instituteId is given (preserves exact SRM-AP behavior while only one institute exists), then to a generic non-institution-specific fallback once ambiguous.
- New `instituteService.ts`: `resolveInstituteByEmail()` (domain match against `approved`/`active` institutes, 60s-TTL cached — mirrors `systemConfigService`'s own cache pattern), `getSoleInstitute()` (the single-institute bridge used everywhere a write path has no session/selection context yet), `invalidateInstituteCache()`.
- Auth path: `authService.checkUserAuthorization` resolves the institute by email domain before the User lookup (brand-new users) and backfills it from the existing doc otherwise; both Google OAuth routes (`/google`, `/callback` in `auth.ts`) persist `instituteId` onto new/updated User docs. `User.email`'s async validator converted from an arrow fn to a regular `function` so `this.instituteId` is readable; `roleService.getAuthContext` (the auth-context cache backing every authenticated request) now selects and returns `instituteId`, so `req.user.instituteId` is available everywhere with zero extra queries.
- `/public/institute-info` (used by in-app chrome — Sidebar, ProfilePage, EligibilityUpload, onboarding modal — not just logged-out legal pages) now runs behind `optionalAuth` and scopes to `req.user?.instituteId` when present, closing a cross-tenant branding leak that would otherwise have shipped the wrong institute's name/domains to a logged-in user once a second institute exists.
- Live-DB verification (2026-08-06, throwaway fixtures created and cleaned up): an existing SRM-AP user's email resolves to the correct migrated Institute via `resolveInstituteByEmail`, matching `User.instituteId`; a second institute with a different domain resolves independently with its own `SystemConfig` (`instituteName` correctly isolated, no branding bleed) — **after calling `invalidateInstituteCache()`**, since the 60s resolver cache stays warm across a same-process create+resolve otherwise (not a bug — same accepted staleness as `SystemConfig`'s cache, D24; see prerequisite note below).
- Advisor sign-off obtained before execution and before marking DONE (2026-08-06, two calls).

### G1 — Scoping infrastructure (denormalization + shared frontend context) (2026-08-06)

- `instituteId` added to `Term` (required — single admin-controlled creation path via `termPlanService.createTerm`, which self-resolves to the sole institute when not explicitly passed, same fallback as G4 will use), `User` (optional in-schema, enforced via pre-save check for every non-admin role — admin stays cross-institute per GD8), and denormalized (optional, indexed, **not** required — a missed future write path self-heals instead of hard-failing) on `Project`/`Application`/`Group`/`MeetingLog` via a new shared `denormalizeInstituteId()` schema plugin (`models/plugins/denormalizeInstituteId.ts`) that populates it from `termId` on save. `AuditLog.instituteId` is best-effort from `req.user?.instituteId` in `audit()` — no extra DB query, since that path must stay fire-and-forget.
- Compound-unique indexes: `Term{instituteId,academicYear,name}` (was global `{academicYear,name}`), `User{instituteId,studentId}`/`User{instituteId,facultyId}` as **partial** (not sparse) unique indexes — a compound sparse index only excludes docs missing *every* indexed field, which would still have collided two same-institute users that both lack a `studentId`.
- `Term` and `User` both gained self-healing `instituteId` resolution (pre-validate/pre-save hooks falling back to `getSoleInstitute()`) for any write path that creates them directly against the model rather than through the service functions that resolve it explicitly — this is what let ~14 existing test files keep working unmodified rather than needing per-file fixture edits, and is a real safety net in production too (not just a test convenience).
- `useInstituteScope()` frontend hook (`apps/web/src/hooks/useInstituteScope.ts`): non-admin roles read their own session `instituteId`; admin gets a `null` ("All")-defaulted, localStorage-persisted selection. Later phases (G4/G5/G8/G10) wire an actual picker UI into `setInstituteId`; this phase only owns the shared state so they don't each reinvent it.
- Migration `apps/api/src/scripts/migrate-institute-model.ts` (dry-run by default, `--yes` to execute, `pnpm --filter @srm-portal/api migrate-institute-model`): created the SRM-AP `Institute` row (domains seeded from the pre-existing `SystemConfig.allowedEmailDomains`), re-pointed the existing `SystemConfig` doc, backfilled `Term`/`User`(non-admin)/`Project`/`Application`/`Group`/`MeetingLog`, best-effort-backfilled `AuditLog` rows carrying a `termId` (41 of 456 — the rest are pre-G1 system actions with no `termId` to infer from, an accepted filter-UI gap not a correctness issue), dropped the four old single-tenant indexes, created the new compound ones explicitly (not relying solely on `autoIndex`).
- **Run against the live database (2026-08-06, user-approved)**: 1 Term, 8 non-admin Users, 12 Projects, 5 Applications, 1 Group, 2 MeetingLogs backfilled. Post-migration zero-remaining check confirmed via `countDocuments({instituteId:{$exists:false}})`: Term=0, non-admin User=0, Project=0, Application=0, Group=0.
- Live-DB verification: duplicate `(academicYear, name)` Term creation across two different institutes succeeds (created a throwaway Term with the SRM institute's exact existing `academicYear`/`name` under a second institute, then deleted it) — proves the compound index end-to-end, not just in schema code.
- Both builds green (`tsc` both apps, `vite build`). Full API test suite green (181/182) except the one pre-existing `p3/applicationPhase.test.ts` failure already on unmodified `main` (re-confirmed via `git stash` this session — same failure, same assertion, unrelated to this work).
- Advisor sign-off obtained before execution and before marking DONE (2026-08-06, two calls).

**⚠️ Prerequisite for G2 (and any phase that provisions a second institute) — do not skip:**
Everything above is correct *only while exactly one institute exists*. The moment a second institute is approved, three no-instituteId call sites that currently fall back to `getSoleInstitute()` start returning ambiguous/generic results instead of a real answer, unless G2 also fixes them:
1. `isEmailAllowed(email)`'s allowlist path (`systemConfigService.ts`) — an allowlisted non-institutional address (e.g. admin's personal Gmail) stops resolving anywhere and **login breaks**, including for `config.ADMIN_EMAIL` (domain restriction runs before the admin-email bypass in `checkUserAuthorization`).
2. `/public/institute-info` (`routes/public.ts`) — falls back to the generic non-institution-specific placeholder for any caller without a resolved `instituteId` (logged-out pages, or an authenticated user whose session predates institute resolution).
3. `notificationService.ts`/`retentionService.ts`'s channel-matrix and retention-window reads — deliberately left on the sole-institute fallback pending **G9**.
Also: `Institute` creation doesn't invalidate `instituteService`'s 60s resolver cache anywhere yet (mirrors the existing `invalidateSystemConfigCache()` pattern in `admin.ts`, but no `invalidateInstituteCache()` call exists on any real write path — only G2's future one will need it). And the deploy-order incident from this session (DB migrated before the matching API code was live, breaking `SystemConfig` lookups in the running old build for the whole gap window) is the concrete reason G2's own schema/migration work must ship API code and any DB migration in the same deploy window, never DB-first.
