# SRM Project Portal — Production Refactor Master Plan

**Created:** 2026-07-13 · **Owner:** Poojan Patel · **Executor:** Claude Code (phase-by-phase)

This is the contract for the full refactor that takes the portal from a hardcoded SRM test build to a
configurable, auditable, production-ready product deployable per-university (single-tenant), serving
~10k users at SRM first.

---

## How to execute this plan (protocol)

1. The user triggers work with **"execute phase N"** (or similar).
2. Before touching phase N, **verify phase N−1** using [PHASE_STATUS.md](PHASE_STATUS.md):
   its row must be `DONE` with a commit hash and evidence notes. Spot-check 2–3 evidence claims
   (e.g., a named file exists, a named test passes). Do **not** re-audit the whole codebase.
3. Execute phase N per its task list below. The plan is the *what*; the executor decides the *how*
   at execution time against the then-current code.
4. On completion, run the phase's **Verification criteria**, then update PHASE_STATUS.md:
   status `DONE`, date, commit hash, and 3–8 bullet evidence lines. That row is the trace for step 2.
5. Every phase must leave `pnpm` builds green: web `vite build` + api `tsc -p tsconfig.build.json`
   (note: web `build` script does NOT type-check; run `build:check` where it exists).

---

## Locked product decisions (from Q&A, 2026-07-13 — do not re-ask)

| # | Decision |
|---|----------|
| D1 | **Single-tenant per university.** One deployment = one institution. All institution specifics live in admin-editable config, zero hardcoding. SRM is the first tenant. |
| D2 | **Wipe test data.** No migration of existing documents. Fresh schemas + seed script. Seed `krish_nariya@srmap.edu.in` as admin. Allow `patelpoojan308@gmail.com` to log in as admin via an explicit email-allowlist exception (bypasses domain rule). |
| D3 | **Term plan = term + N project-type tracks**, each track with its own DOM, rubrics, group rules, application limits, templates. Which tracks run in a given term is purely admin's choice (IDP+UROP together is normal at SRM; no hardcoded combination constraints). Eligibility upload maps students → track. |
| D4 | **DOM locks at creation.** Once a track's DOM is finalized, nobody edits it (not even admin) — grade integrity. Changing it means archiving the track and creating a new one (admin-visible destructive path, audited). |
| D5 | **DOM defines internal cycles + optional external.** Admin sets number/names/marks (conducted + converted weights) of internal components (e.g., CLA-1/2/3) and whether an external component exists, with the internal/external split. |
| D6 | **Carry-forward flow:** student leader requests → receiving faculty approves → happens at application time in the new term, pre-filling group + project, skipping the marketplace. Same faculty by default; faculty decline drops the group into the normal application flow. Carries group + project only (no marks, submissions, external assignments). |
| D7 | **Carry-forward is NOT restricted to adjacent terms.** Source = any past completed project of the requesting students (IDP in sem 3 → UROP in sem 7 is valid). Ineligible/departed members are dropped; vacancies fill via the normal join-a-group flow. |
| D8 | **External panels: 3 faculty, 3 individual marks, auto-averaged.** Each panelist enters marks on their own dashboard; entries sync in near-realtime across panelist dashboards. |
| D9 | **Panel-eligible department(s) = admin config**, default "same department as the project" (SRM will set CSE). |
| D10 | **Coordinator scope: global across tracks by default**, with an admin option to tie a coordinator to a specific project type. |
| D11 | **View-only role (deans/HODs): institute-wide visibility**, one shared dashboard design, zero write ability. Provisioned via a new category in eligibility upload. |
| D12 | **Google Calendar via per-user OAuth consent** (no Workspace service account for now). |
| D13 | **True LaTeX under the hood** for MoM + report pipelines. Students receive BOTH the generated PDF and the `.tex` file (SRM verifies authentic LaTeX use). Requires a server-side TeX runtime (Docker + tectonic/texlive). |
| D14 | **Project ID = admin-defined token pattern**, default `{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}` → e.g. `CAPSTONE_2022_20125_1`. SEQ = nth group joining that faculty for that type in that term. |
| D15 | **JWT secret rotation is Phase 0** (signed prod JWTs were committed in `apps/api/tokens.txt`; never rotated). |
| D16 | **Infra purchases deferred** until Phase 9 (load-testing start, ~3–4 weeks pre-rollout): Render Standard, Atlas M10, Vercel Pro, Supabase Pro, Resend (~$150/mo). Build everything on free tier. |
| D17 | **Resend email**: build the notification service abstraction early (log-only mode); wire real credentials when provided. All features add their email hooks as they're built. |

