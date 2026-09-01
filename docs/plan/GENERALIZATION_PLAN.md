# Platform Generalization & Multi-Tenancy Plan

**Created:** 2026-08-06 · **Owner:** Poojan Patel · **Executor:** Claude Code (phase-by-phase)

This is the contract for two related but independently-shippable pieces of work, executed in this
order:

1. **Track W** — two bug fixes on the existing single-tenant portal: faculty window-status
   visibility, and a real grade-visibility leak (external marks/comments reaching students, plus a
   dead `grade_release` window config). Small, low-risk, no schema migration beyond one enum
   cleanup. Independent of Track G — ship first.
2. **Track G** — the actual multi-tenancy build-out: turns the portal from "single-tenant,
   SRM-AP-only" (per `MASTER_PLAN.md` D1) into a true multi-university platform, with an admin-run
   institute enrollment flow, generalized onboarding (no hardcoded reg-no format), and every admin
   surface (Term Plan, Eligibility Upload, Master Control, Control Panel, Notification Rules,
   Feedback, View-only dashboard) made institute-aware.

This plan is a **third track**, independent of `MASTER_PLAN.md` (P\*, backend refactor, DONE) and
`DESIGN_REFRESH_PLAN.md` (D\*, visual restyle, DONE through D9.5). It uses `W`/`G` phase prefixes
and `GD`-numbered locked decisions to avoid colliding with either existing track's numbering
(`MASTER_PLAN.md` already uses `D1`–`D29` for *decisions*, and `DESIGN_REFRESH_PLAN.md` uses `D0`–
`D9` for *phases* — both `D`-prefixed but different axes; this plan does not reuse `D` at all).

All work in this plan must continue to honor the standing rules already in `CLAUDE.md` (no
hardcoded institution specifics, audit every mutation, notifications through the service
interface, server-side validation as source of truth) and the design system frozen in
`docs/design/SIGNAL_DESIGN_SYSTEM.md` plus the responsive/dark-mode patterns established in
`DESIGN_REFRESH_PLAN.md` phase **D9** (mobile-first responsive overhaul) — every new page/component
this plan produces must be reviewed against D9's patterns before being called done.

---

## How to execute this plan (protocol)

Same protocol as `MASTER_PLAN.md`, applied to this track's own status file:

1. The user triggers work with **"execute generalization phase N"** (or similar, unambiguous
   reference to a W/G phase below).
2. Before touching phase N, **verify its stated prerequisite phase** is `DONE` in
   [GENERALIZATION_STATUS.md](GENERALIZATION_STATUS.md), and spot-check 2–3 of its evidence bullets.
   Do not re-audit the whole codebase.
3. Execute phase N per its task list below — the plan is the *what*, the executor decides the *how*
   at execution time against the then-current code. Task lists cite exact `file:line` anchors from
   the research this plan was built on (2026-08-06); re-verify the anchor still points at the
   described code before relying on it — the codebase moves between phases.
4. On completion, run the phase's **Verification criteria**, then update
   `GENERALIZATION_STATUS.md`: status `DONE`, date, commit hash, 3–8 evidence bullets. Keep entries
   tight — `DESIGN_REFRESH_STATUS.md` grew to 305KB, which is a legibility problem, not a model to
   copy.
5. Every phase must leave both builds green: web `pnpm --filter web build:check` (real tsc + vite,
   not plain `build`), API `tsc -p apps/api/tsconfig.build.json`.
6. Per this repo's model usage policy: consult advisor before starting any G-phase that touches
   schema (`Institute` model, compound-index migrations, `SystemConfig` de-singleton-ization —
   G0/G1 specifically), and before marking any phase `DONE`.

---

## Three premises from the original request that research disproved

Recorded here so a cold session doesn't re-litigate them:

- **Admin home page stats are NOT SRM-hardcoded.** `AdminDashboard.tsx` and
  `CoordinatorDashboard.tsx` are both ~38-line files rendering the same shared
  `<StatsCards stats={stats} />` from `useStats()` — no SRM-specific literals in either. The real
  gap is that admin has no *cross-institute fleet view* once multiple institutes exist — that's new
  work (**G6**), not an unhardcoding fix. Coordinator home needs **no change**.
- **Eligibility Upload is NOT hardcoded to SRM.** `EligibilityUpload.tsx:76` already reads
  `useInstituteInfo()`; `:193-200` validates domains dynamically against `allowedEmailDomains`;
  `:512`'s CSV template falls back to generic `'institution.edu'`, not `srmap.edu.in`. It needs an
  institute selector + swapping the generic domain check for that institute's specific
  reg-no/faculty-ID regex (**G5**) — not a "complete redesign."
- **The Feedback page already has a filter system.** `FeedbackPage.tsx:250-300` has Type/Status/
  Version/Sort filters plus a `MobileFilterSheet` (`:319-367`) and an active-filter-count badge. It
  needs one more filter added to that existing pattern (**G7**), not new filter infrastructure.

---

