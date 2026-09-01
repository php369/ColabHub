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
| G2 | Institute Enrolment admin flow | DONE | 2026-08-07 | 7f0d64e |
| G3 | Generalized user onboarding | DONE | 2026-08-07 | 7f0d64e |
| G4 | Term Plan institute picker | DONE | 2026-08-07 | b3e2705 |
| G5 | Eligibility Upload institute selector | DONE | 2026-08-07 | b3e2705 |
| G6 | Admin home: cross-institute fleet view | DONE | 2026-08-07 | b3e2705 |
| G7 | Feedback page institute filter | DONE | 2026-08-07 | b3e2705 |
| G8 | Control Panel institute scoping | DONE | 2026-08-08 | f8c616d |
| G9 | Notification Rules institute scoping | DONE | 2026-08-08 | 7422f1f |
| G10 | Master Control institute filter + Add User | DONE | 2026-08-08 | c7da50f |
| G11 | View-only dashboard redesign | DONE | 2026-08-08 | 7a5bda6 |
| G12 | Cloudflare Turnstile rollout confirmation | DONE | 2026-08-08 | (docs-only, no code change) |
| G13 | SMS OTP (MSG91) mandatory mobile verification — provider swapped 2026-08-09, see amendment | DONE (criterion #1 only — see note) | 2026-08-07 | fb87661 |
| G14 | DNS TXT domain-ownership verification (admin-toggled, per link) | DONE (criteria #1 and #3; #2 pending a live TXT record — see note) | 2026-08-08 | 0b26b9d |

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

### G2 — Institute Enrolment admin flow (2026-08-07)

- New `apps/api/src/routes/institutes.ts`: admin routes (`GET /admin`, `POST /admin/generate-link`, `POST /admin/:id/approve`, `POST /admin/:id/reject`, all `authenticate`+`authorize('admin')`) plus two unauthenticated public routes (`GET /onboarding/:token`, `POST /onboarding/:token/submit`) — the point-of-contact's one-shot form submission. No new schema: "received" state is derived (`status:'pending'` + `submittedAt` set), matching G0's `Institute` model design.
- **Never trusts a client-supplied ID-format regex**: `studentIdFormat.pattern`/`facultyIdFormat.pattern` are always derived server-side via `instituteService.buildIdFormatPattern(prefix, digitCount)` (anchored `^…$`, prefix regex-escaped) — the submit route is unauthenticated, so a client-supplied `pattern` string would be a ReDoS vector. Client only sends `prefix`/`digitCount`/`example`.
- **Approve provisions `SystemConfig` from the institute's own submitted values** (name/shortName/domains/timezone/logoUrl/POC email), never `BOOTSTRAP_DEFAULTS` (SRM-AP literals) — verified live (Check 2 below) that a throwaway institute's `SystemConfig.instituteName` is its own submitted name, explicitly asserted `!== 'SRM University-AP'`. `SystemConfig.create()` runs **before** the status flip to `active` (reordered after advisor review) so a create failure never leaves an active, login-capable tenant with no config silently falling back to SRM's branding.
- Cloudflare Turnstile: new `apps/api/src/services/turnstileService.ts` (mirrors `emailAdapter.ts`'s log-only-without-credentials pattern exactly — `LogOnlyTurnstileVerifier` vs `CloudflareTurnstileVerifier`, memoized `getTurnstileVerifier()`), `TURNSTILE_SECRET` added to `environment.ts` (optional). Frontend `TurnstileWidget.tsx` renders nothing and never calls `onVerify` when `VITE_TURNSTILE_SITE_KEY` is unset.
  - **Real widget wired in later the same session** via Cloudflare's official "Turnstile Spin" agent flow (the owner created the widget in the Cloudflare dashboard, which generated an agent prompt per [developers.cloudflare.com/turnstile/spin](https://developers.cloudflare.com/turnstile/spin/)). Real site key (`0x4AAAAAAEIhnMU9aN4TRK0O`, now in `apps/web/.env`'s `VITE_TURNSTILE_SITE_KEY`) and the exact secret env var name the owner will set on Render (`TURNSTILE_SECRET` — code renamed from an initial `TURNSTILE_SECRET_KEY` to match). Widget creation and any Cloudflare API/token steps were explicitly out of scope per the owner's instructions ("dashboard already handled those") and were not performed. `TurnstileWidget.tsx`'s `window.turnstile.render()` call now passes `action: 'turnstile-spin-v2'` (the imperative-API equivalent of Spin's `data-action` activation-telemetry marker). `apps/api/.env`'s `TURNSTILE_SECRET` stays unset locally by design (owner sets it on Render only) — verifier runs log-only locally, real verification once Render's env carries the value.
  - Render/Vercel env was not inspected this session — **G12 must still confirm production state** before relying on live enforcement; today's confirmed state is local-only (`.env` files). Full `siteverify` round-trip validation against the real secret (Spin's Step 10) could not run locally since the secret lives only on Render — do this once deployed.
- **Landmines from G0/G1's prerequisite note, fixed as part of this phase** (G2 is the phase that provisions institute #2, arming them):
  1. `systemConfigService.isEmailAllowed`: once ambiguous (`getSoleInstitute()` returns null with 2+ institutes), now scans every resolvable institute's `allowlistEmails` before failing, instead of rejecting outright. **Live-verified this was a real, not hypothetical, bug**: `config.ADMIN_EMAIL` (patelpoojan308@gmail.com) is on SRM-AP's live `allowlistEmails` today; a throwaway 2nd active institute was created, confirmed `isEmailAllowed(ADMIN_EMAIL)` still returns `true` (was `false` before this fix), a non-allowlisted random email correctly still returns `false`, then the throwaway institute was deleted and caches invalidated.
     - **Follow-up (2026-08-27) — the allowlist dependency is now gone entirely.** The global admin (`config.ADMIN_EMAIL`) is cross-institute (GD8) and must sign in against *any* DB state — no matching institute, no `SystemConfig`, empty database. A new `utils/globalAdmin.ts#isGlobalAdminEmail` (trimmed, case-insensitive; `false` when `ADMIN_EMAIL` unset) short-circuits the two **login** gates: `verifyDomainRestriction` (googleAuth.ts, the 403 gate on both OAuth routes) and the `User.email` allowlist validator (models/User.ts, the first-login save). `checkUserAuthorization` uses the same helper. `isEmailAllowed` itself is **left untouched** — it's a roster-membership predicate (eligibility upload, admin add-user), and the owner address must not silently become an addable tenant member; the p0 `foundation.test.ts` allowlist assertions are unchanged. SRM-AP's live `allowlistEmails` entry for patelpoojan308@gmail.com is now redundant but harmless — **not removed** (removing it is a live-DB write whose only effect is to delete the fallback before this code deploys). Tests: `apps/api/src/__tests__/g2g3/globalAdminLogin.test.ts`.
  2. `instituteService.getInstituteByIdCached()` added (serves from the existing 60s `getResolvableInstitutes()` cache) and wired into `/public/institute-info` — that endpoint is hit on every page load via the Sidebar, so the previous uncached `getInstituteById` per-request was needless load on a hot path.
  3. `POST /institutes/admin/approve` and `/reject` call `invalidateInstituteCache()`; approve also calls `invalidateSystemConfigCache(instituteId)` — no prior write path called either.
- `Institute.emailDomains`' partial-unique index collision (a submission claiming a domain another institute already holds) returns `409 DOMAIN_ALREADY_CLAIMED`, not a raw 500 (caught `error.code === 11000` around `institute.save()`).
- Frontend: `InstituteEnrolmentsPage.tsx` (admin, routed `dashboard/admin/institutes`, added to the admin sidebar nav) — list with status badges, generate-link modal (copy-to-clipboard), approve (`ConfirmDialog`) / reject (reason required) actions, and a **"Details" modal showing every field the plan requires be reviewable** (name, short name, website, domains, timezone, expected counts, full POC, both ID formats with prefix/digitCount/example) — added after advisor review flagged the initial card view as showing only a subset. `InstituteOnboardingPage.tsx` (public, top-level route `/institute-onboarding/:token`, outside `/dashboard` and `AuthGuard`) renders the blank form / "already submitted" / "rejected" / "already active" states from the token's resolved status.
- Route-level test `apps/api/src/__tests__/g2g3/instituteEnrolment.test.ts`: `POST /institutes/admin/:id/approve` against a real submitted institute asserts `status → active` and a `SystemConfig` doc exists with the institute's own name (not SRM's), and that an unsubmitted institute is refused (`400 NOT_YET_SUBMITTED`). `viewOnlyGuard.test.ts` updated (new router mounted, one route allowlisted with a documented reason: the public submit route is unauthenticated by design, same category as the auth routes).
- Both builds green (`tsc` both apps, `vite build:check`). Full API suite green (185/186 — the one pre-existing `p3/applicationPhase.test.ts` failure, confirmed unrelated per W1/W2/G0/G1's own notes; a `p6/externalEvaluation.test.ts` failure seen on one full-suite run did not reproduce in isolation or on a second full run — pre-existing flake, not caused by this work).
- **No browser verification**: `apps/web/.env`'s `VITE_API_BASE_URL` targets the deployed Render API, so a local `localhost:5173` session would exercise the *old* deployed API, not this session's changes — neither `InstituteEnrolmentsPage.tsx` nor `InstituteOnboardingPage.tsx` has been rendered. Deferred until the API is deployed (per `CLAUDE.md`'s standing rule: API changes must be committed/deployed before visual verification on 5173).

### G3 — Generalized user onboarding (2026-08-07)

- `apps/api/src/models/User.ts`: `studentId`/`facultyId` gained async validators mirroring the existing `email` validator's pattern exactly (regular `function`, not arrow, so `this.instituteId` is readable) — resolve the owning `Institute`, test the value against `studentIdFormat`/`facultyIdFormat` via new `instituteService.testIdFormat()`. No format configured on the institute = no constraint (never a hardcoded fallback).
- **`routes/users.ts` PATCH `/me` additionally validates explicitly** (not just relying on the model validator) because Mongoose's `findByIdAndUpdate` update-validators don't reliably see sibling fields like `instituteId` that aren't part of the update payload — confirmed this is the right split by testing both layers separately. The explicit check only runs when `studentId`/`facultyId` is present in the request body, which — verified by grepping every `userService.updateProfile(...)` call site (`UserOnboardingModal.tsx`, `ProfilePage.tsx`, `MeetingsPage.tsx`) — is **only** the onboarding modal; Profile/Settings/CGPA/cabin-location updates never touch these fields, so this gate cannot regress them.
- **Turnstile gates the same condition** (`studentId`/`facultyId` present): `getTurnstileVerifier().verify(turnstileToken, req.ip)` runs before the format check. In today's log-only mode this is inert (always passes); once real Cloudflare keys land it enforces without any further code change, matching GD11/GD2's established pattern.
- **G3's own "SRM-AP still enforces AP+11-digits" criterion required a fix G0/G1 didn't do**: the SRM-AP `Institute` row (created by G1's migration from `SystemConfig.allowedEmailDomains` only) had no `studentIdFormat` set — a fresh `new RegExp(undefined)` fallback would have silently dropped the only validation that existed pre-generalization. New migration `apps/api/src/scripts/backfill-srm-id-formats.ts` (dry-run default, `--yes` to execute, `pnpm --filter @srm-portal/api backfill-srm-id-formats`) sets `{prefix:'AP', digitCount:11, pattern:'^AP\\d{11}$', example:'AP12345678901'}` on it. **Run against the live DB (2026-08-07)**: dry-run confirmed the gap (`studentIdFormat: undefined`), then executed — SRM-AP's `Institute` row now carries the format. `facultyIdFormat` deliberately left unset (there was never a validated faculty format to preserve; "unset" continues to mean today's non-empty-only check).
  - **This ran DB-first, ahead of the matching API code being deployed** — inverting G1's stated "never DB-first" rule on its face. Judged safe *specifically* because no currently-deployed code reads `Institute.studentIdFormat` at all (the field is new to this session); writing it is purely additive and inert until the new validators ship, unlike G1's incident where the DB write broke a `SystemConfig` lookup an already-running old build depended on. Once the API *does* deploy: `PATCH /users/me` starts enforcing `^AP\d{11}$` on any in-flight onboarding, while the old (not-yet-redeployed) frontend bundle already only ever sends `"AP" + 11 digits` — the two are compatible, so this doesn't strand an in-progress signup, but this was reasoned through, not assumed.
- `UserOnboardingModal.tsx`: the literal string `"AP"` no longer appears — `FloatingInput`'s `prefix`, the submit payload's `studentId`, and the review card all read `studentIdFormat?.prefix`/`digitCount` from `useInstituteInfo()` (extended to return `studentIdFormat`/`facultyIdFormat`, sourced from `/public/institute-info`, only populated for an authenticated caller). Faculty ID gained real format validation (previously non-empty-only). Continue is disabled on the 'details' step for students while `instituteLoading` — `useInstituteInfo` swallows fetch errors, so this prevents a student from reaching a still-loading/never-resolved format and submitting against the generic 11-digit fallback.
- Server-side rejection of a malformed ID is real, not just client-side: route test `POST /users/me` with a `studentId` not matching a throwaway institute's configured format → `400 INVALID_STUDENT_ID_FORMAT`; a matching one → `200`. This is G3's third verification criterion, proven over real HTTP through the actual route (not `.validate()` on a bare model instance, which doesn't exercise `routes/users.ts`'s own explicit check).
- **Verified eligibility upload cannot be broken by the new validator** (a risk flagged in review): `eligibilityUploadService.upsertUser()` only ever writes `email`/`role`/`instituteId` — `studentId` is never set by that path, so the new format validator never fires against roster-import data; it only ever sees values coming from the onboarding modal's own PATCH, which client-validates against the same format first.
- Both builds green. Full API suite green (same 185/186 state as G2 — same pre-existing `p3` failure, `p6` flake did not reproduce).

### G4 — Term Plan institute picker (2026-08-07)

- New shared `apps/web/src/hooks/useActiveInstitutes.ts` (filters `GET /institutes/admin` to `instituteService.RESOLVABLE_STATUSES` — `approved`/`active`, matching the resolver's own definition rather than a narrower one) and `apps/web/src/components/admin/InstitutePickerGrid.tsx` — built shared up front since G8/G10 are stated in the plan to reuse "the same UX pattern as G4."
- `AdminTermPlan` (`TermPlan/index.tsx`) gates its entire route switch behind `useInstituteScope()`: no `instituteId` selected → renders `InstitutePickerGrid` instead of any term/track view. `TermListPage`/`ArchiveBrowserPage` read the scope and pass `instituteId` into `useTerms(instituteId)`; a "Switch institute" button clears the selection back to the picker.
- Backend: `termPlanService.listTerms(status?, instituteId?)` filters by `instituteId`; `POST /terms`'s `createTermSchema` gained an optional `instituteId` (already accepted by the service, per G1); `GET /terms` derives `instituteId` from the query param for admin or `req.user.instituteId` for every other role.
- **Leak found and fixed beyond the task list**: `GET /terms/:id` had no ownership check at all — any authenticated non-admin could fetch any term's full DOM/track config by ID, cross-institute. Now 404s (not 403, to avoid confirming existence) when a non-admin's `instituteId` doesn't match the term's.
- Route test `g4g5g6g7/termPlanInstituteScoping.test.ts`: two institutes share an identical term name without collision (proves G1's compound index through the real route); `GET /terms?instituteId=` never returns the other institute's terms; the new `GET /terms/:id` 404 gate.
- **Known gap, not fixed this phase (documented below as a named prerequisite)**: `termPlanService.getActiveTerm()` (`Term.findOne({status:'active'})`, no institute filter) is unscoped. With exactly one active institute today this is inert; see the prerequisite block at the end of this entry group.
- Both builds green. Full API suite green (195/196 — same pre-existing `p3/applicationPhase.test.ts` failure prior phases confirmed via `git stash` against unmodified `main`; not re-verified via stash this session, only re-observed as the sole failure).
- **No browser verification**: same constraint G2 recorded — `apps/web/.env`'s `VITE_API_BASE_URL` targets the deployed Render API, so a local session exercises the old deployed API, not this session's backend changes. Deferred until the API is deployed.

### G5 — Eligibility Upload institute selector (2026-08-07)

- `EligibilityUpload.tsx` gated the same way as G4 (`InstitutePickerGrid` behind `useInstituteScope()`); `useTerms(instituteId)` replaces the previous unscoped call, so the "active term" the wizard offers is now the selected institute's, not an arbitrary active term across all institutes. Domain validation and the CSV template now read the *selected* institute's `emailDomains` (via the new `useActiveInstitutes()`), not the caller's own (generic/empty for admin) `useInstituteInfo()`.
- Backend: `uploadFacultyEmails`/`uploadViewOnlyEmails` (`eligibilityUploadService.ts`) now take an explicit `instituteId` instead of resolving one per-row from the email's own domain via `resolveInstituteByEmail` — the old behavior meant a mistyped-domain row could silently land under *whichever* institute happened to own that domain instead of failing against the one the admin picked. `uploadStudentEligibility` cross-checks a passed `instituteId` against the term's own `instituteId`, rejecting a crafted mismatch (`Term does not belong to the selected institute`, mapped to 400).
- **`instituteId` is optional on both roster upload routes**, falling back to `getSoleInstitute()` (same idiom as `termPlanService.createTerm`) — a not-yet-redeployed frontend bundle posting `{csvData}` alone keeps working unchanged while exactly one institute is provisioned, instead of a hard 400 in the deploy gap. This is a deploy-window bridge, not a permanent behavior: **once a second institute is approved, `getSoleInstitute()` returns null and every un-scoped roster upload fails per-row** — the web bundle carrying the institute-selector must be live before that happens.
- Route test `g4g5g6g7/eligibilityInstituteScoping.test.ts`: a faculty roster is provisioned under the explicitly selected institute; the same domain uploaded under a *different* institute's `instituteId` is rejected, not silently created under the domain-owning institute; a student upload with a `termId`/`instituteId` mismatch is rejected.
- **Deviation from the plan's written verification criterion, recorded explicitly (not silently dropped)**: the plan states this phase should validate uploads "against the selected institute's `studentIdFormat`/`facultyIdFormat` (G3) in addition to the existing domain check," with the criterion phrased as an ID-*format* mismatch being rejected. The eligibility CSV (all three categories) has only ever carried an `email` column — `studentId`/`facultyId` are set later, client- and server-validated against the institute's format, during the onboarding modal's own `PATCH /users/me` (G3), not during this upload. There is no ID value present at upload time to validate against a format. What this phase actually built and tested is domain-mismatch rejection scoped to the *selected* institute specifically (see previous bullet) — a real, meaningful tightening, but not the literal ID-format check the plan text describes. **Whether the roster CSV should gain an ID column pre-provisioning is a product decision for the user, not one made here.**
- Both builds green. Full API suite green (195/196, same pre-existing `p3` failure).
- No browser verification — same reason as G4.

### G6 — Admin home: cross-institute fleet view (2026-08-07)

- New `instituteService.getInstituteFleetStats()`: for every institute regardless of status, `{ userCount, activeTermCount, recentSignups (7d) }` via `User`/`Term` count queries — deliberately every status (not just active/approved) so a `pending` request with zero users still shows as 0/0/0, distinguishable from an empty active institute. New admin-only route `GET /institutes/admin/fleet-stats`.
- This is additive, not a change to the existing `/control/stats` endpoint — that stays a single cross-institute total (unchanged), which the plan's own research premise noted was the real gap (no per-institute breakdown existed, not that the shared component was SRM-hardcoded).
- Frontend: `InstituteFleetSection.tsx` renders below the existing `<StatsCards>` on `AdminDashboard.tsx` — one card per institute (name, status badge, user count, active-term count, 7-day signups), "Manage institutes" link to the G2 enrolment page.
- Route test `g4g5g6g7/instituteFleetStats.test.ts`: two institutes with different user/term counts return distinguishable figures in the same response, not a merged total.
- Both builds green. Full API suite green (195/196, same pre-existing `p3` failure).
- No browser verification — same reason as G4.

### G7 — Feedback page institute filter (2026-08-07)

- `Feedback` model gained an optional `instituteId` (denormalized from the submitter's `User.instituteId` at creation time, `POST /feedback`), indexed.
- **Leak found and fixed beyond the task list**: `GET /feedback` ran `Feedback.find()` completely unscoped for *any* role that passed the `admin`/`coordinator` gate — a coordinator (tied to exactly one institute, GD8) could see every institute's feedback submissions. Now non-admin callers are hard-scoped to `{ instituteId: user.instituteId }` server-side, not just offered a filter; admin stays unscoped (sees everything) and filters client-side.
- Frontend: `FeedbackPage.tsx` gained an "Institute" filter following the exact existing Type/Status/Version/Sort pattern (inline `<Select>` at `xl:`+, `MobileFilterSheet` category below that breakpoint) — **admin-only** (`isAdminScope`), since a coordinator's list is already server-scoped to one institute and a client filter over it would be a no-op. `filterInstitute` is deliberately local `useState` like the other three filters, **not** the shared `useInstituteScope()` selection — a future session should not "unify" these; they serve different purposes (this is a client-side display filter over an already-fetched list, not a tenant-scoping gate).
- `useActiveInstitutes()` extended with an `enabled` parameter (default `true`) — `GET /institutes/admin` is admin-only, and `FeedbackPage` is reachable by coordinators (`admin`+`coordinator` route), so the hook is called with `enabled: isAdminScope` there to avoid firing a wasted 403 on every coordinator page load. G4/G5/G6's call sites are all admin-only routes and pass no argument (default `true`).
- New migration `apps/api/src/scripts/backfill-feedback-institute.ts` (dry-run default, `--yes` to execute) — every Feedback document that predates this phase has no `instituteId`, and the new coordinator auto-scope means a coordinator would otherwise see zero pre-existing feedback post-deploy. **Verified live-DB (2026-08-07): 0 Feedback documents exist in production today**, so this migration is currently a no-op — same situation as W2's grade-release migration. **Must be re-run (dry-run, then `--yes` if non-zero) once the API is live on Render**, since any feedback submitted between this session and deploy will land without `instituteId` and be invisible to its institute's coordinator until backfilled.
- Route test `g4g5g6g7/feedbackInstituteScoping.test.ts`: new feedback is stamped with the submitter's institute; a coordinator never sees another institute's feedback; admin sees both.
- Both builds green. Full API suite green (195/196, same pre-existing `p3` failure — cited on the strength of prior phases' `git stash` confirmation against unmodified `main`; not independently re-verified via stash this session).
- No browser verification — same reason as G4.

**⚠️ Prerequisite for G8+ (and for approving the currently-`pending` VIT-AP institute) — do not skip:**
Everything above is correct *only while exactly one institute (SRM-AP) is `active`* (verified live 2026-08-07; VIT-AP sits `pending`). Approving a second institute arms three things this batch of phases did not fully close:
1. **`termPlanService.getActiveTerm()` is unscoped** (`Term.findOne({status:'active'})`, no `instituteId`) — every non-admin caller that resolves "the active term" through it (`useActiveTracks.ts:49`, `AssessmentPage.tsx:320`, coordinator `useTermTracks.ts:39`) then fetches by ID. G4's new `GET /terms/:id` ownership check means this silent cross-institute leak becomes a **visible 404** once a second institute has its own active term and a faculty/coordinator at institute A is ever handed institute B's term ID via this path — an improvement over the pre-G4 silent leak, but the underlying unscoped lookup itself is not fixed. Needs its own fix (likely `getActiveTerm(instituteId)`) before/alongside whichever G8+ phase next touches this path.
2. **G5's roster-upload `getSoleInstitute()` fallback stops working** the moment a second institute is approved (returns `null`) — the web bundle carrying G5's institute-selector must already be deployed by then, or faculty/view-only uploads start failing per-row with no explicit instituteId.
3. **The G4/G5 institute pickers go from a one-click formality to load-bearing tenant isolation** — worth a quick manual smoke test with both institutes once VIT-AP is live, not just trusting the single-institute-era test suite.

### G8 — Control Panel institute scoping (2026-08-08)

Advisor-validated approach up front: rather than adding `instituteId` to `Window`/`Panel`/
`StudentEvaluation` (none of which carry it, unlike G1's denormalized `Project`/`Group`/
`Application`/`MeetingLog`), scoping goes through their existing `termId` (all three have it,
`required: true`) against `Term.instituteId` — zero schema change, zero migration, avoids G1's own
documented DB-migrated-before-API-deployed incident class entirely.

- New `instituteService.getTermIdsForInstitute(instituteId)` (uncached — deliberately, per G1's
  cache-staleness incident; one indexed `Term.find({instituteId}).distinct('_id')` per request is
  cheap) and `getInstituteIdForTrack(trackId)` (resolves `TermTrack.termId → Term.instituteId`).
- New middleware `middleware/instituteScopeGuard.ts`'s `requireTrackInInstitute(getTrackId)` —
  same factory-function shape as the existing `windowEnforcement.ts` precedent. Admin bypasses
  (GD8); every other role 404s (not 403, matching G4's `GET /terms/:id`) on a `:trackId` it doesn't
  own. Mounted on all 6 trackId-param routes in `panels.ts` (form/assign/GET/conflicts/publish/
  export), all 3 in `analytics.ts` (faculty-performance/student-performance/mark-distribution — also
  reachable by `view-only`, so this doubles as prep for G11), and all 4 in `exports.ts` (roster+marks
  × csv+xlsx). **`/project-types/:projectTypeId/term-comparison` left unscoped** — `ProjectType`
  carries no `instituteId` and isn't termId-keyed; a named gap, not an oversight.
- `panels.ts`'s two mutation routes that key off `panelId`/`assignmentId` instead of `:trackId`
  (`PATCH /:panelId/members` swap, `PATCH /assignments/:assignmentId` move) can't use the route
  middleware — `ActorContext` gained `instituteId`, and `panelService.swapPanelist`/`moveAssignment`
  now resolve the panel's own `trackId` and reject (`PANEL_NOT_FOUND`, same as a real 404) a
  non-admin caller whose institute doesn't own it.
- `control.ts`: `GET /windows` (no trackId = every window platform-wide before this) now scopes to
  `termId: {$in: termIds}` for a resolved institute (coordinator always; admin only with an explicit
  `?instituteId=`), or verifies trackId ownership when one is passed. `POST /windows` and
  `PUT /windows/:id` gained the same ownership check. `GET /stats`: **`Project`/`Group`/
  `Application`/`MeetingLog` scoped via their real `instituteId` field; `Window`/`StudentEvaluation`/
  `Submission` via `termId` `$in`** — deliberately stays cross-institute for admin-with-no-selection
  (G6's precedent: the AdminDashboard home's stat cards are meant to be a system-wide total) but is
  now **hard-pinned for coordinator/view-only regardless of query params** — that's the actual leak
  this phase fixes (a coordinator's own dashboard was silently showing every institute's counts).
  `windows.ts`'s `POST /`, `PUT /:id`, `DELETE /:id`, `DELETE /bulk` (the routes `useWindowManagement`
  actually calls for edit/delete) gained the same ownership check.
- **`GET /users` — real, pre-existing bug found and fixed, not just institute-scoped**: the
  admin-or-full-list gate checked `userRole === 'coordinator'`, but `coordinator` has never been a
  real `role` value (roles are `student`/`faculty`/`admin`/`view-only`; coordinator is `isCoordinator`
  on a faculty user) — every coordinator silently fell into the "own record only" branch. This broke
  PanelsPage's faculty-swap candidate pool for every coordinator, pre-dating this phase entirely.
  Fixed to check `req.user!.isCoordinator`, and scoped: coordinator gets their own institute's users,
  admin gets `?instituteId=` (optional) or everyone.
- `GET /application-phase/extension-requests` (previously returned every institute's requests to any
  coordinator/admin) now scopes via the same `termId`-`$in` pattern; `POST …/approve|reject` verify
  the target request's `termId` falls within the decider's institute before allowing the decision
  (admin bypasses, GD8).
- Frontend: `ControlPanel/index.tsx` gated the same way `AdminTermPlan` gates Term Plan —
  `InstituteScopeProvider` + `InstitutePickerGrid` when `!instituteId` — except this is the **first**
  surface where that gate's non-admin branch is load-bearing (TermPlan/EligibilityUpload are
  admin-only routes; a coordinator hits this ControlPanel gate directly). Verified end-to-end before
  relying on it: `User.instituteId` is in the web `User` type, populated by `serializeUserFields` on
  every login/OAuth-callback/`GET /auth/me` response, so `useInstituteScope()`'s non-admin branch
  (`user?.instituteId`) is never empty for a real session. `useActiveInstitutes(isAdminScope)` passes
  `enabled` so the admin-only `GET /institutes/admin` never fires for a coordinator (same guard G7's
  FeedbackPage uses) — without it every coordinator would 403 on page load.
  `ControlPanelHome.tsx` gained a "Switch institute" button (admin-only, mirrors `TermListPage`'s) —
  G8's second verification criterion ("admin can switch between institutes") needs a real affordance,
  not just "navigate away and back to unmount the provider."
- 7 `useTermTracks()` call sites (Analytics/GradeRelease/Exports/ManageWindows/IndividualWindowWizard/
  SemesterPlanWizard/Panels pages) and 2 `useWindowManagement()` sites (ControlPanelHome,
  ManageWindowsPage) now thread `useInstituteScope().instituteId` through; `queryKeys.ts`'s
  `terms.activeTracks`, `windows.control`, `control.facultyPool`, `extensions.list` all gained an
  `instituteId` key segment so an admin institute switch doesn't serve stale cached data from a
  previously-picked institute.
- **`getActiveTerm()` (`termPlanService.ts`) confirmed dead code, not a gap**: G7's prerequisite note
  flagged it as unscoped and "needs its own fix… before/alongside G8+." Grepped zero callers anywhere
  in `apps/api/src`; every frontend path that note listed goes through `GET /terms?status=active`,
  which G4 already institute-scopes server-side. Not carried forward — a future session shouldn't
  re-chase it.
- New `__tests__/g8/controlPanelInstituteScoping.test.ts` (4 tests, two real institutes): `GET /users`
  coordinator-vs-admin scope; `GET /control/windows` cross-institute isolation with zero filters;
  `GET /panels/tracks/:trackId` 404s a real track from the wrong institute (the "even via direct API
  manipulation" criterion); `GET /application-phase/extension-requests` isolation.
  `p6/externalEvaluation.test.ts`'s `coordinatorCtx()` gained `instituteId` (the new swap/move
  service-layer gate needs it — the fixture's track self-heals to the suite's single seeded test
  institute already, per `globalSetup.ts`).
- Both builds green. Full API suite green (230/231 — same pre-existing `p3/applicationPhase.test.ts`
  failure every prior phase has recorded, confirmed unrelated).
- Advisor sign-off obtained before execution and before marking DONE (2026-08-08, two calls).
- **No browser verification** — same `VITE_API_BASE_URL`-targets-deployed-Render reason G2/G4–G7 all
  recorded; a local session exercises the old deployed API, not this session's backend changes.

### G9 — Notification Rules institute scoping (2026-08-08)

**`resolveAdminInstituteId` (admin.ts) already existed** (built during G0's `SystemConfig`
de-singleton-ization) and both `GET`/`PUT /admin/notification-channels` already honored an explicit
`?instituteId=` query param, falling back to `getSoleInstitute()`. So G9's actual backend work was
the **service-layer reads** G0's own prerequisite note (item 3) named as deferred debt — not the
admin routes themselves, which needed no route-logic changes.

- `notifications/notificationService.ts`'s `resolveChannels`/`getEmailMode` now take an
  `instituteId`, resolved per-send via a new `resolveRecipientInstituteId(userId, email)`: looks up
  the recipient `User.instituteId` when a `userId` is given; falls back to G0's
  `resolveInstituteByEmail(email)` (domain match) for an email-only send with no `User` doc yet.
  **Grepped every production `sendNotification({` call site (excluding tests)** — all ~30 pass
  `userId`, none is email-only today, so the email-fallback path is closing a real gap for a future
  call site, not fixing a live leak. Wrapped in try/catch (returns `undefined` on any failure,
  including a malformed `userId`) to preserve the function's own documented "never throws" contract,
  since this await sits outside `sendNotification`'s existing per-channel try/catch blocks.
- `notifications/retentionService.ts`'s `purgeExpiredNotifications()` rewritten to loop every
  resolvable institute, apply *that* institute's own `notificationRetention` window to only its own
  users' notifications (`Notification` carries no `instituteId` — resolved via `User.instituteId`
  instead of denormalizing a new field onto a high-volume collection for a background sweep). A
  fallback sweep at the end handles notifications with no `userId` or a `userId` outside every
  resolvable institute (suspended-institute/deleted-user rows), using the generic no-instituteId
  config. **Deliberately uses `userId: {$nin: everyResolvedUserId}`** for that fallback (not the
  cheaper `{userId: {$exists: false}}`) so those orphaned rows still get purged rather than
  accumulating forever — a recorded tradeoff (correctness over query cost), revisit only if the
  scoped-user-id list grows into the tens of thousands.
- Frontend: `NotificationChannelsPage.tsx` gated the same way `ControlPanel`/`AdminTermPlan` are —
  `InstituteScopeProvider` + `InstitutePickerGrid` when unset, "Switch institute" button once picked.
  This route is admin-only (`/admin/notification-channels`, `requiredRole="admin"` in `App.tsx`), so
  `useActiveInstitutes()` needed no `enabled` guard (unlike G8's ControlPanel, which is
  admin+coordinator shared). The PUT mutation had to move `instituteId` into the URL query string,
  not the request body — `PUT /admin/notification-channels`'s Zod schema is `.strict()` on
  `{channels}` alone; a body-embedded `instituteId` would have 400'd.
- **`GET /admin/email-volume` deliberately left unscoped** — it counts against the platform's single
  shared Resend account/quota (an operational resource), not per-institute business data; scoping it
  would misrepresent what the number means (Resend doesn't bill per-institute).
- New `__tests__/g9/notificationInstituteScoping.test.ts` (3 tests, two real institutes): two
  institutes set different channel matrices for the same template key without collision (the plan's
  literal verification criterion) through the real admin routes; `sendNotification()` resolves each
  recipient's own institute's matrix, not whichever is sole/first; `purgeExpiredNotifications()`
  applies each institute's own retention window to only its own users (backdating via
  `Notification.collection.updateOne` — the raw driver, bypassing Mongoose's timestamps plugin, same
  workaround `p8/notificationOps.test.ts` already established for the same reason).
- Both builds green. Full API suite green (234/234 in the touched files; 233/234 overall — same
  pre-existing `p3/applicationPhase.test.ts` failure every prior phase has recorded).
- Advisor sign-off obtained before execution and before marking DONE (2026-08-08, two calls).
- **No browser verification** — same `VITE_API_BASE_URL`-targets-deployed-Render reason as G8/G2/
  G4–G7.

**Update — 2026-08-08, frontend-only, no backend/schema change:** G4/G5/G8/G9's shared landing
pattern — bare `InstitutePickerGrid` page, no content until an explicit click — replaced across all
four gated surfaces (Term Plan, Eligibility Upload, Control Panel, Notification Rules) with the page
content rendering immediately, pre-scoped to the first institute (`useDefaultInstituteSelection`, new
export in `useInstituteScope.tsx`), and a header-slot `<Select>` (new `InstituteSelect` component,
`InstitutePickerGrid` deleted — zero remaining callers) for switching afterward — same idea as G10's
Master Control filter, minus the "All institutes" option, since these four surfaces always need
exactly one institute selected. `useInstituteScope`'s page-scoped-not-persisted property is
unchanged: leaving one of these routes and returning still re-defaults rather than reusing a prior
selection, it just no longer requires a click to get there. Switching institute now also resets each
page's in-progress local state (`EligibilityUpload`'s wizard step/CSV, `NotificationChannelsPage`'s
unsaved `dirty` edits) so a switch can't leave stale form state pointed at the old institute; `GET
/institutes/admin`'s admin-only-fetch guards (`enabled: isAdminScope` on Control Panel) are preserved.
Advisor-reviewed before implementation. Both builds green (`build:check` — no backend touched, no API
suite re-run needed).

### G10 — Master Control institute filter + Add User (2026-08-08)

**Global search removed, not just descoped** — per the plan's explicit instruction, Master Control's
`⌘K`-style global search overlay (`globalSearch`/`mobileSearchOpen`/`isSearching`/`searchResults`
state and the whole search-results JSX block) was deleted outright from `MasterControlPage.tsx` and
replaced with a plain institute-filter `<Select>` in the page header. Each of the 6 modules keeps its
own local search+filter UX unchanged; only the removed `searchQuery` prop (now `instituteId`) and the
`searchQuery || localSearch` OR-fallback pattern (now just `localSearch`) changed. Grepped for
`metaKey`/`key === 'k'`/leftover keydown handlers post-removal — none found; the hotkey was already
gone before this phase, not left dangling by it.

- `viewOnlyOverviewService.getViewOnlyOverview(instituteId?)` rewritten to scope `User`/`Project`/
  `Group` directly by `instituteId` and `Window`/`StudentEvaluation` via `getTermIdsForInstitute`'s
  `termId $in` join (same G8 pattern, since neither carries `instituteId` itself). This was pulled
  forward into G10 because Master Control's Groups tab and G11's dashboard both depend on it — **G11
  now only needs the page-split UI work**, not this scoping fix; that materially shrinks G11 relative
  to how the plan originally scoped it.
- `routes/viewOnly.ts` `GET /overview` resolves `instituteId` per role: admin gets the explicit query
  param (or cross-institute when unset), `view-only` is hard-pinned server-side to its own session
  institute regardless of any query param (unchanged guarantee, still covered by
  `viewOnlyGuard.test.ts`'s write-blocking allowlist).
- `routes/groups.ts` `GET /` gained `requireTrackInInstitute` (G8's middleware) keyed off the
  `trackId` query param; `routes/projects.ts` `GET /` and `services/applicationService.ts`
  `getAllApplications()` gained an optional `instituteId` filter; `services/meetingService.ts`
  `listMeetingsForAdmin(instituteId?)`; `services/auditService.ts` `AuditLogFilters.instituteId`
  excludes un-backfilled legacy rows when set (deliberate — only ~41/456 pre-G1 `AuditLog` rows have
  `instituteId`, per G1's own migration note; filtering to one institute must not guess the other
  ~90%'s owner).
- **`POST /admin/users/add` rewritten wholesale** (GD9), not extended: the pre-G10 version was never
  wired to any frontend (grepped zero callers) and could only provision within a domain an institute
  already claimed. New shape: `{instituteId, role, isCoordinator, trackId, emails[1-5]}` — one
  institute/role/track per batch, per GD9's explicit "not per-row overrides." Validates the track
  belongs to the selected institute, loops per email through `isEmailAllowed`/upsert/`ensureEnrollment`
  /audit, returns per-email results. **This is a capability removal, not just a reshape**: the old
  schema allowed `role: 'admin'`; the new one is `['student','faculty','view-only']` only — a brand
  new admin can no longer be created via this route, only promoted from an existing user via the
  pre-existing `PATCH /admin/users/:userId/role`.
- **Post-advisor-review fix**: the route validated the selected institute exists but not its
  `status`, so a still-`pending` institute (which has no `SystemConfig` yet — G2 creates it at approve
  time) could be selected and silently no-op the domain check the caller thinks it's enforcing.
  Exported `RESOLVABLE_STATUSES` (`['approved','active']`) from `instituteService.ts` — the same
  definition `useActiveInstitutes()` and the login-time resolver already use — and gated the route on
  it.
- **Post-advisor-review fix (blocking)**: the plan's own verification criterion — *"`All` shows the
  unfiltered union"* — didn't hold for the Groups tab. `GroupsModule` derives its track list from
  `/view-only/overview`, and that endpoint picks **one** arbitrary institute's active term when
  `instituteId` is unset; "All institutes" would have silently shown one institute's groups mislabeled
  as everyone's. No cheap union exists (would require the overview to return every institute's active
  term), so Groups is now the one tab where "All" isn't meaningful: it requires an institute to be
  explicitly selected (`enabled: !!instituteId` on the query, empty state "Select an institute" when
  unset). Every other tab (Users/Projects/Applications/Meetings/Audit) does show the real unfiltered
  union on "All", since each is scoped by a direct field or filter rather than a single-pick lookup.
- **Post-advisor-review fix**: `ProjectRegistryModule`'s `/projects` → `/projects/public` fallback
  (pre-dating this phase) was dead code — `apiClient` throws on any non-2xx response rather than
  returning `success: false`, so the fallback branch could never execute, and it had no `instituteId`
  filter to thread through even if it could. Removed rather than fixed, since `/projects` is the only
  reachable path.
- Frontend: `MasterControlPage.tsx` passes `instituteId={selectedInstituteId}` to all 6 modules;
  `queryKeys.ts` admin block threads `instituteId` through `audit`/`applications`/`groups`/`meetings`
  keys; `useActiveTracks(instituteId?)` gained the param for the Add User drawer's track select.
  `UserManagementModule.tsx` gained the "Add User" button + `AddUserDialog` (institute/role/
  coordinator-checkbox/track selects, up to 5 email inputs, per-email result display).
- Known, deliberately unfixed gaps recorded rather than silently left: `GET /users?instituteId=A`
  returns no admins (GD8 — admins carry no `instituteId`), so the role filter's "Admin" option is
  always empty while a specific institute is selected; this is expected, not a bug.
- New `__tests__/g10/masterControlInstituteScoping.test.ts` (7 tests, two real institutes): Add User
  batch-creates and enrolls, rejects a cross-institute track, rejects a wrong-domain email, caps at 5;
  `GET /projects?instituteId=` and `GET /view-only/overview?instituteId=` both scope correctly;
  `GET /audit?instituteId=` excludes legacy rows with no `instituteId`.
- Both builds green. Full API suite green (240/241 — same pre-existing `p3/applicationPhase.test.ts`
  failure every prior phase has recorded; the `p6` "distributes ~40 units equally" test reproduced its
  known flake once in a full run and passed in isolation, same class G2 already recorded).
- Advisor sign-off obtained before marking DONE (2026-08-08); flagged one blocking gap (Groups
  tab "All") and two should-fix items (institute status gate, dead fallback code), all fixed above
  before this phase was marked DONE, plus lower-priority notes (recorded, not code changes) folded
  into this section.
- **No browser verification** — same `VITE_API_BASE_URL`-targets-deployed-Render reason as every
  prior phase.

---

### G11 — View-only dashboard redesign (2026-08-08)

Two deliverables, the second added mid-phase at the user's explicit request (a "Master Control-type
page, just without controls" for view-only — carried over from before the generalization plan was
written, not captured in the plan's original G11 task list):

**1. Analytics split (per the plan).** `ViewOnlyDashboard.tsx` (96 lines: 5 stat cards + an embedded
`AnalyticsPage`) split into a trimmed Home (stat cards + 3 link cards, still at `/dashboard`) plus
three new routed pages — `ViewOnlyStudentPerformancePage`, `ViewOnlyFacultyPerformancePage`,
`ViewOnlyMarkDistributionPage` (`/dashboard/view-only/{students,faculty,marks}`, `requiredRole=
"view-only"` in `App.tsx`, added to `ROLE_NAVIGATION['view-only']` in `constants.ts`). Matches every
other role's pattern (Home stays the landing page; dedicated pages are separate routes), not a
literal fourth "overview" route — the plan lists four pages, this ships three routes + the existing
role-conditional Home block. `DistributionChart`/`TermComparisonChart` extracted from `AnalyticsPage`
into `components/analytics/AnalyticsCharts.tsx` so the three new pages don't duplicate the SVG layout
math; `AnalyticsPage`'s own rendering is otherwise unchanged.
- **Found and fixed a real pre-existing leak while building the marks page**: `getTermComparison`
  (analyticsService.ts) had zero institute scoping. `ProjectType` is a shared, globally-coded lookup
  (unique `code`, no `instituteId` of its own — tracks reference it, but two institutes could
  reference the *same* `ProjectType` row) — the term-comparison feature's own premise (comparing the
  same project type across terms) means reuse is the point, so this wasn't a hypothetical. Fixed by
  giving `getTermComparison` an optional `instituteId` param (filters tracks by their term's
  institute); the route resolves it from `req.user.instituteId` for every non-admin caller, omitted
  for admin (GD8). Locked in by `__tests__/g11/termComparisonInstituteScoping.test.ts` (service-level:
  two institutes sharing one ProjectType stay separated) and
  `__tests__/g11/viewOnlyAnalyticsRouteScoping.test.ts` (route-level: a view-only session gets 200 on
  its own institute's tracks, 404 on another's, for student-performance/faculty-performance/
  mark-distribution — this is also the test that proves the three new pages' data path actually
  works end-to-end as a view-only session, not just that the routes exist).
- Confirmed `viewOnlyGuard.test.ts`'s write-blocker (not a route allowlist — every non-GET route
  rejects view-only unless explicitly allowlisted; GET is unaffected except Calendar/notifications'
  own explicit blocks) stays intact: reran it unmodified after every backend change in this phase.

**2. Institute Registry (new, user-requested mid-phase).** A read-only mirror of admin's Master
Control, scoped to the view-only account's own institute, no institute picker (GD10: this role
belongs to exactly one). New route `/dashboard/view-only/registry`
(`InstituteRegistryPage.tsx`), nav item added to `ROLE_NAVIGATION['view-only']`. Reuses five of
Master Control's six tab modules (Users/Projects/Applications/Groups/Meetings) as-is — **Audit
Logs was deliberately excluded** (a same-session follow-up request: this role never sees audit
history), so `SystemAuditLogsModule` is not imported here and `routes/audit.ts` stayed/was reverted
to admin-only (see below):
- **Only `UserManagementModule` needed a `readOnly` prop** — the other four modules had zero
  mutations to begin with (grepped for `useApiMutation`/`apiClient.(patch|post|put|delete)` in each;
  none found outside UserManagementModule). `readOnly` hides the Add User button and the per-row
  Manage Role/Delete User actions (desktop dropdown + mobile detail-sheet footer); Copy Email stays
  (client-side clipboard, not a server write).
- **Backend role-gate changes were required — this was not a UI-only phase.** Before this phase,
  `GET /users`, `/applications`, and `/meetings/admin` all flatly 403'd a view-only caller
  (`authorize()` never listed the role), and **`GET /projects` had no view-only branch at all** —
  it would have fallen through to an unfiltered query, leaking every institute's projects. All four
  now include `view-only`, hard-pinned to `req.user.instituteId` (never a query-param override,
  unlike admin's optional `?instituteId=`): `routes/users.ts` (added to the existing
  admin/coordinator broad-list branch), `routes/projects.ts` (new `view-only` branch),
  `routes/applications.ts`, `routes/meetings.ts` (`/admin`).
- **`routes/audit.ts` was briefly opened to view-only in the same style (a new `auditViewGuard()`,
  hard-pinned `instituteId`), then reverted back to `adminGuard()`-only once Audit Logs was dropped
  from the page** — no dangling view-only branch left behind; `parseFilters()` and all three routes
  (`/`, `/facets`, `/export.csv`) are back to their pre-phase, admin-only shape.
- `GET /groups` already allowed `view-only` (added in G8) and was checked for the same class of bug:
  its `requireTrackInInstitute` guard no-ops with no `trackId`, but the handler itself 400s
  (`MISSING_TRACK_ID`) rather than falling through to an unfiltered query — not a leak, confirmed by
  reading `groups.ts:779-795`, no code change needed.
- `TabNav` + `CountUp` (Master Control's physics-based scrollable tab row and animated stat number,
  ~200 lines) extracted from `MasterControlPage.tsx` into `components/admin/master-control/TabNav.tsx`
  so Institute Registry doesn't duplicate them; `MasterControlPage`'s own rendering is unchanged
  (verified by rerunning `g10/masterControlInstituteScoping.test.ts` and a full build after the
  extraction). Both pages' active-tab pill share one framer-motion `layoutId` — safe since the two
  pages never mount simultaneously (different routes), but noted here since a shared `layoutId`
  across two components reads as a bug on later inspection. Institute Registry has no stat cards
  (unlike Master Control) — ViewOnlyDashboard's Home already carries those; not duplicated here.
- `__tests__/g11/instituteRegistryRouteScoping.test.ts` (2 tests): users/projects (plus
  applications/meetings reachability) scope to the caller's own institute and never leak another's;
  a second test locks in that `GET /audit` stays a flat 403 for view-only, so the revert can't
  silently regress back open.
- Also removed dead code found while auditing `AnalyticsPage` for its now-single caller: the
  `embedded` prop (and its `if (embedded) return content` branch) was only ever set by the old
  embedded-in-ViewOnlyDashboard usage, which G11 itself removed — deleted rather than left as an
  unused compatibility shim.
- Both builds green throughout, re-confirmed after the audit-tab removal. Full API suite green
  (245/246 — same pre-existing `p3/applicationPhase.test.ts` failure every prior phase has recorded).
- Advisor sign-off obtained twice: once before starting (flagged that `viewOnlyGuard.test.ts` being a
  write-blocker, not a route allowlist, meant the real risk was routes silently 403ing or returning
  unscoped data rather than a build failure — directly anticipated the `/projects` leak found below),
  once after the Institute Registry addition (flagged and fixed the `GET /projects` leak before any
  test caught it in review, confirmed `/groups` was not the same bug, confirmed `/audit/facets`'
  cross-institute scope was an acceptable deliberate gap, and flagged the dead `embedded` prop).
- **No browser verification** — same `VITE_API_BASE_URL`-targets-deployed-Render reason as every
  prior phase. This phase touches more API files than any prior one (`analytics.ts`,
  `analyticsService.ts`, `projects.ts`, `users.ts`, `applications.ts`, `meetings.ts`, `audit.ts`) —
  push to Render before attempting visual verification on port 5173, per CLAUDE.md.
- **G10/G11 commits (`c7da50f` through `5242a21`) pushed to `origin/main`** at the end of this phase,
  at the user's request, so Render/Vercel pick up the G11 API changes before Institute Registry (and
  the three new analytics pages) can be exercised live. Live browser verification of the view-only
  role itself was deferred — no view-only test-account session was available in this session (admin's
  own session can't satisfy `AuthGuard requiredRole="view-only"`, which doesn't grant admin a
  bypass on the frontend, unlike the backend's GD8 cross-institute admin privilege).

---

### G12 — Cloudflare Turnstile rollout confirmation (2026-08-08)

Docs-only phase — **no code changed**. G2 had already built both sides correctly gated on credential
presence (log-only when absent, real Cloudflare verification once set, per GD11): `turnstileService.ts`
`getTurnstileVerifier()` picks `CloudflareTurnstileVerifier` iff `config.TURNSTILE_SECRET` is set,
`TurnstileWidget.tsx` renders the real Cloudflare widget iff `VITE_TURNSTILE_SITE_KEY` is set (renders
nothing and never calls `onVerify` otherwise). The user confirmed both are already set in production
— `TURNSTILE_SECRET` on Render, `VITE_TURNSTILE_SITE_KEY` on Vercel — with exactly the names the code
reads (`environment.ts:85`, `TurnstileWidget.tsx:11`).

- Confirmed both enforcement points reject an unverified submission with no way to bypass once the
  secret is set: `routes/institutes.ts:439-442` (institute-onboarding submit, G2) and
  `routes/users.ts:179-188` (first-login studentId/facultyId submission, G3) both call
  `getTurnstileVerifier().verify(turnstileToken, req.ip)` and 400
  (`TURNSTILE_VERIFICATION_FAILED`) on `false` — and `CloudflareTurnstileVerifier.verify()` returns
  `false` immediately for a missing/absent token (`turnstileService.ts:30`, `if (!token) return
  false`), before ever calling Cloudflare's API. A scripted submission with no token is rejected by
  construction, not by network behavior that could flake.
- **Live production test (criterion #2 — "a scripted/automated submission is blocked") was not run**:
  doing so against the institute-onboarding form needs a real, unused enrollment link (would require
  either creating and then cleaning up a throwaway test institute in production, or the owner
  providing one); the user opted to close this phase on code review alone rather than generate one.
  If a specific failure mode is ever suspected in production, this is the one live check still owed.
- No dev-only/no-op fallback is at risk of silently staying active — the fallback only exists for the
  *absence* of a secret, and its own log lines (`🛡️ Turnstile verifier: Cloudflare` vs `log-only`)
  make the active mode observable in Render's logs at boot.
- Advisor consultation skipped for this phase — no schema change, no new code, single-file
  confirmation of an already-reviewed (G2) code path.

---

### G13 — WhatsApp OTP mandatory mobile verification (2026-08-07)

Executed ahead of G8–G12 (no explicit `Prerequisite` field in the plan for this phase; its only real
dependencies, G0's `Institute` model and G3's onboarding modal, are both `DONE` — same
out-of-sequence precedent as G4–G7). Owner started Meta Cloud API business verification separately;
**no real WhatsApp credentials or an approved template exist yet**, so only verification criterion #1
(log-only send/verify) is demonstrated here — criterion #2 (a real OTP arriving on WhatsApp) remains
unverified pending Meta's approval, and this phase must not be read as fully verified.

- Provider-agnostic adapter `apps/api/src/services/whatsappOtpAdapter.ts`, mirroring
  `emailAdapter.ts`/`turnstileService.ts`'s exact shape (`LogOnlyWhatsAppOtpAdapter` vs
  `MetaWhatsAppOtpAdapter`, memoized `getWhatsAppOtpAdapter()`, `resetWhatsAppOtpAdapter()` test
  hook). Real Meta send requires **all three** of `WHATSAPP_ACCESS_TOKEN`,
  `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OTP_TEMPLATE_NAME` — missing any one falls back to log-only,
  same pattern as `RESEND_API_KEY`.
- **Two gates, deliberately different scopes** (advisor-caught during this session — the first draft
  used one gate for both and made the log-only path unreachable via HTTP even in dev):
  `isWhatsAppOtpActive()` (all three vars) drives whether the onboarding modal shows/mandates the
  step at all — ships disabled, not dummy, without it, per the plan's explicit instruction.
  `isMobileVerificationRouteAvailable()` (token + phone-number-id only, no template required) gates
  the backend routes themselves, so the log-only flow is actually exercisable (criterion #1) once
  credentials exist, before a template is approved.
- New `MobileOtpVerification` model (`models/MobileOtpVerification.ts`): salted-SHA-256 code hash
  (never plaintext), TTL index (`expireAfterSeconds: 0` on `expiresAt`, 10-minute window),
  `unique: true` on `userId` (one active code per user — a resend replaces, not stacks), 5-attempt
  cap that deletes the record and locks out further guesses (including the correct code) once
  tripped. Registered in `models/index.ts` (was initially missed — Mongoose never loaded the
  collection's indexes until this was added).
- `User` gains `mobileVerified`/`mobileVerifiedAt`. A changed `mobileNumber` resets both — via
  `pre('save')` for direct saves **and** a separate `pre('findOneAndUpdate')` hook, since
  `routes/users.ts`'s `PATCH /me` (which onboarding's mobile field goes through) uses
  `findByIdAndUpdate`, invisible to document middleware. The update-path hook needed `$unset` on
  `mobileVerifiedAt` specifically — a plain `undefined` value is silently dropped by Mongoose's
  update object rather than clearing the field in MongoDB; caught by the automated test below, not
  manual testing. **Second, more serious bug caught by advisor review after the first pass**: the
  update-path hook originally reset on `mobileNumber` merely being *present* in `$set`, not on it
  actually *changing* — but the onboarding modal's final submit (`handleSubmit`) always re-sends
  `mobileNumber` in its `PATCH /me` payload, including the identical number just verified a step
  earlier. Every completed onboarding was silently wiping the verification it had just collected.
  Fixed by querying the stored value (`this.model.findOne(this.getQuery()).select('mobileNumber')`)
  and only resetting on an actual diff — regression-tested (`does NOT reset` case below).
- `Institute` gains `mobileCountryCode` (e.g. `"+91"`, validated `^\+\d{1,4}$`) — WhatsApp needs
  E.164, `User.mobileNumber` stays a bare 10-digit field. Collected two ways: G2's public enrollment
  form (`InstituteOnboardingPage.tsx`, for institutes onboarding from now on) **and** a new narrow
  `PATCH /institutes/admin/:id/mobile-country-code` admin endpoint (`InstituteEnrolmentsPage.tsx`'s
  Details modal) — added after advisor review found the enrollment-form-only path leaves the
  already-approved SRM-AP institute with no way to ever set it, since the form can't be resubmitted
  post-`submittedAt` and there's no general institute-edit route.
- `mobileOtpService.ts`: `resolvePhoneE164()` fails fast with `COUNTRY_CODE_NOT_CONFIGURED` before
  generating any code if the institute hasn't set one. `requestMobileOtp`/`verifyMobileOtp` both
  audit (`user.mobile-verify-request` / `user.mobile-verify-confirm`).
- Routes `apps/api/src/routes/mobileVerification.ts` (`POST /send`, `POST /verify`, both
  `authenticate`-only — any role, matching `PATCH /users/me`'s self-scoped-exception-to-D11
  category, not admin-gated). New `otpSendRateLimiter` (5/15min, per-user) in `userRateLimit.ts`.
- Webhook `apps/api/src/routes/whatsappWebhook.ts` — GET verify handshake, POST status events with
  `X-Hub-Signature-256` HMAC verification (`WHATSAPP_APP_SECRET`, log-warns and skips verification
  if unset rather than rejecting, since it's genuinely optional infra). Not on the send/verify
  critical path (code goes out, user types it back into the app — no reply needed). Mounted flat at
  `${API_PREFIX}/whatsapp-webhook` (renamed from an initial nested `/whatsapp/webhook` — the
  mount-completeness regex in `routes/index.ts` and `viewOnlyGuard.test.ts` only recognizes
  single-segment prefixes, so the nested form silently escaped both safety nets). Raw-body parser
  scoped to that one path in `app.ts`, registered before the global `express.json()`.
- `viewOnlyGuard.test.ts` updated: `mobile-verification` and `whatsapp-webhook` routers added to
  `MOUNTS`; `POST /mobile-verification/send`+`/verify` allowlisted (self-scoped, same category as
  `PATCH /users/me`); `POST /whatsapp-webhook/` allowlisted (unauthenticated by design, same
  category as the auth routes — Meta calls it, not a portal user).
- New `apps/api/src/__tests__/g13/mobileOtp.test.ts` (11 tests, all passing) — the actual
  demonstration of verification criterion #1: send → verify happy path (pulls the code back out of
  the log-only adapter's log line, since the hash is one-way by design) confirms `User.mobileVerified`
  flips true; wrong-code attempt counting; lockout after `MAX_ATTEMPTS`; the `mobileNumber`-change
  reset (both the direct-save and `findOneAndUpdate` paths); the re-send-same-number non-reset case
  that caught the wipe bug above; missing-country-code failure; the `PATCH /me` server-side gate
  (blocked → verify → allowed); and route-level coverage of the 401 (unauthenticated), 503
  (`isMobileVerificationRouteAvailable()` false), and 200 send+verify (credentials present, template
  absent — still log-only, confirmed no Meta network call is attempted) cases.
- Both builds green (`tsc -p apps/api/tsconfig.build.json`, `pnpm --filter web build:check`). Full
  API suite green (206/207 — same pre-existing `p3/applicationPhase.test.ts` failure, confirmed via
  `git stash` against unmodified `main` this session, not just cited from a prior phase's note).
- **Server-side gate added** (closed same session, after initial review flagged it client-side-only):
  `PATCH /users/me` (`routes/users.ts`) now rejects onboarding completion (`studentId`/`facultyId`
  being set — the same signal already used to gate the Turnstile check just above it) with
  `400 MOBILE_NOT_VERIFIED` when `isWhatsAppOtpActive()` is true and the caller's stored
  `mobileVerified` is false, **or** the request is simultaneously changing `mobileNumber` to a
  different, unverified number (closes the same-request bypass: changing the number and completing
  onboarding in one call can't ride on a stale `mobileVerified: true`). No-op while the feature ships
  disabled. Covered by a new route-level test (blocked → verify → allowed).
- **Not done, deliberately out of scope for this session**: criterion #2 (real WhatsApp delivery) —
  blocked on Meta's business verification + template approval, outside this plan's control. No
  browser verification of the onboarding modal's new step — `mobileVerificationEnabled` is `false`
  in every environment today (no credentials configured anywhere), so the step renders nothing to

**Update — 2026-08-08 (still not DONE for criterion #2, status unchanged from the table above):**
Real `WHATSAPP_ACCESS_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID` are now configured on Render. Criterion #1
(log-only send/verify) has since been demonstrated live in production, not just in tests — via G2's
public institute-enrollment form's point-of-contact phone step (a parallel, unauthenticated,
institute-keyed OTP flow built the same session `emailValidation`/mask-format work landed; see G2's
entry). Owner completed the OTP round-trip end-to-end against the deployed API and confirmed the
code in Render's logs.

Criterion #2 remains blocked, and the blocker turned out to be more specific than "waiting on Meta":
creating the WhatsApp Business Account's AUTHENTICATION-category template (`WHATSAPP_OTP_TEMPLATE_NAME`)
fails with *"This WhatsApp Business account does not have permission to create message template"*,
while UTILITY and MARKETING templates on the same WABA create and enter review normally — ruling out
a general WABA/business-verification/config problem. Researched and narrowed down: Meta gates the
AUTHENTICATION category behind a stricter, separate "Scaling Path" requirement (Business
Verification, Partner-led Business Verification, or Quality Messaging) plus a messaging-volume bar,
added specifically because OTP templates have been heavily abused for scam delivery — not merely a
verification-propagation delay. Owner is waiting out Meta's ~48h post-verification window (business
verification completed ~2026-08-07) before retrying; if still blocked afterward, next steps are
checking WhatsApp Manager's own account-quality/scaling-path status directly, and considering a
WhatsApp Business Solution Provider (Partner-led verification tends to unlock faster than self-serve
Cloud API) as a fallback. No code changes are implicated — this is entirely a Meta-side account
eligibility gate.
  click; there is nothing to browser-test until credentials land. Once they do: set
  `WHATSAPP_ACCESS_TOKEN`+`WHATSAPP_PHONE_NUMBER_ID`+`WHATSAPP_OTP_TEMPLATE_NAME` on Render, confirm
  a real OTP arrives, and re-verify the onboarding modal's gate in a browser before considering this
  phase fully `DONE`.

---

### G13 — amendment (2026-08-09): provider swapped from WhatsApp/Meta to MSG91 SMS

**Reason:** the note above (Meta gating the AUTHENTICATION template category behind a "Scaling
Path" requirement — Business Verification / Partner-led Verification / Quality Messaging, plus a
messaging-volume bar) did not clear on its own. Rather than continue waiting on Meta, the owner
created an MSG91 account and obtained an auth key; this amendment replaces the WhatsApp/Meta
delivery mechanism with MSG91's SMS API. GD2 and the G13 section in `GENERALIZATION_PLAN.md` are
rewritten in place to describe MSG91 (plan docs are canonical/forward-looking, not a trace); this
entry records what the swap actually touched, without rewriting the 2026-08-07 entry above it.

- **Architecture kept unchanged, only the delivery adapter swapped.** `mobileOtpService.ts` and
  `institutePocOtpService.ts` still generate/salt-hash/store/verify the 6-digit code locally
  (`MobileOtpVerification`/`InstitutePocOtpVerification` — no schema change, no data migration).
  This preserves the two advisor-caught regression fixes from the original G13 session (the
  `findOneAndUpdate` `$unset` bug and the reset-on-*changed*-not-*present* bug) rather than
  discarding them for a delegated-verification design.
- New `apps/api/src/services/smsOtpAdapter.ts` replaces `whatsappOtpAdapter.ts` (deleted): same
  shape (`LogOnlySmsOtpAdapter` vs `Msg91SmsOtpAdapter`, memoized `getSmsOtpAdapter()`,
  `resetSmsOtpAdapter()` test hook). Calls MSG91's **Flow** API (`POST
  control.msg91.com/api/v5/flow`, templated SMS with a caller-supplied `var1`), not MSG91's
  purpose-built OTP API — the OTP API tracks pending-OTP state server-side and can reject a second
  send to a number while one is still valid, which would conflict with this app's own local
  "resend replaces" semantics (the `findOneAndUpdate` upsert). The Flow API is a pure transport: we
  generate the code, MSG91 only delivers it. `to`'s leading `+` (E.164, as persisted/audited) is
  stripped only at the MSG91 request boundary inside the adapter — `phoneE164` itself, the
  `mobileCountryCode` validator, and audit payloads are untouched.
- **Two-gate split preserved** (same reasoning as the original G13 session, now with MSG91's two
  knobs instead of Meta's three): `isSmsOtpActive()` (`MSG91_AUTH_KEY` + `MSG91_TEMPLATE_ID`) drives
  whether the onboarding modal shows/mandates the step at all — ships disabled without it.
  `isMobileVerificationRouteAvailable()` (`MSG91_AUTH_KEY` alone) gates the backend routes
  themselves, so the log-only flow is exercisable end-to-end before a DLT template is approved.
- Env vars: `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` (DLT-approved Flow/template id from the MSG91
  dashboard — real send requires both, same "log-only when absent" pattern as
  `RESEND_API_KEY`/`TURNSTILE_SECRET`), `MSG91_SENDER_ID` (optional, falls back to the account's
  default sender). Replaces `WHATSAPP_ACCESS_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`/`WHATSAPP_API_VERSION`/
  `WHATSAPP_OTP_TEMPLATE_NAME`/`WHATSAPP_WEBHOOK_VERIFY_TOKEN`/`WHATSAPP_APP_SECRET` (all removed
  from `config/environment.ts`'s schema and `.env.example`). **Render only** — the frontend never
  talks to MSG91 directly, only through `/public/institute-info`'s `mobileVerificationEnabled`
  boolean and the app's own `/mobile-verification/*`/`/institutes/onboarding/:token/mobile/*`
  routes, so Vercel needs no new env vars.
- **Meta webhook removed, no MSG91 equivalent built.** `routes/whatsappWebhook.ts` (GET
  hub.challenge handshake + POST HMAC-verified delivery-status events) is deleted outright, along
  with its raw-body `express.raw()` scoping in `app.ts` and its mount in `routes/index.ts`. It was
  never on the send/verify critical path (a code is sent, the user types it back into the app — no
  webhook reply was ever required for correctness). MSG91 offers its own delivery-report webhook,
  but building it was out of scope for this swap and is a known gap, same category as the original
  Meta webhook's stated purpose (a `failed`/`undelivered` send otherwise looks identical to success
  in logs) — flagged here rather than silently assumed equivalent, not built this session.
- Wire-compatible fields intentionally **not** renamed (advisor-confirmed during this session):
  `mobileVerificationEnabled` JSON key, audit actions (`user.mobile-verify-request/-confirm`,
  `institute.poc-mobile-verify-request/-confirm`), and route paths (`/mobile-verification/send`,
  `/verify`, `/institutes/onboarding/:token/mobile/send`, `/verify`) — already provider-neutral,
  and existing production audit-log rows use these strings.
- Frontend copy updated only (`UserOnboardingModal.tsx`, `InstituteOnboardingWizard.tsx`,
  `InstituteEnrolmentsPage.tsx`, `useInstituteInfo.ts`): "via WhatsApp" → "via SMS", "WhatsApp OTP
  country code" → "SMS OTP country code". No component logic changed.
- Tests updated: `g13/mobileOtp.test.ts` and `institutes/pocMobileOtp.test.ts` renamed their
  env-var swap targets (`WHATSAPP_ACCESS_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`/`WHATSAPP_OTP_TEMPLATE_NAME`
  → `MSG91_AUTH_KEY`/`MSG91_TEMPLATE_ID`, one fewer credential since MSG91 only needs two) and the
  log-line match string (`[log-only WhatsApp OTP]` → `[log-only SMS OTP]`); assertions and flow
  shape are otherwise unchanged. `p8/viewOnlyGuard.test.ts` drops the `whatsapp-webhook`
  router import, its `MOUNTS` entry, and its allowlist entry (router no longer exists); the
  `mobile-verification` entries are untouched.
- **Still unverified, same category of gap as before the swap**: a real OTP arriving via SMS in
  production. The pending blocker changed from Meta's Scaling Path gate to MSG91's DLT template
  approval — until `MSG91_TEMPLATE_ID` exists and is approved, `isSmsOtpActive()` stays false and
  the mandatory onboarding step ships disabled, per plan. `isMobileVerificationRouteAvailable()`
  (log-only exercise of the routes) only additionally needs `MSG91_AUTH_KEY`, which the owner
  already has — that path can be confirmed on Render without waiting on DLT approval.

---

### G14 — DNS TXT domain-ownership verification (2026-08-08)

Per GD12: optional, admin-toggled at generate-link time, server-side-enforced at approve. No
prerequisite phase named in the plan beyond G0/G2 (both `DONE`); no migration script needed —
`requireDnsVerification` defaults `false`, so every existing institute (SRM-AP active, VIT-AP
pending) keeps G2's exact approve behavior untouched.

- `Institute` model gains `requireDnsVerification` (boolean, default `false`), `dnsVerificationToken`
  (set only when the toggle is on, at generate-link time — not editable after), `dnsVerifiedAt`
  (display-only convenience timestamp), and `dnsVerifications: [{domain, verifiedAt}]` — keyed
  subdocuments, not a positional array parallel to `emailDomains` (advisor-flagged: a positional
  array would drift once domains are known only post-submit).
- `instituteService.ts` new exports: `DNS_VERIFICATION_TXT_PREFIX` (`_colabhub-verify`, one constant
  shared by the route and the frontend instruction text so they can't diverge), `generateDnsVerificationToken()`,
  `checkDnsTxtRecord(domain, token)` (a scoped `dns.promises.Resolver({timeout:5000, tries:2})`, not
  the no-timeout module-level resolver — this is an unauthenticated, network-triggering endpoint;
  joins a TXT record's chunked strings before comparing, checks every returned record not just the
  first, never throws — ENOTFOUND/ENODATA/timeout are all "not published yet," not an error),
  `getDnsVerificationStatus()`/`isDnsVerificationComplete()` (the actual enforcement boundary: set
  coverage against `emailDomains`, never the `dnsVerifiedAt` scalar alone), `runDnsVerificationCheck()`
  (monotonic — an already-verified domain is never re-checked, so a later resolver failure can't
  un-verify it; "domains that already passed stay passed" per the plan's literal wording).
- Routes (`institutes.ts`): `POST /admin/generate-link` accepts `requireDnsVerification`, generating
  the token only when true. `POST /admin/:id/approve` 400s `DNS_VERIFICATION_REQUIRED` (with the list
  of still-unverified domains) before any mutation when `isDnsVerificationComplete()` is false — this
  is the real boundary, not the admin UI's disabled button, verified via a direct `supertest` POST
  bypassing the UI entirely (the plan's literal "even via a direct API call" criterion). New
  `POST /onboarding/:token/verify-dns` (public, token-scoped, rate-limited via new
  `dnsVerifyRateLimiter` — same `token:<t>:ip:<ip>` shape as G2's `pocOtpSendRateLimiter`, 10/15min):
  re-checks every unverified domain, persists newly-passing ones, returns per-domain status +
  `complete`. `GET /onboarding/:token` returns `requireDnsVerification`/`dnsVerificationTxtHost`
  always, but `dnsVerificationToken`/`dnsVerificationStatus` only once `submittedAt` is set (the
  challenge has no domains to show before submission, and the frontend only ever renders it in the
  submitted branch — advisor-caught: an earlier draft leaked the token pre-submit).
  `viewOnlyGuard.test.ts`'s `ALLOWLIST` gained `POST .../onboarding/:token/verify-dns` (same
  unauthenticated-by-design category as `/submit`/`/mobile/send`/`/mobile/verify`).
- **Deliberate, recorded decision: no Turnstile on `/verify-dns`.** GD11 scopes Turnstile to exactly
  two forms (enrollment request, onboarding modal) — this route follows the same precedent as
  `/mobile/send`/`/mobile/verify` (also real-network-triggering, also rate-limiter-only, no
  Turnstile), relying on `dnsVerifyRateLimiter` alone. Revisit if abuse is ever observed.
- Frontend: `InstituteEnrolmentsPage.tsx`'s Generate Link modal gained a `Checkbox` toggle ("Require
  DNS TXT verification for this institute"), its choice persisted to `localStorage`
  (`institute-enrolments:require-dns-verification-default`) as next link's default per GD12 ("most
  owners will either always want it on or off within a growth phase"). List rows show a DNS status
  badge (`not required`/`pending`/`verified`) when the toggle is on; the Approve button disables
  (convenience only, not the boundary) while any domain is still pending. Details modal shows
  per-domain verified/pending state. New `apps/web/src/pages/public/instituteOnboarding/DnsVerificationChallenge.tsx`:
  renders in `InstituteOnboardingPage.tsx`'s `submitted` branch (per the plan's own wording — the
  challenge is post-submit, not a wizard step; a pre-submit challenge would have nowhere to persist
  per-domain state until `emailDomains` is written, which is exactly what claims the domain against
  G0's unique partial index) — one card per domain with the TXT host/value to publish, a "Verify now"
  button, and a completed state once every domain passes. `InstituteOnboardingWizardGate` no longer
  shows a static local "thanks" screen after submit; it now triggers the parent query's `refetch()`
  (shows a brief transitional spinner) so the parent's own `submitted` branch — the one that knows
  whether to render the DNS challenge — takes over, instead of duplicating that branching logic
  inside the gate.
- New `apps/api/src/__tests__/g14/dnsVerification.test.ts` (16 tests): pure set-coverage logic for
  `getDnsVerificationStatus`/`isDnsVerificationComplete` (including the "no domains yet = never
  complete" and "toggle off = always complete" edge cases); `checkDnsTxtRecord` against a mocked
  `dns.promises.Resolver` (chunk-joining, checks every record not just the first, never throws on
  ENOTFOUND); `runDnsVerificationCheck`'s monotonic guarantee (a verified domain survives a
  subsequent resolver failure for every domain, confirmed via call-count assertion that the verified
  domain's host was never looked up again); the `approve` 400/200 direct-API-call criterion; toggle-off
  regression (existing G2 approve test path still 200s); `verify-dns` route end-to-end.
  **Trap for the next person mocking a constructor in this suite, recorded here since it cost real
  debugging time**: `jest.config.js` sets `resetMocks: true`, which wipes a `jest.fn().mockImplementation(...)`
  set once inside a top-level `jest.mock('dns', factory)` call — including a mocked *constructor's*
  implementation — before every single test. The failure mode is silent (`checkDnsTxtRecord`'s own
  "never throws" contract catches the resulting `TypeError` and returns `false`), not a crash, so it
  reads like a logic bug rather than a mock lifecycle issue. Fix: re-apply
  `(dns.promises.Resolver as jest.Mock).mockImplementation(...)` inside `beforeEach`, not just once
  at module load.
- Both builds green (`tsc -p apps/api/tsconfig.build.json`, `pnpm --filter web build:check`). Full API
  suite green (262/262, 36 suites — the previously-recorded pre-existing `p3/applicationPhase.test.ts`
  failure is gone as of `6c52cdc`, off this session; first fully green full-suite run any G-phase has
  recorded).
- Advisor sign-off obtained twice (before starting, before marking DONE) — the pre-DONE pass caught
  the pre-submit token leak (fixed above) and the missing Turnstile decision (recorded above as
  deliberate, not fixed), and confirmed the Approve-button-disable's `pending`-with-no-domains edge
  case is unreachable in the UI (the button only renders inside `{received}`, which already requires
  `submittedAt`).
- **Criterion #2 (a TXT record actually published on a real domain, `verify-dns` succeeding, then
  Approve going through) is NOT verified — `checkDnsTxtRecord` has never run against a real
  nameserver, only a mocked resolver.** Same category of gap as G12/G13's own unmet live criteria
  (G13's pending item is now MSG91 DLT template approval, not WhatsApp delivery — see the
  2026-08-09 amendment to G13's entry below).
  Owner controls real domains (`colabhub.in`, `poojanhp.com`) and could demonstrate this end-to-end
  in a follow-up session: push this phase's API changes to Render, generate a throwaway pending
  institute with the toggle on, publish `_colabhub-verify.<domain> TXT <token>` on one of those
  domains, call `verify-dns`, confirm `dnsVerifiedAt` sets and Approve succeeds, then clean up the
  throwaway institute. Not done this session — requires live DNS control and a deploy, both owner
  actions.
- **No browser verification** — same `VITE_API_BASE_URL`-targets-deployed-Render reason every prior
  phase has recorded; push this phase's API changes to Render before attempting visual verification
  on port 5173, per `CLAUDE.md`.

---

### Post-G14 amendment (2026-09-02): ProjectType is now institute-scoped

**Trigger:** an institute-admin created a term, hit *Add track → Create project type*, and got
`Insufficient permissions to access this resource`. `POST /terms/project-types` was `authorize('admin')`
only, because `ProjectType` was deliberately kept a **global, cross-institute catalog** (G8-era note
at `terms.ts:31-34`, "Never widen this one to institute-admin"). Owner call (2026-09-02): true
generalization means nothing global — each institute owns its own project types, terms and tracks.
This reverses that G8 note.

**What changed:**
- `models/ProjectType.ts` — gains required `instituteId` (`ref: 'Institute'`); `code` unique index
  goes from global `{code}` to compound `{instituteId, code}` (two institutes may each define
  `CAPSTONE`); `pre('validate')` self-heals `instituteId` to the sole institute for direct-model
  writes (same G1 idiom as `Term.ts`); `{instituteId}` secondary index added.
- `config/ensureIndexes.ts` — `projecttypes.code_1` added to `STALE_INDEXES` so the old global-unique
  index is dropped on boot; autoIndex builds the compound one from the schema. (Same mechanism the
  `emailDomains_1` fix uses — the live DB never drops an index just because the schema stopped
  declaring `unique`.)
- `routes/terms.ts` — `POST` / `PATCH /project-types` widen from `adminOnly` to
  `adminOrInstituteAdmin` (`adminOnly` const removed); all three routes scope by institute (admin
  passes `?instituteId` / body `instituteId` per GD8, everyone else pinned to `req.user.instituteId`);
  `GET` filters by institute; `POST` scopes the 409 duplicate-code check to `{instituteId, code}` and
  400s (`INSTITUTE_REQUIRED`) an admin who gives neither an id nor a sole institute; `PATCH` gets a
  `loadOwnedProjectType` 404-not-403 ownership guard and refuses to reparent `instituteId`.
- `services/termPlanService.ts` `addTrack` — asserts `projectType.instituteId === term.instituteId`
  (closes the "institute-admin passes another tenant's `projectTypeId` in the body" gap the route's
  term-ownership check alone didn't cover).
- `routes/analytics.ts` `/project-types/:id/term-comparison` — 404s a missing or foreign
  `projectTypeId` for a non-admin caller instead of silently returning an empty comparison; stale
  "ProjectType carries no instituteId" comment corrected (also in `analyticsService.getTermComparison`).
- `scripts/backfill-projecttype-institute.ts` (new, `pnpm --filter @srm-portal/api backfill-projecttype-institute`,
  dry-run by default, `--yes` to write) — assigns `instituteId` to every pre-existing row by deriving
  the owner from its referrers (`TermTrack`→`Term.instituteId`, `Project.projectTypeId`,
  `User.coordinatorProjectTypeId`): one institute → assign; several → keep the row with the
  heaviest referencer and **clone** per other institute, repointing that institute's TermTracks /
  Projects / coordinator Users; zero references → `getSoleInstitute()`, else left unresolved and the
  script exits non-zero. Also drops `code_1` / ensures the compound index at the end.
- Frontend — `queryKeys.terms.projectTypes(instituteId?)`, `termPlanApi.listProjectTypes/createProjectType`
  take an optional `instituteId`, threaded through `useProjectTypes(instituteId)` → `AddTrackModal`
  (new `instituteId` prop, fed `term.instituteId` from `TermDetailPage`). `AddTrackModal`'s "no
  project types" state now routes into the create flow instead of a dead end. `useActiveTracks` /
  `useTermTracks` pass `instituteId` into their `/terms/project-types` sub-fetch so an admin
  switching institutes doesn't read a cached foreign list.

**Tests:** new `apps/api/src/__tests__/projectTypes/instituteScoping.test.ts` (institute-admin can
create — the reported 403 is gone; scoped to caller's institute even if the body names another;
two institutes share a code; per-institute 409; `GET` isolation; cross-institute `PATCH` 404;
`addTrack` rejects a foreign type; admin body/query `instituteId`; `INSTITUTE_REQUIRED`). Multi-
institute suites that built a `ProjectType` with no `instituteId` updated to pass one (m1, g8,
m3×2, g10, g11×2, windows/windowSequencing). `g11/termComparisonInstituteScoping` rewritten — its
"one shared ProjectType spans two institutes" premise is now impossible by construction; it asserts
the same-code-different-institute separation instead.

**Verification:** `tsc -p apps/api/tsconfig.build.json` and `pnpm --filter web build:check` both
green. Full API suite green except a **pre-existing** cross-suite flake (`institutes` `emailDomains_1`
E11000 `dup key: { emailDomains: undefined }` — the dormant index bug `ensureIndexes.ts` fixes at
boot but the Jest harness never invokes; reproduces on stashed `main`, failing suite rotates per
run). Every ProjectType-touching suite passes. Advisor sign-off obtained before implementation
(schema change). **Not done:** backfill run against a real database, and browser verification —
both need the API deployed to Render first, per `CLAUDE.md`.