---

## Target domain architecture

New/changed MongoDB collections (Mongoose). Names are canonical for all phases.

**New:**
- `SystemConfig` — singleton. Institute name/branding, `allowedEmailDomains[]`, `allowlistEmails[]`
  (D2), default min-char limits, project-ID pattern default, feature toggles.
- `ProjectType` — admin-managed list (`code`, `label`, `active`). "IDP/UROP/CAPSTONE" become rows,
  not enums.
- `Term` — `academicYear` ("2026-27"), `name` ("Odd Semester"), `sequence`, `startDate`, `endDate`,
  `status: draft | active | archived`. Archiving a term = the "make legacy" reset; all historical
  data stays queryable forever (admin browses past terms).
- `TermTrack` — the heart of configurability. One per (term × project type):
  - `termId`, `projectTypeId`, `validity` dates
  - **DOM**: `components[{ key, name, kind: internal|external, conductedMarks, convertedWeight, order, rubricUrl/rubricText }]`, `gradingMode: internal-only | internal+external`, split percentages
  - **Group rules**: `allowSolo`, `minSize`, `maxSize`, `maxGroupsPerFaculty`, `maxApplicationsPerStudent`
  - **Visibility**: `internalMarksVisibleToStudents`
  - **Validation**: per-field min/max char limits (proposal desc, MoM fields, report fields…)
  - **Templates**: MoM `.tex` template + field spec; report `.tex` template + field spec
  - **Panel config**: eligible departments (D9)
  - `projectIdPattern` (D14)
  - `domLocked: true` from finalization (D4)
- `Enrollment` — `(userId, termId, trackId)` + status. Replaces role-encoded project types and the
  single-slot `User.currentGroupId/assignedProjectId/assignedFacultyId` fields. A student's groups,
  projects, marks resolve per-term through Enrollment → Group/Project. This is what makes history
  future-proof and carry-forward possible.
- `AuditLog` — `actor`, `action`, `entity`, `entityId`, `before/after` diff, `termId`, `requestId`,
  `ip`, timestamp. Append-only, indexed for the master-control viewer.
- `Panel`, `PanelAssignment`, `ExternalMark` — external evaluation engine (Phase 6).
- `CarryForwardRequest` — Phase 7.
- `Notification` + email outbox — Phase 0 skeleton, fully wired Phase 8.
- `MeetingAvailability`, `RescheduleRequest`, internal-meeting support — Phase 4.

**Changed:**
- `User` — role becomes `student | faculty | admin | view-only` (+ `isCoordinator`,
  `coordinatorProjectTypeId?` per D10). Remove `currentGroupId/assignedProjectId/assignedFacultyId`
  (Enrollment owns this). Email validator reads `SystemConfig` (domains + allowlist). Add faculty
  `cabinLocation`. Keep `designation`/`dateOfJoining` (panel seniority ordering needs them).
- `Group`, `Project`, `Window`, `Submission`, `GroupSubmission`, `StudentEvaluation`, `Assessment`,
  `MeetingLog`, `Application` — all gain `termId` + `trackId`; all hardcoded
  `'IDP'|'UROP'|'CAPSTONE'` and `'CLA-1'|'CLA-2'|'CLA-3'|'External'` enums replaced by
  `projectTypeId` / DOM `componentKey` references. (~173 occurrences across 31 files as of
  2026-07-13 — grep `CLA-1|'External'` to find stragglers.)
- `Window` — `assessmentType` → `componentKey` into the track's DOM; windows are created per-track
  from the DOM, so wizards render N component windows dynamically instead of hardcoded CLA-1/2/3.

---

## Phases