## Locked decisions (from Q&A, 2026-08-06 — do not re-ask)

| # | Decision |
|---|----------|
| GD1 | **Notification Rules page scopes institute-level only**, not institute+track. One channel matrix per institute. Revisit only if a real need for per-track overrides is demonstrated later. |
| GD2 | **Mandatory mobile verification uses MSG91's SMS API** (superseded 2026-08-09 — originally WhatsApp via Meta's Cloud API; replaced before Meta's business-number verification completed, in favor of MSG91 SMS with an auth key the owner already holds). Requires a DLT-approved SMS template (India's TRAI regime) that takes days-to-weeks to get approved — the owner should start that process now, independent of when **G13** actually executes. Built provider-agnostic and log-only/dummy (mirrors D17's Resend pattern) until a real template lands. |
| GD3 | **Window-enforcement gaps found during research are folded into W2**, not deferred: `requireProposalWindow`/`requireSubmissionWindow`/`requireAssessmentWindow` are defined but never mounted on any route (proposal-window gating today is UI-only); `POST /api/applications` never verifies the requesting student actually holds an active `Enrollment` in the submitted `trackId`. |
| GD4 | **The `grade_release` `Window` type is deleted entirely** (model enum, all 3 admin config surfaces, student dashboard label) — it is fully configurable but zero backend code reads it; keeping it is actively misleading. **The real release mechanism is untouched**: `POST /control/grades/release-final` / `POST /control/grades/release` (`control.ts:253-320`, the manual `isPublished`/`isGradeReleased` bulk toggle) stays exactly as-is. Deleting the window type is not the same as deleting grade release — a future session must not conflate the two. **Superseded in part (2026-08-06, explicit user request post-W2):** `release-final` now requires `getTrackGradeReleaseEligibility()` to return `eligible:true` before it mutates anything — every DOM component's `submission`+`assessment` windows (the real, still-existing `Window` docs, not the deleted `grade_release` type) must have closed first. This is a new, independent gate, not a reintroduction of the deleted window type — GD4's original point (don't conflate window-type deletion with the release mechanism itself) still holds. See `gradeReleaseEligibilityService.ts` and the W2 evidence log addendum in `GENERALIZATION_STATUS.md`. |
| GD5 | **External marks/comments are never shown to students, full stop** — not gated by any publish state, just categorically excluded from every student-facing payload. Internal marks/comments remain visible only when `TermTrack.visibility.internalMarksVisibleToStudents` is true **and** the track's evaluations are published. Combined fields that leak external by subtraction (`total`, `finalGrade`) are also stripped/redefined as internal-only for student responses. |
| GD6 | **Institute scoping is denormalized, not transitive-only.** `instituteId` is added directly to `User`, `Project`, `Application`, `Group`, `MeetingLog`, `AuditLog` (in addition to `Term`) — resolving institute scope by chaining through `Term`→`TermTrack` on every query does not scale to Master Control's per-tab filtering or to audit-log filtering. |
| GD7 | **`SystemConfig` stops being a global singleton** and becomes one document per institute, keyed by `instituteId`. Institute resolution for a not-yet-provisioned user (Google OAuth callback, before any `User` document exists) happens by email domain lookup against `Institute.emailDomains[]` — this is the hardest single mechanism in the whole plan and gets its own phase (**G0**), not a bullet inside a bigger phase. |
| GD8 | **Master Control's global search is replaced by an institute filter dropdown** (default `All`), not added alongside it. Selecting an institute scopes all six tabs (Users/Projects/Applications/Groups/Meetings/Audit). |
| GD9 | **Add User drawer (Master Control) extends the existing unused `POST /admin/users/add`** (`admin.ts:421-505` — built, zero frontend callers today) rather than a new endpoint. Supports single or bulk (≤5) creation: institute, role, track (if student). |
| GD10 | **View-only dashboard is redesigned into a dedicated multi-page section**, not left on a single home page — institute-specific stats/analytics/student-performance/faculty-performance/mark-distribution, structurally similar to Master Control's scope but read-only and scoped to one institute (no institute picker for this role — a view-only user belongs to exactly one institute). |
| GD11 | **Cloudflare Turnstile is added to two public, unauthenticated, bot-exposed forms**: the institute-enrollment request form (**G2**) and the user-onboarding modal (**G3**). Needs a Turnstile site key + secret key from the owner (same-day, free, from the Cloudflare dashboard) before G2/G3 can go live with real verification — build against the interface first, feature-flag off without credentials, same pattern as GD2/D17. |
| GD12 | **DNS TXT domain-ownership verification (G14) is optional and admin-toggled per enrollment link**, not a global mandatory gate — a checkbox on G2's "Generate Link" form, defaulted **off**. Rationale (2026-08-07 discussion): an institutional email address only proves inbox access, not institutional authority — a student with a real `@university.edu` address could otherwise impersonate a point of contact and get an entire tenant (and its domain's login trust) approved. DNS TXT record control sits with the university's central IT/networking team, not any individual, so requiring it closes that gap — but it adds real onboarding friction (bureaucracy, days-to-weeks for a slow IT department), which the owner explicitly does not want forced on every enrollment while personally vetting each one at low volume. When the toggle is on for a given link, `POST /institutes/admin/:id/approve` is **server-side blocked** (not just UI-disabled) until every domain the point of contact submits has a matching `_colabhub-verify.<domain>` TXT record — this is the actual security boundary, the disabled Approve button is only a convenience, same pattern as G2's grade-release eligibility gate (GD4 addendum). When the toggle is off, G2's original manual-review flow is unchanged. |

---

## Target domain additions (Track G)

New/changed MongoDB collections. Names are canonical for phases G0+.

**New:**
- `Institute` — the tenant record. `name`, `shortName`, `status: 'pending' | 'approved' | 'rejected' | 'active' | 'suspended'`, `emailDomains: string[]`, `website`, `logoUrl?`, `timezone`, `expectedStudentCount`, `expectedFacultyCount`, point-of-contact `{name, email, phone}`, `studentIdFormat: {prefix?, digitCount, pattern, example}`, `facultyIdFormat: {prefix?, digitCount, pattern, example}`, `submittedAt`, `approvedAt?`, `approvedBy?`, `rejectionReason?`. Built in **G2**.
- `InstituteEnrollmentRequest` (or folded into `Institute` with `status:'pending'` — decide at G2 execution time) — the public form submission before admin approval, holding a unique unguessable token for the shareable link.
- SMS OTP verification records — provider-agnostic interface (mirrors `EmailAdapter`), log-only driver until GD2's MSG91 template lands. Built in **G13**.

**Changed:**
- `SystemConfig` — `key: {enum:['system'], unique:true}` singleton constraint removed; becomes keyed by `instituteId` (unique per institute). `BOOTSTRAP_DEFAULTS` (`systemConfigService.ts:47-55`, currently hardcoded SRM-AP values) becomes the fallback used only during the SRM institute's own migration, not a global default. `isEmailAllowed` (`systemConfigService.ts:138-150`) becomes institute-scoped once the institute is resolved.
- `User` — gains `instituteId` (required once provisioned). `studentId`/`facultyId` (`User.ts:121-132`, currently `sparse: true, unique: true` globally) become compound-unique on `(instituteId, studentId)` / `(instituteId, facultyId)`.
- `Term` — gains `instituteId`; unique index `{academicYear, name}` (`Term.ts:75`) becomes `{instituteId, academicYear, name}`.
- `Project`, `Application`, `Group`, `MeetingLog`, `AuditLog` — gain `instituteId` (denormalized per GD6, populated from the acting user's/track's institute at write time).
- `ProjectType` — **initially left global on purpose** (see the G8 evidence-log note), then reversed on 2026-09-02 (see the "Post-G14 amendment" in `GENERALIZATION_STATUS.md`): gains required `instituteId`; global `{code}` unique index becomes compound `{instituteId, code}`; `POST`/`PATCH /terms/project-types` widen to `institute-admin`.

---

## Track W — bug fixes (execute first, independent of Track G)

### Phase W1 — Faculty window visibility (application/submission/assessment)

**Objective:** faculty currently only see `proposal` window status on their home page
(`facultyDashboardService.ts:140-142` is the only `Window` query the service runs). Add the other
three operationally-relevant window types, scoped correctly.

**Tasks:**
- In `apps/api/src/services/facultyDashboardService.ts`, alongside the existing `proposal` window
  query (`:140-142`), add queries for `windowType: {$in: ['application','submission','assessment']}`
  scoped to the tracks in `projectCountByTrack` (`:105-109`) — i.e. the exact same track set already
  used to build `dashboardTracks` (`:187-188`), confirmed by reading the code that this counts
  `Project.find({facultyId, trackId})` (`:101-104`), not assigned-student count — so a track lights
  up the moment the faculty has proposed into it, which is the moment they'd care about applications
  opening.
- Classify each with the existing `classifyWindow()` (`apps/api/src/utils/windowState.ts`) —
  same pattern as the current `proposal` handling (`:174-185`).
- Extend `FacultyDashboardData` (`:69-85`) with the new window arrays (mirror
  `proposalWindows: FacultyDashboardProposalWindow[]`).
- In `apps/web/src/pages/dashboard/FacultyDashboard.tsx`, mirror the existing
  `proposalWindowItems` mapping (`:37-42`) for the new types, and render them via the same
  `WindowStatusRow` component (`apps/web/src/components/common/WindowStatusRow.tsx`) used today
  (`:46-50`) — likely one additional `GlassCard` per track, or grouped per-track if that reads
  better; use judgment against D9's responsive card patterns.
- `proposal` windows stay system-wide-active-tracks scoping (unchanged) — there's no faculty↔track
  eligibility model yet (confirmed: no `facultyIds`/`eligibleDepartments`-for-proposal field exists
  on `TermTrack`). Don't invent one here; that's out of scope until Track G's eligibility work, if
  ever needed.

**Verification criteria:**
- A faculty with a project in Track A but not Track B sees application/submission/assessment window
  pills for Track A only, alongside proposal-window pills for every active track (unchanged
  behavior).
- A faculty with projects in two active tracks (multi-track scenario) sees independent, correctly
  per-track-scoped window sets for both.
- `tsc` (both apps) + existing test suite green.

---

### Phase W2 — Grade-release fix (window removal + real visibility leak)

**Objective:** delete the non-functional `grade_release` window concept without touching the actual
release mechanism, and close the real leak — external marks/comments reaching students
unconditionally. Fold in GD3's window-enforcement gaps (same risk class: server-side gating that
doesn't match what the UI implies).

⚠️ **Behavior-change warning (from GD3):** proposal/submission/assessment window enforcement is
currently **UI-only**. Mounting `requireProposalWindow`/`requireSubmissionWindow`/
`requireAssessmentWindow` for the first time means proposal/submission/assessment actions outside a
configured window's dates — which silently succeed today via direct API calls — will start
returning errors. **Before mounting any of these**, verify for every track with an active/current
term that the relevant window documents actually exist with sane dates; otherwise enforcement locks
out flows that work today. Same caution applies to adding `requireApplicationWindow` to the primary
`POST /api/applications` route (`applications.ts` — it's currently mounted only on the secondary
`applicationPhase.ts` routes: `:193,206,256,385,524`).

**Tasks — grade_release removal:**
- Remove `'grade_release'` from the `windowType` enum in `apps/api/src/models/Window.ts:5,19-23`.
- Migration: delete existing `{windowType: 'grade_release'}` documents from the `Window` collection
  before/alongside the enum change (enum removal doesn't invalidate reads of existing docs, only
  `.save()` — stale rows must be explicitly cleaned up, not left to error later).
- Remove the grade-release step from the three admin config surfaces:
  `SemesterPlanWizardPage.tsx:369` — its step list is built as
  `track → proposal → application → per-DOM-component → grade-release → preview`
  (`:55-80`); removing the step shifts step indices — check any resume/step-persistence logic
  that references indices rather than step keys.
  `IndividualWindowWizardPage.tsx:429,567`.
  `WindowForm.tsx:168`.
- Remove `grade_release` from `StudentDashboard.tsx`'s `TrackWindow['windowType']` union
  (`:26-31`) and `WINDOW_TYPE_LABEL` (`:61-67`).
- **Do not touch**: `control.ts:253-320` (`POST /control/grades/release` /
  `/control/grades/release-final`), `GradeReleaseSection.tsx`, `useGradeRelease` — this is the real,
  functioning release mechanism and must survive unmodified.

**Tasks — external-grade leak (the actual fix):**
- `apps/api/src/services/studentEvaluationService.ts`, `getStudentOwnEvaluation` (`:292-333`):
  currently filters `kind === 'internal'` components behind `internalMarksVisibleToStudents`
  (`:292-... filter(c => visible || c.kind !== 'internal')`) but ships `totalExternal` unconditionally
  and computes combined `total`/leaks it. Change: external-kind components and `totalExternal` are
  **always** excluded from the student-facing shape (not conditional on `visible` at all); `total`/
  `finalGrade` fields either dropped from the student response or redefined to mean internal-only —
  pick one and be consistent with what the student UI actually displays.
- `apps/web/src/pages/student/AssessmentPage.tsx:295,410-417`: the faculty-comments render
  (`{(evalComponent?.comments || record.facultyComments) && (...)}`) is not gated on the `released`
  flag computed at `:295`. Gate it.
- `apps/api/src/services/submissionService.ts`, `getSubmissionsForUser` (`:119-144`): returns the
  raw Mongoose `Submission` document with `facultyGrade`, `externalGrade`, `finalGrade`,
  `facultyComments`, `externalComments` all present regardless of `isGradeReleased`. Strip
  external-related fields server-side for student-role callers (don't rely on frontend gating — the
  sibling `SubmissionPage.tsx:685-713` already gates correctly client-side, but the API itself must
  not ship the raw fields, since any direct API call bypasses UI gating entirely).

**Tasks — GD3 window-enforcement gaps (folded in):**
- Mount `requireProposalWindow` (`middleware/windowEnforcement.ts:81`) on `POST /api/v1/projects`
  (`routes/projects.ts:312-392`) — after confirming per the warning above that this won't break live
  proposal flows.
- Mount `requireSubmissionWindow`/`requireAssessmentWindow` on their respective routes similarly,
  after the same verification.
- Add an enrollment-ownership check to `POST /api/applications` (`routes/applications.ts:30-208`,
  currently trusts `req.body.trackId` unchecked at `:33/50`) — verify
  `Enrollment.findOne({userId, trackId, status:'active'})` exists before calling
  `createApplications`.

**Verification criteria:**
- `grep -ri "grade_release" apps/` returns zero hits outside this plan/status doc and git history.
- A student with published evaluations sees internal marks (if visibility toggle is on) and never
  sees any external mark, external total, or external comment — verified by inspecting the raw API
  response (`GET /student-evaluations/my`, `GET /submissions/my`), not just the rendered UI.
- The existing `POST /control/grades/release-final` flow still works end-to-end unchanged.
- A proposal/submission/assessment action attempted outside its configured window now returns a
  clear window-closed error via direct API call; the same actions inside an open window still
  succeed (regression check against the pre-existing UI flows).
- Both builds green, full test suite green.

---

## Track G — generalization / multi-tenancy (execute after Track W)

### Phase G0 — Institute model + auth-path institute resolution

**Objective:** the foundational, highest-risk phase. Introduces the `Institute` model and solves
institute resolution for a user who doesn't exist yet (Google OAuth callback, before any `User`
document is created).