### Phase 0 — Foundation & safety net
**Objective:** stop the bleeding, scaffold the machinery every later phase relies on.
- Rotate JWT secret(s); delete `apps/api/tokens.txt` if still present; invalidate old refresh tokens (D15).
- Input hardening (user item 1): global express body-size limits; zod/maxlength caps on every
  free-text field (project desc, MoM, remarks…); reject oversized payloads with clear errors.
  Server-side always; client mirrors limits with live counters.
- `SystemConfig` model + admin API (read/update) — even if the admin UI comes in P1/P2.
- Notification service skeleton: `Notification` model, email adapter interface, Resend driver behind
  `RESEND_API_KEY` (log-only when absent), template registry (D17).
- AuditLog **model + write helper** (`audit(actor, action, entity, before, after)`) so every phase
  can instrument as it builds. Viewer UI comes in Phase 8.
- Test/build baseline: record current pass/fail state; fix or quarantine broken tests
  (stale ones still use a removed plain `student` role); CI-able scripts documented.
- Seed script v1: wipes DB, seeds `krish_nariya@srmap.edu.in` (admin) + allowlist entry for
  `patelpoojan308@gmail.com` (admin) (D2).

**Verify:** builds green; oversized-payload request rejected with 4xx; audit helper writes a
document; seed script produces a working admin login; `tokens.txt` gone and old JWTs rejected.

### Phase 1 — Core domain remodel (the big one)
**Objective:** time, configurability, and roles become first-class. Everything later depends on this.
- Create `ProjectType`, `Term`, `TermTrack` (full DOM + rules as specified above), `Enrollment`.
- User role migration: `student`/`faculty`/`admin`/`view-only`; coordinator flag + optional
  project-type tie (D10); configurable email domain/allowlist validation (D2); `cabinLocation` field.
- Re-key domain models with `termId`/`trackId`; remove ALL project-type and assessment-name enums
  (the 31-file sweep). Compatibility shims are forbidden — clean cut, DB is being wiped (D2).
- Eligibility upload rework: rows map users → (term, track) Enrollments; new `view-only` category (D11).
- Admin **Term Plan flow (API-first)**: create term → add tracks → define DOM/rules → finalize
  (locks DOM, D4). Full admin UI wizard lands in Phase 2.
- Project ID generator service implementing token patterns (D14) — used from Phase 3 onward when
  groups get accepted; format configurable per track.
- Seed script v2: sample term + IDP/UROP/Capstone tracks with SRM's classic DOM (CLA-1/2/3 +
  External) as *data*, proving the old hardcoded world is reproducible via config.

**Verify:** grep for `'CLA-1'`/`'CAPSTONE'` enums in `apps/api/src` returns only seed-data/labels;
API can create+finalize a term plan; finalized DOM rejects edits; a seeded student's track resolves
via Enrollment, not role; both builds + tests green.

### Phase 2 — Config-driven windows, wizards & term lifecycle
**Objective:** coordinator/admin tooling reads the DOM instead of hardcoding it.
- Rewrite Semester Plan Wizard + Individual Window Wizard
  ([SemesterPlanWizardPage.tsx](../../apps/web/src/pages/coordinator/ControlPanel/SemesterPlanWizardPage.tsx) is the worst offender):
  steps, window slots, and names render from the selected track's DOM components dynamically.
- Admin Term Plan UI (the P1 flow as a polished wizard): term → tracks → DOM builder (add/name/order
  components, marks, weights, internal/external, split) → group rules → visibility toggles →
  min-char limits → validity → review → finalize-and-lock.
- Term lifecycle UI: activate, archive ("move to legacy"); **past-term browser** for admin —
  read-only view of any archived term's tracks, groups, projects, marks (future-proof history).
- Window enforcement middleware reads DOM components; grade-release windows per component.
- MoM/report `.tex` template upload + field-spec editor stubs on the track config (used P4/P5).

**Verify:** create a 2-internal-component track (no external) via UI → wizards show exactly 2
assessment windows and no external step; archive a term → data visible read-only in past-term
browser; active-term flows unaffected.