**Tasks:**
- Create `Institute` model per [Target domain additions](#target-domain-additions-track-g).
- `SystemConfig` de-singleton-ization: remove `key:{enum:['system'],unique:true}`
  (`SystemConfig.ts`), add `instituteId`, unique per institute. `getSystemConfigDoc()`
  (`systemConfigService.ts:83-97`, currently `findOne({key:'system'})`) becomes
  `findOne({instituteId})`.
- Institute resolution in the auth path: `authService.ts:29-69` (`checkUserAuthorization`) and
  `auth.ts:190-260` (Google OAuth callback) currently check the single hardcoded
  `config.ADMIN_EMAIL` or an existing `User` document. Add: resolve institute by matching the
  incoming email's domain against every `Institute.emailDomains[]` (approved/active institutes
  only) *before* the existing pre-provisioning check, so the rest of the flow has an `instituteId`
  to work with.
- `User.ts:60-67`'s async email validator and `isEmailAllowed` (`systemConfigService.ts:138-150`)
  become institute-scoped (resolve institute first, then check that institute's
  `allowedEmailDomains`/`allowlistEmails`).
- SRM-AP's own data (current single tenant) gets migrated into one `Institute` row + one scoped
  `SystemConfig` doc as part of this phase's migration — SRM must keep working exactly as today
  post-migration.

**Verification criteria:**
- An SRM-AP user can still log in and onboard exactly as before, now resolving through
  `Institute`-scoped `SystemConfig`.
- A second, test institute (seed-created) with a different email domain resolves independently — no
  cross-contamination of `allowedEmailDomains`/branding between the two.
- Advisor sign-off obtained before execution (schema change, per CLAUDE.md model usage policy) and
  before marking `DONE`.

---

### Phase G1 — Scoping infrastructure (denormalization + shared frontend context)

**Objective:** make every other institute-aware surface in this plan buildable without re-deriving
scoping logic per phase.

**Tasks:**
- Add `instituteId` to `User`, `Project`, `Application`, `Group`, `MeetingLog`, `AuditLog`
  (populate via a migration script from each doc's institute-scoped `Term`/`TermTrack` chain, then
  denormalize going forward at write time).
- Compound-unique index migrations: `Term{instituteId,academicYear,name}` (was
  `{academicYear,name}` at `Term.ts:75`); `User{instituteId,studentId}` /
  `User{instituteId,facultyId}` (was global sparse-unique at `User.ts:121-132`).
- Build one shared `useInstituteScope()` frontend context/hook: returns the coordinator's/faculty's/
  student's own `instituteId` (from their session) for non-admin roles, or the admin's current
  dropdown selection (persisted, e.g. in URL query or local storage) for admin. Every G-phase below
  that needs institute scoping reads this context instead of re-implementing selection.