### Phase 3 — Application phase overhaul
**Objective:** the full marketplace + group-formation redesign (items 2–6, 8, 9).
- **Split flow (item 8):** choose solo/group → (group) formation → then meetings + applications
  unlock. Choice is locked; "restart application" hard-deletes progress with a strong warning;
  everything audited.
- Application-phase **meeting requests** to faculty (students request slots, faculty confirms) —
  reuses P4 meeting primitives where sensible; if P4 hasn't run, build the minimal request/confirm
  core here and P4 extends it.
- **Marketplace UI (item 5):** student side — faculty-wise browsing, live vacancy counts, search /
  sort / filter (department, research area, availability). Faculty side — application triage with
  search/sort/filter, applicant profiles, group compositions. No more serial scrolling.
- Form dedup (item 2): any data already on the user/profile is prefilled read-only in application
  forms — single source of truth.
- Team-member names visible to all applicants' members (item 3, partially shipped — verify + finish).
- Member-initiated revoke (item 4), with consent semantics (leader vs member) defined at build time.
- **Acceptance cascade (item 6):** faculty accepts group X on project Y → all other applications on
  Y auto-revoked (notify + audit) → those students regain application quota. Quota
  (`maxApplicationsPerStudent`) is track config.
- **Vacancy & merge logic (item 6):** apply-to-accepted-project while under capacity; faculty
  merge-incoming-group (≤ maxSize enforced); faculty cherry-pick individual students into their
  projects; faculty → coordinator/admin **group-size extension request** (per-project override,
  audited, rules follow the new limit). Student-initiated joins: solo→solo (forms group),
  student→group vacancy, group→solo, group→group — one consistent join/merge engine handles all,
  with leader/faculty consent rules per case.
- Accepted view (item 9): application card becomes a full project view (title, desc, faculty,
  teammates, project ID); rejected clutter hidden.
- Project ID assignment fires on acceptance (P1 generator).

**Verify:** end-to-end walkthrough with seeded users covering: solo apply, group form→apply,
reject→re-apply within quota, accept→cascade revoke, merge under cap, merge blocked over cap,
extension request→approve→merge succeeds, each producing correct audit rows + notifications.

### Phase 4 — Meetings & MoM system
**Objective:** items 10–12, 18, 26–28.
- Faculty-controlled lifecycle (item 27): only faculty edits/cancels before start; audited.
- **Faculty marks attendance** on ending a meeting — faculty hits "End meeting" → attendance form
  (mandatory); leader submits MoM only, never attendance (item 12).
- Student **reschedule requests** with reason + proposed slot; scheduled time stands unless faculty
  approves (item 10).
- **Internal student-only meetings** (item 11): schedule among group members, no MoM/attendance,
  distinct UI treatment.
- Faculty `cabinLocation`: onboarding field + editable from faculty meetings page; visible to
  students in meetings, application phase, and home page (item 18).
- **Google Calendar per-user OAuth** (item 26, D12): connect flow, event create/update/delete on
  schedule/reschedule/cancel, graceful no-consent degradation.
- **LaTeX MoM pipeline (item 28, D13):** stand up the TeX compile service (Docker + tectonic;
  local fallback documented) — *shared infra also used by P5*. Admin's track-level MoM `.tex`
  template + field spec → leader fills a friendly form (attendance auto-injected, read-only) →
  live preview → compile → PDF. Faculty approval flow with **digital signature** attachment before
  final approve → signed PDF + `.tex` returned to the group's records. LaTeX injection hardening
  mandatory (escape all user input; shell-escape off).

**Verify:** meeting E2E: schedule (calendar event appears for consented user) → reschedule request
→ approve → end meeting → faculty attendance form → leader MoM form → PDF preview → faculty signs
→ signed PDF + .tex downloadable by group. Internal meeting shows no MoM/attendance surfaces.

### Phase 5 — Submissions & grading, DOM-driven
**Objective:** items 13–17, 21–25, 29.
- Student submission page driven by DOM components; header shows group code/members, not leader
  (item 13); student remarks field per submission (item 14).