**Verification criteria:**
- Every listed collection carries a correct `instituteId` post-migration (spot-check against known
  SRM data).
- Duplicate `(academicYear, name)` Term creation across two different institutes now succeeds
  (previously would have collided).
- Advisor sign-off obtained before execution and before marking `DONE`.

---

### Phase G2 — Institute Enrolment admin flow

**Objective:** admin-facing page to enroll new universities onto the platform, plus the public
onboarding-request form their point of contact fills in.

**Tasks:**
- New admin page "Institute Enrolments" (route under `/admin/...`, follow existing admin page
  conventions per `App.tsx`'s route table).
- "Generate form" action creates an `Institute` row with `status:'pending'` and a unique
  unguessable token; produces a shareable link `.../institute-onboarding/:token`.
- Public form (no auth) collects: institution name, short name, website, primary email domain(s),
  expected student count, expected faculty count, point-of-contact name/email/phone, student
  registration-number format (prefix chars if any, digit count, full example), faculty ID format
  (same), optional logo upload, timezone.
- Cloudflare Turnstile on this form (GD11) — build behind a feature check, no-op without site/secret
  keys configured (same log-only-until-credentials pattern as GD2).
- Submission flips the row to a "received" state, visible on the admin page with Approve/Reject
  actions. Approve → `status:'active'`, provisions the scoped `SystemConfig` doc (G0). Reject →
  `status:'rejected'` with a reason, link deactivates.

**Verification criteria:**
- A submitted form produces a review-able row on the admin page with every collected field visible.
- Approve makes the institute immediately usable (login-capable for its domain) via G0's resolution
  path; reject leaves it fully inert.
- Turnstile blocks a scripted submission attempt (or is verifiably no-op'd if keys aren't yet
  configured — confirm which state is live before calling this phase done).

---

### Phase G3 — Generalized user onboarding

**Objective:** replace the hardcoded `"AP" + 11 digits` student format with each institute's
configured format from G2, and add the currently-missing server-side validation.

**Tasks:**
- `apps/web/src/components/modals/UserOnboardingModal.tsx:215` (regex `/^\d{11}$/` with hardcoded
  `"AP"` prefix decoration at `:632` and concatenation at `:302`): replace with a regex derived from
  the resolved `Institute.studentIdFormat`/`facultyIdFormat` (fetched via the institute already
  resolved at login per G0). Faculty ID currently has **no format validation at all**
  (`:220`, non-empty check only) — apply the institute's `facultyIdFormat` the same way.
- Add server-side validation: `apps/api/src/models/User.ts:121-132` (`studentId`/`facultyId`,
  currently uniqueness-only, no regex) and `routes/users.ts:169-170` (PATCH profile handler, currently
  trims only) both need to validate against the resolved institute's format — this is currently
  enforced nowhere server-side, a direct API call bypasses it entirely today.
- Cloudflare Turnstile on this form (GD11), same pattern as G2.

**Verification criteria:**
- SRM-AP institute continues to enforce `"AP" + 11 digits` for students via its configured format
  (not a hardcoded literal anymore — prove this by confirming the literal string `"AP"` no longer
  appears in `UserOnboardingModal.tsx`).
- A second test institute with a different format (e.g. no prefix, 8 digits) enforces its own format
  correctly, client- and server-side.
- A crafted API call with a malformed ID is rejected server-side (previously would have succeeded).

---

### Phase G4 — Term Plan institute picker

**Objective:** Term Plan's first view lists approved institutes; selecting one scopes all
subsequent term/track management to it.

**Tasks:**
- `apps/web/src/pages/admin/TermPlan/` — new landing view listing active institutes (reuse
  `useInstituteScope()` from G1); selecting one enters the existing term/track UI, now filtered by
  `instituteId` (G1's `Term.instituteId`).
- Backend: `terms.ts` routes gain `instituteId` scoping (from the admin's selection, passed
  explicitly since admin isn't tied to one institute).

**Verification criteria:**
- Two institutes can each have a term named "2026-27 Odd Semester" without collision (proves G1's
  compound index works end-to-end through this UI).
- Selecting institute A never surfaces institute B's terms/tracks.

---

### Phase G5 — Eligibility Upload institute selector

**Objective:** per the corrected premise above, this page is already generalized — it needs an
institute selector and the institute-specific ID regex from G3, not a redesign.

**Tasks:**
- Add an institute-selection step (or dropdown) to `EligibilityUpload.tsx`'s existing 4-step wizard,
  using `useInstituteScope()`.
- Swap the generic domain-only validation (`:193-200`) for validation against the selected
  institute's `studentIdFormat`/`facultyIdFormat` (G3) in addition to the existing domain check.
- `eligibility.ts` routes gain `instituteId` scoping so uploaded rosters create `Enrollment`s scoped
  correctly.

**Verification criteria:**
- Uploading a roster for institute A with institute A's correct ID format succeeds; the same file
  uploaded under institute B (wrong format) is rejected with a clear format error.

---

### Phase G6 — Admin home: cross-institute fleet view

**Objective:** new view, not an unhardcoding (per corrected premise). Admin needs visibility across
all institutes; coordinator home needs no change.

**Tasks:**
- New stats/section on `AdminDashboard.tsx` (or a dedicated sub-page if the content doesn't fit a
  home page — use judgment): institute count by status, aggregate user counts, per-institute
  activity snapshot (active terms, recent signups), growth over time if data supports it.
- Decide presentation (cards vs. table vs. small charts) against D9's responsive card/table patterns.

**Verification criteria:**
- With 2+ seeded institutes, the admin home page shows distinguishable per-institute figures, not a
  single merged number.

---

### Phase G7 — Feedback page institute filter

**Objective:** one more filter into the existing pattern (per corrected premise).

**Tasks:**
- Add an "Institute" filter to `FeedbackPage.tsx`'s existing filter set (`:250-300` desktop,
  `:319-367` mobile sheet), following the same `<Select>`/sheet pattern as Type/Status/Version/Sort.
- Backend feedback list route gains `instituteId` filtering (feedback submissions need `instituteId`
  captured at submission time — check whether the `Feedback` model already carries enough to derive
  it, or needs the field added).

**Verification criteria:**
- Filtering by institute A shows only institute A's feedback submissions; badge count and active-
  filter UI behave consistently with the existing filters.

---

### Phase G8 — Control Panel institute scoping

**Objective:** coordinator's Control Panel auto-scopes to their own institute (mostly free once G1
lands); admin's use of the same shared `ControlPanel` component (`coordinator/ControlPanel.tsx` —
confirmed to be a one-line re-export, both roles hit the exact same implementation at
`/control/*` and `/admin/control/*`) gets an institute-picker wrapper.

**Tasks:**
- Coordinator: `ControlPanel` reads `useInstituteScope()`, which resolves to the coordinator's own
  `User.instituteId` automatically — verify no coordinator-facing UI needs an explicit picker.
- Admin: wrap `ControlPanel` with an institute-picker (same UX pattern as G4), passing the selection
  down through `useInstituteScope()`'s admin branch.
- Every backend route the panel calls gains `instituteId` scoping.

**Verification criteria:**
- Coordinator for institute A never sees or can act on institute B's control-panel data (even via
  direct API manipulation of route params).
- Admin can switch between institutes and see each one's control panel independently.

---

### Phase G9 — Notification Rules institute scoping

**Objective:** per GD1, institute-level only.

**Tasks:**
- `NotificationChannelsPage.tsx` (currently a single global per-template channel matrix sourced from
  `GET /admin/notification-channels`) gains an institute selector; the matrix becomes per-institute.
- `SystemConfig.notificationChannels` (already institute-scoped once G0 lands, since `SystemConfig`
  itself becomes per-institute) — this phase is mostly wiring the existing per-institute config
  through to this specific page's UI once G0 is done, not new backend design.

**Verification criteria:**
- Institute A and institute B can have different channel matrices for the same template key
  (e.g. `application.accepted`) without collision.