- Current/past submissions always visible regardless of window state (item 15).
- Internal grades visible iff track's visibility toggle says so (item 16).
- Post-assessment "past assessments" views redesigned for both roles (item 17).
- Grading UX: inline invalid-input tooltips from DOM ranges/regex (item 21); **absent flag** →
  auto-0 + persisted reason for admin (item 22); assessment-type label beside "Internal Grading"
  title, same size/font (item 23); fix expand-collapse click-through on GitHub/report buttons (item 24).
- DOM + rubrics viewer: faculty (during grading) and students (home page, from day one of term)
  (item 25).
- **LaTeX report pipeline (item 29):** admin's report `.tex` template + field spec (with per-field
  char limits from track config) → student form → compiled polished PDF + `.tex`, both stored with
  the submission. Reuses P4 compile service.

**Verify:** with a custom seeded DOM (e.g., 2 internals named "Review-1/Review-2" + external),
grading UI/windows/student views all render the custom names; absent flag produces 0 + stored
reason; report form compiles to PDF + .tex attached to submission; visibility toggle flips student
grade view live.

### Phase 6 — External evaluation engine
**Objective:** item 31, replacing the current faulty external logic entirely.
- Delete/retire current external-evaluator logic (`isExternalEvaluator`, `externalEvaluatorId` path).
- **Panel formation:** faculty of the track's eligible departments (D9), ordered by designation
  rank then `dateOfJoining` seniority → split into 3 equal tiers → panel = one from each tier
  (1st, 51st, 101st pattern).
- **Auto-assignment:** groups/solos distributed equally + randomly across panels, hard constraint:
  a panelist never evaluates their own supervised group. Date/slot (forenoon/afternoon) scheduling
  at ~20 min per group.
- Faculty notification shows panel + date + slot only — no student list, no exact times.
- Coordinator/admin manual swap/modify tooling (unavailability, absence). Post-publish edits:
  **admin only**, reflected live on dashboards; all audited.
- **Publish to students:** assigned externals + date/time appear on student home pages only after
  coordinator/admin publishes.
- **Marks:** each of the 3 panelists enters independently on their own dashboard, near-realtime
  sync between panelist views, auto-average → external DOM component (D8).
- Exports of full panel/assignment lists for coordinator/admin (feeds P8 export framework or ships
  a CSV here).

**Verify:** seed ~30 faculty + ~40 groups → formation produces correct tier-based panels; no
self-evaluation conflict exists (assert programmatically); 3 marks average correctly into the
external component; pre-publish students see nothing, post-publish they see their panel/date/time;
admin-only post-publish edit enforced.

### Phase 7 — Carry-forward + project continuity
**Objective:** the UROP→Capstone (etc.) continuation feature (D6, D7).
- `CarryForwardRequest` model + flow: at new-term application time, leader sees "continue a past
  project" listing completed projects from **any** past term (D7) → picks target track → request →
  receiving faculty approves/declines → on approve: new-term Group + Project instantiated
  pre-linked (same faculty default), skipping the marketplace; on decline: normal application flow.
- Carries: project (title/desc/lineage link), group structure. Excludes: marks, submissions,
  external assignments (D6). Ineligible members auto-dropped; vacancies fillable via P3 join flows.
- Project lineage chain (IDP → UROP → Capstone) visible on project views and admin dashboards.
- Counts against faculty's `maxGroupsPerFaculty` for the new track; edge cases (faculty left,
  project-type mismatch, quota full) surfaced with clear errors.

**Verify:** archive term A with a completed project → in active term B, leader carries it forward
→ faculty approves → group+project live in B with lineage link, zero marks/submissions copied;
decline path lands the group in the normal marketplace; audit rows exist for every step.

### Phase 8 — Audit UI, analytics, exports, view-only, notifications
**Objective:** items 32, 33, exports, performance dashboards, full email wiring.
- **Audit coverage sweep (item 33):** every mutating route writes AuditLog (P0 helper); add a
  middleware/plugin safety net for stragglers. Master Control audit viewer: filter by
  actor/entity/action/term/date, diff display, pagination.
- **Admin analytics:** per-student & per-faculty performance (meetings scheduled, MoM submitted,
  offline meetings, grading progress); mark distributions — histogram + Gaussian overlay per
  component/track/faculty to show grading nature; term-over-term comparisons using archived terms.
- **Export framework (admin + coordinator):** column-picker driven by the track's DOM (name, reg
  no, email, \<component 1..N\>, total — names as configured), CSV + XLSX; also panels export (P6),
  groups/projects rosters.
- **View-only role (item 32, D11):** institute-wide read-only dashboard — projects, groups, grades,
  windows, evaluation progress, the analytics graphs. Route guards enforce zero writes. Provisioned
  via eligibility-upload category (P1 groundwork).
- **Notifications complete (D17):** wire Resend credentials; email + in-app coverage for every
  event hook accumulated in P3–P7 (application status, meeting changes, MoM approval, publish
  events, carry-forward decisions…); user notification preferences; university-email targeting.

**Verify:** random mutating endpoints all produce audit rows with correct diffs; export of a
custom-DOM track yields correctly-named columns in CSV and XLSX; view-only user can see everything
and write nothing (verified against guarded endpoints); one real email delivered end-to-end via
Resend (or log-only proof if credentials still pending).

### Phase 9 — UX polish & production hardening
**Objective:** items 7, 19, 20, 34, empty states, Apple-fast UX, 10k-user readiness, paid infra.
- **State layer:** TanStack Query across the app — cache, prefetch on hover/route-intent, optimistic
  updates with rollback, skeletons replace spinners everywhere, instant (<100ms) interaction feedback.
- **Session & form safety (item 7):** background refresh must never clobber in-progress form input
  (draft persistence / refresh suppression while dirty); inactivity handling with re-auth that
  preserves unsaved work; token refresh invisible to the user.
- **Home page rebuilds:** student (item 19 — group after formation, faculty + cabin after
  assignment, project + project ID after acceptance, DOM/rubrics link, timeline) and faculty
  (item 20 — supervised groups, pending applications/MoMs/grading, panel duties, meetings).
- **Consistent empty-state system:** one shared component (icon + message + action), replacing all
  inconsistent ad-hoc cards.
- General UI/UX pass (item 34) across the redesigned surfaces.
- **Hardening:** load test at realistic 10k-user peaks (window-deadline bursts) with k6/artillery;
  index audit vs. real query shapes; rate limits tuned; error monitoring (e.g., Sentry) both apps;
  DB backup/restore runbook; uptime monitoring.
- **Paid infra migration (D16):** Render Standard, Atlas M10, Vercel Pro, Supabase Pro, Resend paid
  — migrate, re-run load tests on production infra, cutover checklist, rollback plan.

**Verify:** load-test report meeting agreed thresholds (p95 latency under deadline-burst scenario);
form survives a background refresh + inactivity cycle without data loss; Lighthouse/UX spot checks;
monitoring dashboards live; production deployment serving on paid tier.

---

## Standing rules for every phase

- **No hardcoded institution specifics.** New code reads `SystemConfig`/`TermTrack`. "SRM",
  "@srmap.edu.in", "CLA", "UROP" etc. may appear only in seed data and display copy sourced from config.
- **Audit every mutation** using the P0 helper as features are built — Phase 8 only sweeps stragglers.
- **Notify via the P0 service interface** (log-only until credentials) — never ad-hoc email code.
- **Server-side validation is the source of truth**; client mirrors for UX. All free-text fields
  capped; min-char rules come from track config.
- **UX defaults:** optimistic UI, skeletons not spinners, prefetch likely-next data, local/query
  cache for instant reopen (fully systematized in P9, applied opportunistically from P3).
- Update [PHASE_STATUS.md](PHASE_STATUS.md) at phase end — it is the inter-session trace.

## Known issues

- **HeroUI/Tailwind peer-dependency warning:** HeroUI currently declares a peer requirement of `tailwindcss >=4.0.0`, while this repository intentionally remains on Tailwind CSS `3.4.19`. pnpm reports this as an unmet peer-dependency warning during install. It is not a hard install or build failure: the clean frozen install completed successfully, and the API, web, and shared UI workspace builds all completed successfully with Tailwind 3.4.19. Tailwind 4 migration is intentionally deferred to a separate review.