---

### Phase G10 — Master Control institute filter + Add User

**Objective:** replace global search with an institute filter (GD8); add bulk user creation (GD9).

**Tasks:**
- Remove the global search `<Input>` (`MasterControlPage.tsx:401-433`) and its search-overlay mode
  (`:492-560`).
- Add an institute filter dropdown at the same header location, default `All`. Wire into all six
  tab modules (`UserManagementModule.tsx` and its siblings under
  `apps/web/src/components/admin/master-control/`) — each needs `instituteId` filtering added to
  its query, including the Audit tab (relies on G1's `AuditLog.instituteId`).
- Add an "Add User" button to `UserManagementModule.tsx` (currently has none — per-row actions only
  are Manage Role/Copy Email/Delete User, `:350-362,422-446`) opening a drawer: single user, or up
  to 5 at once; fields: institute, role (student/faculty/view-only), track (if student). Wire to the
  existing `POST /admin/users/add` (`admin.ts:421-505` — built, unused from the UI today) per GD9;
  extend it for bulk (≤5) if it's currently single-only.

**Verification criteria:**
- Selecting institute A filters every one of the six tabs to institute A's data only; `All` shows
  the unfiltered union (admin-only capability). ~~Applies to all six tabs~~ — as implemented, the
  Groups tab has no cheap unfiltered-union source (its track list comes from `/view-only/overview`,
  which resolves a single active term) and instead requires an institute to be explicitly selected;
  see `GENERALIZATION_STATUS.md`'s G10 entry for the full rationale. The other five tabs meet this
  criterion as written.
- Add User creates 1 and creates 5 users correctly scoped to the selected institute/role/track;
  a 6th entry is rejected client-side with a clear cap message.

---

### Phase G11 — View-only dashboard redesign

**Objective:** per GD10, a dedicated multi-page section instead of one crammed home page.

**Tasks:**
- Break `ViewOnlyDashboard.tsx` (currently 96 lines: 5 stat cards + an embedded `AnalyticsPage`) into
  separate pages: overview/stats, student performance, faculty performance, mark distribution/
  graphs — scoped to the view-only user's own institute (no picker; this role belongs to exactly one
  institute).
- Keep the existing server-side write-blocking (`viewOnlyGuard.test.ts`'s allowlist, per-router role
  blocks in `googleCalendar.ts`/`notifications.ts` per D11) — this phase is presentation only, don't
  weaken the read-only enforcement.

**Verification criteria:**
- Every new page renders real institute-scoped data, non-editable (no write affordances anywhere),
  responsive per D9.

---

### Phase G12 — Cloudflare Turnstile rollout confirmation

**Objective:** G2 and G3 already build Turnstile in behind a feature flag (GD11) — this phase is
the credential handoff + go-live, kept separate since it depends on the owner providing keys.

**Tasks:**
- Owner supplies Turnstile site key + secret key (same-day from Cloudflare dashboard).
- Wire real keys into both forms built in G2/G3; confirm the log-only/no-op fallback path is removed
  or clearly dev-only.

**Verification criteria:**
- A scripted/automated submission to either form is blocked by Turnstile in production.

---

### Phase G13 — SMS OTP mandatory mobile verification (MSG91)

**Objective:** per GD2, mandatory mobile verification in onboarding via MSG91's SMS API, built
provider-agnostic and log-only until a real DLT-approved template lands.

**Superseded 2026-08-09:** originally specified WhatsApp OTP via Meta's Cloud API. Replaced before
Meta's business-number verification completed — the owner instead created an MSG91 account and
obtained an auth key. The provider-agnostic architecture (local code generation/hashing/verification
in `mobileOtpService.ts`/`institutePocOtpService.ts`, only the delivery adapter swapped) carried over
unchanged; see the amendment in `GENERALIZATION_STATUS.md`'s G13 entry for what actually shipped.

**Tasks:**
- Owner starts MSG91 SMS OTP template creation + DLT approval **independently of this phase's
  execution order** (the approval clock is long — don't block starting it on reaching G13).
- Build a provider-agnostic SMS OTP interface (mirrors `EmailAdapter`/D17's pattern): send-OTP,
  verify-OTP, log-only driver active without credentials. Uses MSG91's Flow (templated-SMS) API, not
  its purpose-built OTP API — the OTP API tracks pending-OTP state server-side and can reject a
  resend while one is still valid, which conflicts with this app's own local "resend replaces"
  semantics; the Flow API is a pure transport, with code generation/verification staying local.
- Add a mandatory mobile-verification step to `UserOnboardingModal.tsx`'s flow — user cannot
  complete onboarding without a verified number once this step is live; while credentials are
  absent, decide explicitly whether this phase ships with the step disabled (recommended) or in a
  visibly-dummy state — do not silently let onboarding proceed as if verified.

**Verification criteria:**
- With log-only driver: OTP "sends" (logged, not delivered), verification flow completable in a
  dev/staging mode explicitly marked as such.
- Once a real MSG91 auth key + DLT-approved template are supplied (outside this plan's scope to
  obtain): a real OTP arrives via SMS and gates onboarding completion.

---

### Phase G14 — DNS TXT domain-ownership verification (admin-toggled, per link)

**Objective:** per GD12, an optional but rock-solid check that whoever submits an institute
enrollment request actually has institutional authority over the domain(s) they claim — not just an
inbox at that domain. The owner controls whether a given enrollment link requires it, so early/
low-volume onboarding (manual vetting) stays low-friction while later, higher-volume onboarding can
require it without a code change.

**Tasks:**
- `Institute` model: add `requireDnsVerification: boolean` (default `false`, set at generate-link
  time — not editable after generation, since the token/challenge is generated alongside it),
  `dnsVerificationToken?: string` (random, generated only when `requireDnsVerification` is true),
  `dnsVerifiedAt?: Date`, and per-domain verification state (a domain added to `emailDomains` on
  submission needs its own pass/fail — a POC submitting 3 domains and only proving 1 should not
  silently trust the other 2).
- G2's "Generate Link" modal (`InstituteEnrolmentsPage.tsx`) gains a toggle: "Require DNS TXT
  verification for this institute". Persist the owner's last-used choice as the next link's default
  (most owners will either always want it on or always off within a given growth phase, not flip
  per-link) — a per-session/localStorage default, not a hardcoded one.
- Public onboarding page (`InstituteOnboardingPage.tsx`): once `requireDnsVerification` is true and
  the form is submitted, show the DNS challenge for each submitted domain (`_colabhub-verify.<domain>
  TXT <token>`) and a "Verify now" action that re-checks. Domains that already passed stay passed
  across repeated checks; unverified ones block progress.
- New route `POST /institutes/onboarding/:token/verify-dns` (public, token-scoped, rate-limited —
  this triggers real DNS lookups from an unauthenticated endpoint): resolves each unverified domain's
  TXT record via Node's built-in `dns.resolveTxt` (no third-party service, no cost), compares against
  `dnsVerificationToken`, updates per-domain state, sets `dnsVerifiedAt` once every domain passes.
- `POST /institutes/admin/:id/approve`: when `requireDnsVerification` is true, refuse
  (`400 DNS_VERIFICATION_REQUIRED`) unless `dnsVerifiedAt` is set and covers every domain currently on
  the institute — the server check is the actual boundary; the admin UI additionally disables the
  Approve button as a convenience (same pattern as the grade-release eligibility gate, GD4 addendum).
- Admin's institute list/details view (`InstituteEnrolmentsPage.tsx`) shows DNS verification status
  per institute: not required / pending / verified, with per-domain detail in the Details modal.

**Verification criteria:**
- A link generated with the toggle off behaves exactly as G2 shipped it — no DNS step anywhere.
- A link generated with the toggle on: Approve is refused server-side (not just UI-hidden) with an
  unverified domain, even via a direct API call; after the TXT record is actually published on a
  real throwaway domain and `verify-dns` is called, `dnsVerifiedAt` is set and Approve succeeds.
- A domain that never gets its TXT record added stays permanently unapprovable through this route
  (no silent timeout-based bypass).
