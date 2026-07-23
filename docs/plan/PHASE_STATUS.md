# Phase Status — execution trace

Companion to [MASTER_PLAN.md](MASTER_PLAN.md). **This file is the source of truth for what has
been executed.** Before executing phase N, confirm phase N−1 is `DONE` here and spot-check 2–3 of
its evidence bullets — then proceed without re-auditing the codebase.

Update protocol (at the end of each phase): set status `DONE`, fill date + commit hash, and append
an evidence section below with 3–8 concrete, checkable claims (files created, tests passing,
behaviors demonstrated).

| Phase | Title | Status | Completed | Commit |
|-------|-------|--------|-----------|--------|
| P0 | Foundation & safety net | DONE | 2026-07-13 | e6e9d53 |
| P1 | Core domain remodel | DONE | 2026-07-13 | 2af79b4 |
| P2 | Config-driven windows, wizards & term lifecycle | DONE | 2026-07-14 | 2ebddf6 |
| P3 | Application phase overhaul | DONE | 2026-07-14 | d88a649 |
| P4 | Meetings & MoM system | DONE | 2026-07-14 | 0dcb651 |
| P5 | Submissions & grading, DOM-driven | DONE | 2026-07-14 | 8b4fe9e |
| P5R | LaTeX removal & manual-upload MoM/reports (D20) | DONE | 2026-07-15 | 7fadb60 |
| P5L | Legal pages, OAuth production prep & dynamic dates (D21) | DONE | 2026-07-15 | 7fadb60 |
| P6 | External evaluation engine | DONE | 2026-07-15 | fa0e778 |
| P7 | Carry-forward + project continuity | DONE | 2026-07-15 | 9665955 |
| P8 | Audit UI, analytics, exports, view-only, notifications | DONE | 2026-07-16 | 29e6efc |
| P9A | UX polish (D26) — decomposed into 9A.1–9A.8, see [P9A_PLAN.md](P9A_PLAN.md) | DONE | 2026-07-16 | 433b175 |
| P9A.1 | State-layer foundation (TanStack Query core) | DONE | 2026-07-16 | 804a7b5 |
| P9A.2 | Session & form safety (item 7) | DONE | 2026-07-16 | fddb022 |
| P9A.3 | Shared UI kit: empty states, shadcn convergence, responsive shell | DONE | 2026-07-16 | acb2687 |
| P9A.4 | Student home rebuild (item 19) | DONE | 2026-07-16 | 06762fc |
| P9A.5 | Faculty home rebuild (item 20) | DONE | 2026-07-16 | b17e35f |
| P9A.6 | Surface sweep I: student + faculty + shared pages | DONE | 2026-07-16 | 29a36c8 |
| P9A.7 | Surface sweep II: coordinator + admin + view-only pages | DONE | 2026-07-16 | f838106 |
| P9A.8 | Final polish + phase-level verification (item 34) | DONE | 2026-07-16 | 433b175 |
| P9B.1 | Code hardening + R2 storage cutover, no paid infra (D27) | DONE | 2026-07-19 | b72d91c |
| QA gate | Manual full-feature test + bug-fix follow-ups, owner sign-off (D26, moved after 9B.1 by D27) | NOT STARTED | — | — |
| P9B.2 | Load tests, Redis shared rate limiting, paid infra migration (D27) | NOT STARTED | — | — |
| P10 | Cryptographic MoM signatures (D28) | DONE (uncommitted) | 2026-07-20 | pending commit |

---

## Evidence log

*(Appended per phase on completion — newest at the bottom.)*

### P0 — Foundation & safety net (2026-07-13)

Details in [P0_NOTES.md](P0_NOTES.md). Evidence:

- **JWT rotation (D15):** new secrets in local `apps/api/.env`; `tokens.txt` absent from the tree;
  live check: token signed with the old secret → `401 INVALID_TOKEN` on `/api/v1/auth/me`, token
  signed with the new secret → `200`. Token-minting tooling deleted
  (`apps/api/scripts/generate-tokens.js`, `apps/web/src/utils/mockAuth.ts` + authStore mock path).
  ⚠️ Render env vars still need manual rotation (runbook in P0_NOTES §1).
- **Input hardening:** live checks — 30 000-char field → `400 PAYLOAD_FIELD_TOO_LARGE`
  (`src/middleware/payloadGuard.ts`), 2 MB JSON body → `413 PAYLOAD_TOO_LARGE`; global JSON limit
  now 1 MB (8 MB on `/api/v1/eligibility`); feedback routes zod-capped; feedback widget mirrors
  caps with live counters.
- **SystemConfig:** model + cached service (`services/systemConfigService.ts`) +
  `GET/PUT /api/v1/admin/system-config` (admin-only, audited); email domain/allowlist checks in
  Google auth and the User model now read it (D2). Live `GET` returned the seeded config.
- **AuditLog:** model + never-throwing `audit()` helper (`services/auditService.ts`); seed run
  wrote a `seed.run` row (verified in DB); covered by tests.
- **Notification skeleton (D17):** `Notification` model, `EmailAdapter` interface with Resend
  driver behind `RESEND_API_KEY` (log-only when absent — verified), template registry with
  HTML-escaping.
- **Seed v1 (D2):** `pnpm --filter @srm-portal/api seed --yes` wiped the DB and created
  SystemConfig + admins `krish_nariya@srmap.edu.in` and allowlisted `patelpoojan308@gmail.com`;
  seeded admin authenticated `200` on `/auth/me` with role `admin`.
- **Tests/builds:** baseline was 66 failed / 92 passed (12 of 15 suites) and web `build:check`
  red; now API `tsc` green, web `build:check` green, tests **46/46 passed** — 12 pre-refactor
  suites quarantined in `jest.config.js` (rewrite in P1), new `__tests__/p0/foundation.test.ts`
  covers the P0 machinery.

### P1 — Core domain remodel (2026-07-13)

Evidence:

- **New models** exist and are exported from `apps/api/src/models/index.ts`: `ProjectType.ts`,
  `Term.ts`, `TermTrack.ts` (full DOM: components with key/name/kind/conductedMarks/
  convertedWeight/order/rubrics, gradingMode + splits, group rules, visibility, field limits,
  MoM/report template stubs, panel config, `projectIdPattern`, `domLocked`), `Enrollment.ts`
  (unique `(userId, termId, trackId)` with per-track groupId/projectId/facultyId slots).
- **Role migration:** `User.role` enum is `student|faculty|admin|view-only`;
  `coordinatorProjectTypeId` (D10) and `cabinLocation` added; `currentGroupId`/
  `assignedProjectId`/`assignedFacultyId` removed — `users/dashboard-data` and grading flows
  resolve through Enrollment. Auth/JWT/RBAC role unions rebuilt (`EffectiveRole` in
  `services/authService.ts`); all `.endsWith('-student')` checks gone.
- **Enum sweep:** `grep "CLA-1|CAPSTONE" apps/api/src` returns only seed data
  (`scripts/seed.ts`), test fixtures and explanatory comments — zero schema enums or logic
  branches. Windows/submissions/evaluations key on `trackId` + DOM `componentKey`;
  `studentEvaluationService.ts` rewritten DOM-driven (conversion =
  `conduct × convertedWeight / conductedMarks`, verified: 15/20 CLA-1 → 7.5). Legacy
  external-evaluator management endpoints deleted from `routes/control.ts` (P6 rebuilds panels).
- **Term Plan API (D3/D4):** `/api/v1/terms` (+ `/tracks`, `/project-types`) — live check:
  seeded UROP track has `status=finalized domLocked=true`; a direct `save()` on its DOM was
  rejected with "Track DOM is locked (D4)" and the DB value stayed unchanged; jest also covers
  service + model-level rejection, empty-DOM finalize refusal, and the archive escape hatch.
- **Eligibility rework (D2/D11):** `uploadStudentEligibility(emails, termId, trackId)` creates
  `student` users + Enrollments idempotently (live run: 1 success/1 enrolled; re-upload creates
  0 duplicates in jest); new `/eligibility/view-only/upload` provisions the D11 role; domain
  checks read SystemConfig (`isEmailAllowed`), no hardcoded `@srmap.edu.in` outside seed data.
- **Enrollment resolution:** live check — seeded student's track resolved via
  `getActiveEnrollments()` → `UROP (term 2026-27)`, with `User.role === 'student'`.
- **Project ID generator (D14):** `services/projectIdService.ts` — live run produced
  `UROP_2022_20125_1`, `UROP_2022_20125_2` from the track pattern; atomic per-(track, faculty)
  SEQ via counter upsert; unknown tokens rejected (jest).
- **Seed v2:** `pnpm --filter @srm-portal/api seed --yes` wiped the DB and created SystemConfig,
  2 admins, IDP/UROP/CAPSTONE ProjectType rows, active term "2026-27 Odd Semester", and three
  finalized tracks carrying the classic DOM (CLA-1 20→10, CLA-2 30→15, CLA-3 50→25,
  External 100→50, 50/50 split) as pure config data.
- **Tests/builds:** 12 stale pre-refactor suites deleted (quarantine list removed from
  `jest.config.js`); new `__tests__/p1/domainRemodel.test.ts` (17 tests) covers the term-plan
  flow, D4 lock, enrollment mapping, D14 generator, DOM scoring and track-rule groups.
  API `tsc` green, web `build:check` green, tests **46/46 passed**.
- ⚠️ Web UI note: coordinator wizards and student pages still speak the old projectType
  dialect at runtime — they compile but are rewritten against tracks in P2/P3/P5 per plan.

### P2 — Config-driven windows, wizards & term lifecycle (2026-07-14)

Evidence:

- **Coordinator wizards now DOM-driven:** `SemesterPlanWizardPage.tsx` and
  `IndividualWindowWizardPage.tsx` (previously the plan's named "worst offender") no longer
  contain any `CLA-1/2/3/External` or `IDP/UROP/CAPSTONE` literals — confirmed by
  `grep "CLA-1|CLA-2|CLA-3|'IDP'|'UROP'|'CAPSTONE'|AssessmentType" apps/web/src/pages/coordinator/ControlPanel`
  returning only explanatory comments plus the still-quarantined (Phase 6) `ExternalEvaluators/`
  tab. `SemesterPlanWizardPage`'s step list is built by `buildSteps(track.dom.components)`
  (`SemesterPlanWizardPage.tsx:55-80`): track → proposal → application → one step per DOM
  component sorted by `order` → grade-release → preview — a 2-internal-component track produces
  exactly 2 component steps and no external step, satisfying the phase's own verification
  scenario directly from the code path (confirmed by reading, not a live browser click-through —
  no browser-automation tool is available in this environment; substantiated instead by the new
  `__tests__/p2/windowsAndTemplates.test.ts` service-level test using the identical DOM shape).
  This whole surface (`types/index.ts`, `hooks/*`, `utils/windowValidation.ts` +
  `windowHelpers.ts`, all `WindowManagement`/`Modals` components, `ControlPanelHome.tsx`,
  `GradeReleaseSection.tsx`) was **broken against the live P1 backend before this phase** — it
  posted `{projectType, assessmentType}`, the backend only accepts `{trackId, componentKey}` —
  and is now wired to the real `trackId`/`componentKey` contract end-to-end, including
  `useGradeRelease.releaseGrades` finally sending the `trackId` the backend always expected.
- **New `hooks/useTermTracks.ts`:** fetches the active term's *finalized* tracks + project-type
  labels — the shared data source both wizards and `ManageWindowsPage`/`WindowsList` pick a
  track from (`TrackOption[]`, replacing the hardcoded `['IDP','UROP','CAPSTONE']` grouping).
- **Admin Term Plan UI built from scratch** at `apps/web/src/pages/admin/TermPlan/` (zero prior
  UI existed — confirmed by the P1 evidence log and by `termPlanService.ts`'s own comment "the
  admin UI wizard lands in P2"): term list with create/activate/archive
  (`TermListPage.tsx`), a track wizard (`TrackWizardPage.tsx` +
  `components/wizard/{DomStep,GroupRulesStep,VisibilityStep,FieldLimitsStep,TemplatesStep,
  PanelConfigStep,ProjectIdPatternStep,ReviewStep}.tsx`) that auto-saves each step via
  `PATCH /terms/tracks/:trackId`, client-side mirrors every server DOM invariant (unique
  component keys, internal-external split summing to 100, external-component/mode coupling,
  minSize≤maxSize — `DomStep.tsx:70-79`), and blocks/confirms the irreversible
  `POST /tracks/:trackId/finalize` (D4) with the DOM builder going read-only afterward
  (`ReviewStep.tsx`, `TrackWizardPage.tsx`'s `domReadOnly` computation). Past-term browser
  (`ArchiveBrowserPage.tsx` + `ArchiveTermDetailPage.tsx`) lists archived terms and renders each
  track's full config read-only, scoped to term+track (Group/Project/marks-by-term isn't wired
  until Enrollment-based P3 flows exist, per plan). Routed at `/dashboard/admin/terms/*`
  (`App.tsx`) with a new sidebar entry (`utils/constants.ts`, `components/layout/Sidebar.tsx`).
- **MoM/report template stub (item 5):** backend gap fixed first — `templates` was already on
  `TrackInput`/the Mongoose service layer but the route's zod schema (`.strict()`) silently
  rejected it; added `templatesInputSchema` to `trackInputSchemaWithTemplates` in
  `apps/api/src/routes/terms.ts` and a new `POST /terms/tracks/:trackId/templates/:kind/upload`
  (multer memory + `StorageService`, `.tex`-only, 5MB cap, admin-only, audited) — verified
  editable both pre- and post-finalize by `__tests__/p2/windowsAndTemplates.test.ts` (templates
  are not in the D4-frozen path). `TemplatesStep.tsx` uploads the file and edits the
  `fields[]` spec array for `mom`/`report` independently.
- **Window enforcement middleware:** audited, found already DOM-driven from P1
  (`middleware/windowEnforcement.ts`, `routes/windows.ts`, `routes/control.ts` all key off
  `trackId`/`componentKey` with zero enum literals) — no backend change needed here beyond the
  templates gap above.
- **Tests/builds:** API `tsc -p apps/api/tsconfig.build.json` green; web
  `pnpm --filter web build:check` (real tsc + vite build, not just `build`) green; API tests
  **50/50 passed** (46 pre-existing + 4 new in `__tests__/p2/windowsAndTemplates.test.ts`
  covering the 2-internal-no-external scenario, template persistence pre/post-finalize, and
  term-archive cascade readability for the past-term browser's data path).
- ⚠️ Not verified via live browser click-through — no browser-automation tool is available in
  this session. Verified instead via: full TypeScript compilation across both apps, the existing
  + new automated test suites, and direct reading of the dynamic step-generation code paths
  against the exact phase verification scenario. Flagging per this repo's standing instruction
  to say so explicitly rather than claim a UI check that wasn't actually done.

### P3 — Application phase overhaul (2026-07-14)

Evidence (every claim below is asserted by `apps/api/src/__tests__/p3/applicationPhase.test.ts`
— 14 tests, part of the **64/64-green** API suite — unless noted as a code-path reference):

- **Split flow (item 8):** `Enrollment.applicationPath` (`solo|group`) + `pathChosenAt`; choosing
  twice → `PATH_ALREADY_CHOSEN` (409); `restartApplicationPhase`
  (`services/applicationPhaseService.ts`) hard-deletes progress — leader restart dissolves the
  whole group (members' enrollments detached, `group.dissolved` notifications, jest-verified),
  blocked with `ALREADY_ASSIGNED` once a project is assigned; route requires the literal body
  `confirm: "RESTART"` and the UI shows a typed danger modal. Audited as
  `application-phase.restart(.dissolve-group)`.
- **Quota & re-apply:** `maxApplicationsPerStudent` now caps *concurrent pending* applications
  (`createApplications` counts existing pending; 3rd concurrent app on a quota of 2 rejected);
  faculty rejection frees the slot and re-apply succeeds — the phase's reject→re-apply scenario,
  jest-verified with notification + audit rows.
- **Acceptance cascade + D14 (items 6, 9):** `acceptApplication` now (a) releases the winner's
  other pending apps, (b) releases every competing pending app on the project (status
  `released`, `metadata.cascade='project-assigned'`, per-app `application.release.cascade`
  audit row + `application.released` notification, quota slot regained — rival re-applied to 2
  projects in jest), and (c) replaces the interim listing ID with the D14 pattern ID — live
  assert: `UROP_2022_<facultyId>_1` on the Project document. Batch year resolves generically
  (first `20\d\d` in reg-no/email, `resolveBatchYear`), no institution format hardcoded.
- **Join/merge engine (item 6):** one consent-driven `JoinRequest` model + service
  (`services/joinRequestService.ts`) covering team-up (solo+solo forms a group; both
  enrollments flip to `group` path — the sanctioned lock transition), join-group,
  invite-student, merge-group and faculty-pick (cherry-pick; picking into a solo-assigned
  project forms a group led by the assignee — jest-verified with dual consent). Merge under cap
  succeeds + source group dissolves; merge over cap → `GROUP_FULL` at creation *and* re-checked
  at execution. Faculty consent auto-added whenever the target group holds an accepted project.
- **Extension requests:** `GroupSizeExtensionRequest` + `Group.maxSizeOverride`;
  jest runs the full phase scenario — join blocked at cap 3 → faculty requests 4 →
  admin approves → override written → previously blocked join succeeds with leader+faculty
  consents, joiner's enrollment inherits project/faculty. Coordinator UI at
  `/dashboard/control/extensions` (`ExtensionApprovalsPage.tsx` + landing card).
- **Meeting requests (P4 core):** `MeetingRequest` model (1–3 future slots) + student create /
  faculty confirm-slot-or-decline; past slots rejected (`SLOT_IN_PAST`); both directions
  notified + audited (jest). Student UI in the workspace Meetings tab; faculty inbox tab in the
  triage page.
- **Marketplace (item 5):** `services/marketplaceService.ts` — faculty-wise grouping with live
  vacancy counts (per-faculty `maxGroupsPerFaculty` slots; per-assigned-project member
  vacancies honoring `maxSizeOverride`), `q`/department/researchArea/availability/sort params;
  jest asserts slot math (`{max:5, accepted:1, remaining:4}`, member `2/3 · 1 vacancy`) and the
  `open`/`vacancy` filters. Research areas moved off the hardcoded route list into
  `SystemConfig.researchAreas` (D1) — route + project creation validate against config; seed
  writes the catalogue.
- **Member-initiated revoke (item 4):** any group member revokes a pending group application —
  jest has the non-leader revoke succeeding with `application.revoked` notifications to the
  others and the actor captured in the `application.revoke` audit row.
- **Frontend rewrite:** legacy 2931-line `ApplicationPage.tsx` (still keyed on the removed
  `idp-student` roles → dead against the P1+ backend) replaced by
  `apps/web/src/pages/student/application/` (12 files: path choice → group formation →
  marketplace/applications/group/meetings workspace, prefilled read-only profile fields per
  item 2, roster visible to all members per item 3, accepted full project view per item 9);
  faculty page replaced by `apps/web/src/pages/faculty/applications/` (triage filters, group
  compositions, cascade-aware accept dialog, cherry-pick, extension panel, meeting inbox).
  Route-facing export names kept stable for `App.tsx`.
- **Builds/tests:** API `tsc -p tsconfig.build.json` green; web `pnpm --filter web build:check`
  (tsc + vite) green; API jest **64/64** (50 pre-existing + 14 new P3).
- ⚠️ Same caveat as P2: no browser-automation tool in this session, so the E2E walkthrough is
  service-level (jest, real in-memory Mongo) plus compile-level verification of the UI — not a
  clicked-through browser session.

### P4 — Meetings & MoM system (2026-07-14)

Evidence (every claim below is asserted by `apps/api/src/__tests__/p4/meetings.test.ts` — 10 tests,
part of the **74/74-green** API suite — unless noted as a code-path reference):

- **Faculty-controlled lifecycle (item 27):** `services/meetingService.ts` — `editMeeting`/
  `cancelMeeting` reject non-owners (`NOT_AUTHORIZED`) and reject once the meeting has left
  `scheduled` (`NOT_EDITABLE`); jest verifies both the happy path and both rejections, plus that
  cancel deletes any synced calendar events. Internal meetings (item 11) use the same gate but
  scope ownership to the student who created them, since there is no faculty on that meeting type
  (`MeetingLog.facultyId` is now optional, enforced type-conditionally by a new pre-save hook).
- **Attendance split from MoM (item 12):** new `POST /meetings/:id/end` (faculty-only,
  `endMeetingWithAttendance`) requires attendance covering every original attendee
  (`INCOMPLETE_ATTENDANCE` otherwise) and is the only path that sets `attendees`/
  `attendanceMarkedBy`/`attendanceMarkedAt` — jest asserts a student calling it gets
  `NOT_AUTHORIZED`. The old `POST /meetings/:id/log` (which let the leader edit attendance
  alongside minutes) is gone; MoM submission (`submitMom`) never touches `attendees`. Status
  machine cleaned up: `scheduled → ended → mom-submitted → approved`, with
  `rejected → mom-submitted` on resubmit and `scheduled → cancelled` — replacing the old
  `MeetingLog.status` overload where `'completed'` ambiguously meant both "ended" and "MoM
  submitted, pending review" (`routes/control.ts`'s meeting-completion-rate stat updated for the
  new enum as a straggler fix).
- **Reschedule requests (item 10):** new `RescheduleRequest` model + `requestReschedule`/
  `respondReschedule` — jest verifies the meeting's `meetingDate` is untouched both while a
  request is pending and after a decline, and only moves on `approved`; a second pending request
  is blocked (`REQUEST_PENDING`) and past/expired slots are rejected.
- **Internal student-only meetings (item 11):** `MeetingLog.type: 'supervisor' | 'internal'`;
  `scheduleInternalMeeting` requires no faculty; jest asserts `endMeetingWithAttendance` and
  `getMomContext` both reject internal meetings with `NOT_SUPERVISOR_MEETING` — no MoM/attendance
  surface exists for this type, confirmed at the service layer (not just hidden in the UI).
- **Faculty `cabinLocation` UI (item 18):** field existed on `User` since P1 but was read-only
  everywhere; `PATCH /api/v1/users/me` now accepts it (`routes/users.ts`), wired to an editable
  control on `FacultyMeetingsPage.tsx` and an optional field in `UserOnboardingModal.tsx`
  (explicitly not part of the onboarding "locked after submission" set — editable anytime after).
- **Google Calendar per-user OAuth (item 26, D12):** `services/googleCalendarService.ts` —
  separate consent flow from the login OAuth in `googleAuth.ts` (distinct scope
  `calendar.events`, `prompt=consent` to guarantee a refresh token, HMAC-signed `state` for
  CSRF/integrity, double-checked against the authenticated caller at exchange time). Follows this
  repo's existing login-callback shape (`AuthCallbackPage.tsx` pattern): Google redirects the
  *frontend* (`CalendarCallbackPage.tsx` at `/dashboard/settings/calendar/callback`), which calls
  the new authenticated `POST /api/v1/google-calendar/exchange` — not a backend redirect handler.
  Tokens encrypted at rest (`utils/crypto.ts`, AES-256-GCM keyed off `JWT_SECRET`, no new required
  env var). Event create/update/delete (`createEventForParticipants` etc.) are wired into
  schedule/edit/cancel/reschedule-approve and are entirely best-effort — `googleapis` (already an
  unused dependency since P0/P1) is now used; no connected-token doc means a silent no-op, and API
  failures are caught and logged, never surfaced to the meeting flow. New `SettingsPage.tsx`
  (`/dashboard/settings`) exposes connect/disconnect + status.
- **LaTeX MoM pipeline (item 28, D13):** `services/texCompileService.ts` — `escapeLatex` (single-
  pass character-class escape; a chained-`.replace()` version was caught and fixed during test
  writing because it re-escaped its own inserted braces, verified via a live pdflatex compile),
  `renderTemplate` (`{{field}}` mail-merge), `compileLatex` (execFile, `shell:false`, no
  `-shell-escape`, `tectonic` primary / `pdflatex` fallback — confirmed on this machine via a
  smoke test and exercised for real in every jest MoM test, ~1–4s per real compile). Full pipeline:
  admin's `.tex` template + field spec (P2 stub) → `GET /meetings/:id/mom` (leader-only, gated on
  attendance being marked) → `POST .../mom/preview` (live PDF preview, no persistence) →
  `POST .../mom/submit` (validates required/min/max chars from the field spec, uploads PDF+tex to
  Supabase `mom_documents`, sets `momFields`/`momPdfUrl`/`momTexUrl`) →
  `POST .../mom/approve` (faculty; reject requires feedback and allows resubmission; approve
  recompiles with the faculty's stored signature image embedded via `\includegraphics` — tested
  with a real embedded PNG — or a typed "Digitally approved by..." fallback when no signature is
  on file, producing `momSignedPdfUrl`/`momSignedTexUrl`). Injection hardening verified with a
  live pdflatex compile of a field containing `\end{document}`, `\input{...}`, `%`, `&`, `#`, `$`
  — the escaped output compiles cleanly rather than corrupting the document. `POST
  /users/me/signature` (faculty, PNG/JPEG, 2MB cap) lets faculty upload their signature once,
  surfaced on the new Settings page. `apps/api/Dockerfile` adds `tectonic` for production; **not
  switched on** — `render.yaml` documents that the live Render service still deploys via the Node
  buildpack (`env: node`) and needs a deliberate, separately-verified switch to `env: docker`
  before the compile pipeline works in production (it silently falls back to nothing and fails at
  runtime today, same as it would have with no engine at all — this is a known, documented gap,
  not a regression).
- **MeetingRequest → MeetingLog bridge:** `meetingRequestService.respondMeetingRequest` now calls
  `createMeetingFromConfirmedRequest` on confirmation, resolving a project from the request, its
  group, or the student's approved application; jest covers both the successful bridge
  (`resultingMeetingId` set, `MeetingLog.meetingRequestId` back-reference) and the case where no
  project can yet be resolved (request made before assignment) — confirms without throwing and
  leaves `resultingMeetingId` unset.
- **Dead code removed:** the unused parallel `/api/v1/meeting-logs` route + `meetingLogService.ts`
  (confirmed via repo-wide grep to have zero frontend callers before deletion, per this phase's
  own research) are deleted rather than left alongside the rewritten `meetings.ts`.
- **Frontend:** `apps/web/src/pages/student/MeetingsPage.tsx` and
  `.../faculty/MeetingsPage.tsx` rewritten against the new endpoints/status machine (internal
  meetings section, reschedule dialog, template-driven MoM form with live preview, faculty
  attendance modal, edit/cancel, MoM review/approve with signature). Two pre-existing grading
  views (`AssessmentPage.tsx`, `AssessmentsPage.tsx`) had a one-line status-filter fix for the
  `'completed'` → `'ended'/'mom-submitted'` rename (their own status checks, not otherwise part of
  this phase's scope).
- **Builds/tests:** API `tsc -p tsconfig.build.json` green; web `pnpm --filter web build:check`
  (real tsc + vite build) green; API jest **74/74** (64 pre-existing + 10 new P4, including two
  real LaTeX compiles per full-cycle test).
- ⚠️ No browser-automation tool in this session (same caveat as P2/P3) — verified via full
  TypeScript compilation of both apps, the automated test suite (including live `pdflatex`
  compiles, not mocked), and direct reading of the route/service code against the phase's own
  verification scenario. The Google Calendar OAuth flow specifically could **not** be exercised
  live (needs real Google Cloud Console credentials + a browser) — verified by code review only;
  flagging this explicitly since it's the piece with the least test coverage in this phase.
- ⚠️ Known gap carried forward: the production Supabase project referenced in `apps/api/.env`
  (`dozoduzjinggmduldtpc.supabase.co`) did not resolve via DNS from this session's environment
  (NXDOMAIN, while `supabase.co` itself and other hosts resolved fine) — file uploads (MoM PDFs,
  templates, signatures) could not be live-tested against real storage; P4's tests mock
  `StorageService` for this reason. Worth the user confirming this project is still the intended
  one before relying on uploads in production.

**Addendum (2026-07-23, D29) — meeting negotiation, calendar architecture, mandatory Calendar
onboarding.** Ad-hoc follow-up work on top of the already-DONE P3/P4 (not a phase re-execution),
prompted by real usage bugs. Evidence: `apps/api/src/__tests__/p4/meetings.test.ts` (11 tests, 3
new) + `apps/api/src/__tests__/p3/applicationPhase.test.ts`, full API suite **174/174 green**, both
`tsc` builds and `vite build` green.
- **MeetingRequest negotiation extended:** faculty responding to a request can now accept a slot
  as-is (optionally overriding mode/link/location), or counter-propose a different time — either
  requiring the student's explicit accept (new `status: 'counter-proposed'`, `POST
  /meeting-requests/:id/respond-counter`) or scheduling it immediately. `MeetingRequest` gained
  `mode`/`meetUrl`/`location` (student's initial preference) and `counterSlot`/`counterMode`/
  `counterMeetUrl`/`counterLocation`/`counterNote`. `MeetingLog` gained `purpose` (copied from the
  source request, or collected directly on faculty's own direct-schedule path) so a meeting card
  can always show "why" regardless of which path created it.
- **Two real bugs fixed:** (1) `scheduleInternalMeeting` never called `sendNotification` at all —
  internal meetings now notify every other group member. (2) The "wrong time on the scheduler's own
  calendar" bug was traced to `googleCalendarService.ts` creating **N independent per-participant
  events with no explicit `timeZone`** — each Google account rendered the same correct UTC instant
  using its own display-timezone setting. Fixed by moving to a single organizer-invites-attendees
  event (`createEventForOrganizer`, replacing `createEventForParticipants`) with an explicit
  `timeZone` from a new `SystemConfig.timezone` field (default `Asia/Kolkata`, admin-editable per
  D1) and `sendUpdates: 'all'` so Google emails/syncs attendees without their own OAuth connection.
- **`assertCanManage` gained a not-yet-started guard** (`MEETING_IN_PAST`) mirroring the one
  `requestReschedule` already had — faculty could previously edit/cancel a meeting after it had
  already started.
- **D29 — Google Calendar connection is now mandatory at onboarding** for every role except
  view-only (whose Calendar routes were already 403'd per D11), reversing D12's "optional, connect
  whenever" framing for those roles. `UserOnboardingModal.tsx` gained a `'calendar'` step between
  `'details'` and `'review'`; `AppLayout.tsx` gained a narrow bypass so `CalendarCallbackPage.tsx`
  can still mount and complete the OAuth token exchange while onboarding is incomplete (redirects
  back to `/dashboard`, which reopens the modal on the same step via its existing sessionStorage
  step-resume). Confirmed with the owner that all current production users are already
  Calendar-connected, so no retroactive re-lock was added for already-onboarded accounts. Privacy
  Policy §2 and Terms of Service §5 updated from "optional" to reflect the onboarding requirement;
  the `calendar.events` OAuth scope itself was reviewed and is unchanged (already minimal).
- **New notification templates** (self-registering, no extra wiring needed — the D19 admin channel
  matrix at `/admin/notification-channels` sources its list live from the template registry):
  `meeting.scheduled-internal`, `meeting.edited-internal`, `meeting-request.counter-proposed`,
  `meeting-request.counter-accepted`, `meeting-request.counter-declined`.
- **UI:** the application-phase "Meetings" sub-tab was removed from both the student
  (`ApplicationWorkspace.tsx`) and faculty (`FacultyApplicationsPage.tsx`) workspaces — meeting
  requests/status now live only on the standalone Meetings pages (already sidebar-reachable),
  which were redesigned around flat single-layer cards, human-readable timestamps, avatars, and (
  student side) a 3-state Internal/Faculty/All filter. `MeetingInbox.tsx` was deleted, its
  accept/counter-propose/decline logic absorbed into `faculty/MeetingsPage.tsx`.
- ⚠️ Not live-tested in a browser this session (no browser-automation tool available, same caveat
  as prior phases) — verified via full TypeScript compilation of both apps, `vite build`, and the
  full API jest suite. The Calendar-step onboarding redirect round-trip specifically should get a
  manual pass before relying on it in production.

### P5 — Submissions & grading, DOM-driven (2026-07-14)

Evidence (every claim below is asserted by `apps/api/src/__tests__/p5/submissionsAndGrading.test.ts`
— 6 tests, part of the **80/80-green** API suite — unless noted as a code-path reference):

- **Custom-DOM verification scenario (phase's own criteria):** a track seeded with `Review-1`
  (internal, 20→10), `Review-2` (internal, 30→15) and `Panel Review` (external, 100→50) —
  deliberately not CLA-1/2/3/External — surfaces those exact names end-to-end: jest asserts
  `getFacultyStudentEvaluations`'s `domComponents` returns `['Review-1','Review-2','Panel Review']`
  with zero CLA/External literals; both faculty/student frontend rewrites were grepped clean too
  (see below).
- **Absent flag → auto-0 + persisted reason (item 22):** `StudentEvaluation.components[]` gained
  `absent`/`absentReason` (`models/StudentEvaluation.ts`); `updateComponentScore` requires a
  non-empty reason when `absent:true` (`ABSENT_REASON_REQUIRED`-style rejection, jest-verified),
  forces `conduct`/`convert` to `0` via a model pre-save hook (belt-and-suspenders with the
  service-level force), and persists — reloaded from the DB in the same test. Un-marking absent
  and grading normally clears the reason and computes the normal DOM conversion (`18*10/20=9`).
  `PUT /student-evaluations/score` extended with Joi conditionals (`absent`, `absentReason`).
- **Internal-marks visibility toggle (item 16):** flipping `track.visibility
  .internalMarksVisibleToStudents` live-changes what `getStudentOwnEvaluation` returns — internal
  totals/components `undefined` (not `0`) when hidden, external stays visible throughout
  (jest asserts both states on the same published evaluation).
- **LaTeX report pipeline (item 29):** new `services/reportService.ts`, mirroring P4's MoM
  pattern exactly (reserved keys `studentName/groupName/projectTitle/componentName/
  submissionDate` + the track's `templates.report.fields[]`, `escapeLatex`/`renderTemplate`/
  `compileLatex` reused verbatim) — `GET /reports/context`, `POST /reports/preview` (no
  persistence), `POST /reports/submit` (compiles, uploads PDF+tex to a new `report` storage
  folder, and creates the underlying `Submission`/`GroupSubmission` directly — this *is* the
  submission act for tracks with a report template configured, mirroring how the existing raw
  upload already worked). Live-verified: required-field validation, `WINDOW_CLOSED` when no
  submission window is open, group leader-only enforcement (`NOT_GROUP_LEADER` for a non-leader
  member), and a real `\end{document}\input{/etc/passwd}...` LaTeX-injection payload compiling
  cleanly via the real pdflatex fallback (not mocked) rather than corrupting the document — same
  injection-hardening bar as P4's MoM test. `Submission`/`GroupSubmission` gained `reportTexUrl`;
  `StorageService`/`STORAGE_FOLDERS` gained a `report` folder.
- **Extracted `groupSubmissionService.ts`:** the group-submission validation/creation chain
  (DOM component check, approved-application check, duplicate check) was inline in
  `routes/groupSubmissions.ts`; extracted to a service so both the raw-upload route and the new
  report pipeline share one code path instead of duplicating it — route is now thin.
- **Real bug found and fixed (not previously part of any phase's scope):**
  `services/windowService.ts`'s function-style exports (`export const isWindowActive =
  WindowService.isWindowActive`, and 8 siblings) lost their `this` binding — any bare-imported
  call (used throughout `middleware/windowEnforcement.ts` and `routes/windows.ts`) either silently
  returned "window always closed" (methods with an internal try/catch, e.g. `isWindowActive`) or
  **threw a 500** (methods that re-throw, e.g. `getWindowsByTrack` — meaning `GET /api/v1/windows?
  trackId=` was broken in production before this fix). Reproduced with an isolated jest probe
  (bare-call vs. `WindowService.method()` call on the same seeded window), fixed by `.bind
  (WindowService)` on all 11 exports. Full 80-test suite re-run green after the fix, so this was a
  live, previously-undetected regression, not a P5-introduced one.
- **Grading UX (items 21, 23, 24, 25 — faculty):** `SoloGradingModal.tsx`/`GroupGradingModal.tsx`
  keep their existing layout but are now keyed by `componentKey` against `evaluation.components`
  instead of a hardcoded `cla1/cla2/cla3` lookup; max score and the converted-score preview come
  from `component.conductedMarks`/`convertedWeight` (DOM, not a hardcoded switch table); absent
  checkbox + required-reason field added to both, initializing correctly when reopening an
  already-absent-marked student; `AssessmentPage.tsx` (faculty) shows the DOM component's `name`
  inline next to "Internal Grading"/"External Evaluation" at matching `text-4xl font-extrabold`
  size (item 23); submission-row expand/collapse click-through on GitHub/report links fixed with
  `e.stopPropagation()` (item 24, 4 call sites); `RubricsViewer` embedded in both grading modals
  (item 25).
- **Student pages (items 13, 14, 15, 16, 17, 25, 29 — student):** `SubmissionPage.tsx` and
  `AssessmentPage.tsx` rewritten against `dashboard-data`'s populated `enrollment.trackId` (full
  DOM) instead of hardcoded CLA/IDP/UROP/CAPSTONE; new `useStudentTrackData` hook centralizes the
  fetch/merge of enrollment+track, solo/group submissions and evaluations. `ContextInfoRow`
  reworked to lead with group code + member chips, leader shown only as a small secondary tag
  (item 13). Remarks `Textarea` wired to `comments` on both the raw-upload and LaTeX paths (item
  14). A component's submission dossier renders unconditionally once it exists, independent of
  window state — window state only gates the not-yet-submitted form (item 15). `AssessmentPage`
  renders whatever the (already-filtering) backend returns, showing "hidden by faculty" instead of
  0/blank when internal totals are `undefined`, and an absent badge + reason when applicable (item
  16). History cards keyed by `component.name` (item 17). `RubricsViewer` shown ungated by
  submission/window state, "from day one of term" (item 25). `LatexReportForm` (mirroring
  `MeetingsPage.tsx`'s MoM field-form pattern) used when `GET /reports/context` succeeds, falling
  back silently to the existing raw-upload form on `REPORT_TEMPLATE_NOT_CONFIGURED` (item 29).
- **Shared frontend infra (new, used by both sides):** `types/track.ts` (DOM/TermTrack types,
  outside the coordinator-scoped module they used to live in only), `hooks/useTrackWindows.ts`
  (DOM-driven window status — the legacy `useWindowStatus`/`windowChecker`/`assessmentHelper` are
  left untouched since `faculty/ProjectsPage.tsx` and the P6-quarantined `ExternalEvaluators` tab
  still depend on them), `components/RubricsViewer.tsx`. `components/common/WindowClosedMessage.tsx`
  deleted — its only caller was the old faculty AssessmentPage, confirmed by repo-wide grep before
  removal.
- **Builds/tests:** API `tsc -p tsconfig.build.json` green; web `pnpm --filter web build:check`
  (real tsc + vite build) green; API jest **80/80** (74 pre-existing + 6 new P5).
- ⚠️ Pre-existing, unrelated flake surfaced during this session's verification runs (not caused by
  P5): `__tests__/p0/foundation.test.ts`'s "log-only mode" notification test now fails
  intermittently-turned-consistently because a real `RESEND_API_KEY` is present in this
  environment's `apps/api/.env` (added outside this session), so `sendNotification` attempts a
  live Resend call instead of staying log-only, and Resend's sandbox restriction (test accounts
  can only send to their own verified address) rejects it with a 403. Unrelated to any P5 code
  path — flagging rather than silently patching a P0-owned test.
- ⚠️ No live browser click-through this session — the user does their own manual verification
  against Render/Vercel after commits, not against a local dev server, so this was not attempted
  (unlike the compile/test-only caveats in P2–P4, this is by explicit user preference this time,
  not a tooling gap). Verified instead via: full TypeScript compilation of both apps, the
  automated test suite (including live pdflatex compiles and a live-reproduced/fixed windowService
  bug), and direct reading of both agents' full diffs against the phase's own item list.
- ⚠️ Known gap carried forward from P4: real file uploads (report PDFs to Supabase) remain
  untestable in this sandbox (DNS). The report pipeline's compile+upload call is exercised with
  `StorageService` mocked, same pattern as P4's MoM tests — not a new gap, same root cause.

### P5R — LaTeX removal & manual-upload MoM/reports (2026-07-15, D20)

Evidence (every claim below is asserted by the rewritten `__tests__/p4/meetings.test.ts` MoM
section and `__tests__/p5/submissionsAndGrading.test.ts` report section — part of the
**75/75-green** API suite — unless noted as a code-path reference):

- **TeX stack fully removed:** `services/texCompileService.ts`, `services/reportService.ts`,
  `routes/reports.ts` (+ its mount), `apps/api/Dockerfile`, and the stale D13/tectonic comment
  block in `apps/api/render.yaml` are deleted. `grep -ri "latex|tectonic" apps/` returns only one
  explanatory comment in the new `pdfStampService.ts` (what it replaces) and a `translateX` CSS
  false-positive — verified directly, not just claimed.
- **De-templated TermTrack (D4-adjacent cleanup):** `ITexTemplate`/`TexTemplateSchema`/the
  `templates` field removed from `models/TermTrack.ts`; `termPlanService.ts`'s `TrackInput` and
  `routes/terms.ts`'s zod schemas (`trackInputSchemaWithTemplates`, `texTemplateSchema`, the
  `/tracks/:trackId/templates/:kind/upload` route) removed along with the now-dead `getTrack`
  export; two template-persistence tests removed from `__tests__/p2/windowsAndTemplates.test.ts`
  (2/2 remaining P2 tests still pass). Admin Term Plan wizard's `TemplatesStep.tsx` deleted and
  unwired from `TrackWizardPage.tsx`/`ReviewStep.tsx`/`api.ts`/`useTermDetail.ts`/`types/index.ts`;
  the `TexTemplate`/`Templates` types also dropped from `apps/web/src/types/track.ts` and
  `pages/coordinator/ControlPanel/types/index.ts`.
- **Manual MoM upload + pdf-lib signature stamping (item 28):** new
  `services/pdfStampService.ts` (`pdf-lib`, new dependency) — `stampApprovalOnPdf()` **appends** a
  new final page (never overlays the student's own content) with the faculty's signature image (or
  a typed "Digitally approved by…" fallback) plus approver/date/notes; rejects encrypted PDFs via
  `PDFDocument.load`'s own throw path (no `ignoreEncryption`). `meetingService.ts`'s `submitMom`
  now takes a raw file buffer, enforces `application/pdf` + ≤10MB, uploads via `StorageService`,
  and clears any stale `momSignedPdfUrl`/`rejectionReason` on (re)submit; `approveMom` re-fetches
  the uploaded PDF, stamps it, re-uploads as `momSignedPdfUrl`. `routes/meetings.ts`:
  `POST /:id/mom/submit` is now `multer`-backed multipart (10MB limit); the `/mom/preview` route is
  gone (D20: no preview of a generated document, because nothing is generated). `MeetingLog.ts`
  replaces `momFields`/`momTexUrl`/`momSignedTexUrl` with just `momPdfUrl` + `momSignedPdfUrl`;
  `minutesOfMeeting` repurposed as an optional ≤2000-char leader summary. Full cycle jest-verified:
  leader-only upload → non-leader `NOT_GROUP_LEADER` → faculty reject requires feedback → resubmit
  → approve produces a real `pdf-lib`-stamped PDF (not mocked — the test generates its own valid
  PDF via `PDFDocument.create()` and stamps it for real, proving the pipeline actually works); a
  separate test asserts `INVALID_FILE_TYPE`/`FILE_TOO_LARGE` on bad uploads.
- **Report flow (item 29):** confirmed the pre-existing raw-upload path
  (`routes/groupSubmissions.ts` / `routes/submissions.ts` / `services/groupSubmissionService.ts` /
  `services/submissionService.ts` — multipart PDF + GitHub link + remarks, already built pre-P5)
  was functionally complete on its own; the LaTeX pipeline was a redundant parallel path. Only
  change needed: stripped `reportTexUrl` from `models/Submission.ts`/`models/GroupSubmission.ts`
  and both services. Frontend: `SubmissionPage.tsx`'s `LatexReportForm` component and all
  `/reports/*` fetch logic deleted — the raw upload form is now unconditional (previously it was
  the silent fallback when `REPORT_TEMPLATE_NOT_CONFIGURED`). jest covers PDF+remarks persistence
  on `GroupSubmission` and the duplicate-submission/unknown-component rejections via
  `GroupSubmissionService` directly.
- **Frontend MoM UI:** `pages/student/MeetingsPage.tsx`'s MoM dialog rewritten from a
  template-field form to a drag-and-drop PDF upload (`validatePDF`, 10MB) + optional summary
  textarea, submitting `FormData`; the "approved" card now links only to the signed PDF (no `.tex`
  link). `pages/faculty/MeetingsPage.tsx` needed only a one-line fix (dropped a `momSignedTexUrl`
  download button) — its "Draft MoM (unsigned)" review view already worked against `momPdfUrl`
  unchanged, since it never depended on the template/field-spec shape.
- **Storage cleanup:** `storageService.ts` / `config/supabase.ts` folder union narrowed to
  `'solo' | 'group' | 'mom' | 'signatures'` — `track-templates` (dead) and `report` (nothing
  uploads there anymore; raw uploads use the pre-existing `solo`/`group` folders) both removed.
- **Pre-existing environment flake identified, not a regression:** the full suite intermittently
  showed 3–6 unrelated-looking timeouts (including in `p3/applicationPhase.test.ts`, a file this
  phase never touched). Root-caused to the same `RESEND_API_KEY` condition P5's own evidence log
  already flagged (§ P5 caveats above) — with a real key present, `sendNotification` attempts a
  live Resend call on every meeting/notification event, and in this sandbox that now hangs rather
  than fast-failing, eating the global 30s jest timeout. Reproduced deterministically: full suite
  **6 failed / 69 passed** with the key present, **75/75 passed in 7.9s** with
  `RESEND_API_KEY=` blanked for the run — proving the P5R code itself is correct and the failures
  are 100% attributable to this pre-existing, already-documented sandbox condition, not new code.
  Not fixed (out of scope for 5R/5L; P0/D17 owns the notification service).
- **Builds:** API `tsc -p tsconfig.build.json` green; web `pnpm build:check` (tsc + vite build)
  green; API jest **75/75** (was 80/80 at end of P5; net -5 from this phase's test surgery: p2
  lost 2 template-persistence tests with no LaTeX-free replacement needed, p4's MoM section lost 3
  LaTeX-specific tests and gained 1 upload-validation test, p5's report section lost 3 LaTeX
  pipeline tests and gained 2 manual-upload tests — 80 − 2 − 2 − 1 = 75, matching the actual run).

### P5L — Legal pages, OAuth production prep & dynamic dates (2026-07-15, D21)

Evidence:

- **Public Privacy Policy + Terms of Service pages:** new `pages/legal/{PrivacyPolicyPage,
  TermsOfServicePage,LegalPageLayout,useInstituteInfo}.tsx`, routed at `/privacy` and `/terms` in
  `App.tsx` — lazy-loaded with their own `<Suspense>` boundary (they sit outside the authenticated
  `AppLayout`'s internal Suspense, since they must render logged-out). `apps/web/vercel.json`
  already carries the universal SPA rewrite (`/(.*) → /index.html`, confirmed by reading the file),
  so direct load/refresh on both routes works without any deploy-config change. Privacy content
  explicitly covers: Google login data received (name/email/avatar) and why; the Calendar scope's
  exact behavior and revocability; where data lives (Atlas + Supabase, both named); JWT/session
  handling; the email notification policy (D19-aligned — actionable/deadline events only); audit
  logging; retention; user rights + contact; all six subprocessors (Google, Vercel, Render, Atlas,
  Supabase, Resend) named individually, none omitted. ToS covers eligibility (university/allowlisted
  accounts), acceptable use, IP, grading disclaimers, termination, liability, governing law (India).
- **Institution branding sourced from config, not hardcoded (D1):** added an optional
  `supportEmail` field to `models/SystemConfig.ts` (+ email-format validation, + the admin zod
  update schema in `routes/terms.ts`'s sibling `routes/admin.ts`, + `EffectiveSystemConfig`/
  `getEffectiveSystemConfig()`), and a new unauthenticated `GET /api/v1/public/institute-info`
  (`routes/public.ts`) that returns **only** `{instituteName, instituteShortName, logoUrl,
  supportEmail}` — never `allowedEmailDomains`/`allowlistEmails`/`featureToggles`. The legal pages,
  the landing-page footer, and the login-page footer all read this via a shared
  `useInstituteInfo()` hook with a generic (non-institution-specific) fallback string if the fetch
  hasn't resolved yet or fails, so the pages still render correctly on a cold, logged-out load.
- **Wired links + consent line:** `LoginPage.tsx`'s two dead `href="#"` Privacy/Terms links
  replaced with real `<Link>`s; added a "By continuing you agree to…" consent line under the
  Google sign-in button linking both pages. `LandingPage.tsx` previously had **no footer at all**
  (confirmed by reading the full file before editing) — added one with the same links.
- **Dynamic copyright year:** `LoginPage.tsx`'s static `© 2025 SRM-AP` and the new
  `LandingPage.tsx` footer both use `new Date().getFullYear()` plus the config-sourced institute
  short name.
- **Dynamic academic-year helper (D21):** new shared `apps/web/src/utils/academicYear.ts`
  (`getAcademicYear(referenceDate?)`, Aug-Jul cycle, hyphen format matching `TermDTO.academicYear`'s
  own regex) — consolidates what were two independently-duplicated copies in `LandingPage.tsx` and
  `DashboardPage.tsx` (confirmed duplicated, byte-for-byte identical logic, before this phase).
  `DashboardPage.tsx` now fetches the active Term's real `academicYear` via `GET /terms?
  status=active` (confirmed this route requires only `authenticate`, not `authorize('admin')` — any
  signed-in role can call it) and prefers it over the helper, per the plan's "authenticated surfaces
  prefer the DB" instruction; falls back to the helper silently if no term is active or the fetch
  fails. `LandingPage.tsx` (the public/logged-out surface) uses the helper directly, per spec.
- **Boundary unit tests:** no unit-test runner existed for `apps/web` before this phase (only
  Playwright e2e) — added a minimal `vitest` setup (`vitest.config.ts`, `test` script,
  `vitest` devDependency) scoped to `src/**/*.test.ts` so it never collides with Playwright's
  e2e specs. `src/utils/academicYear.test.ts` (3 tests) covers 31 Jul → prior cycle, 1 Aug → new
  cycle, and mid-cycle January — **3/3 passing**.
- **Builds:** API `tsc -p tsconfig.build.json` green (the `supportEmail`/public-route addition is
  API-side); web `tsc --project tsconfig.build.json` + `vite build` green, including the two new
  lazy chunks (`PrivacyPolicyPage`, `TermsOfServicePage`) visible in the build output; web
  `vitest run` 3/3 green.
- **Operator checklist (Poojan; only-you steps — Google Cloud Console, cannot be automated):**
  1. Google Cloud Console → OAuth consent screen: set app name, logo, and support email (use the
     `SystemConfig.supportEmail` you configure via `PUT /admin/system-config`, or a dedicated
     Google Workspace address); homepage URL → `https://projects.srmap.poojanhp.com`.
  2. Privacy Policy URL → `https://projects.srmap.poojanhp.com/privacy`; Terms of Service URL →
     `https://projects.srmap.poojanhp.com/terms` (both live once this phase's frontend is deployed).
  3. Authorized domains: add `poojanhp.com`, verify ownership via Google Search Console if not
     already verified.
  4. Click **Publish to Production** (moves the app out of Testing mode's 100-user cap).
  5. Submit verification for the sensitive `https://www.googleapis.com/auth/calendar.events` scope:
     justify it as "creates/updates/deletes calendar events only for meetings the user schedules
     inside the portal; never reads or modifies any other event" and link the Calendar section of
     the new Privacy Policy page as supporting evidence. Expect ~1 week for Google's review.
  6. Nothing blocks on this: login (`openid email profile`) scopes are unrestricted and work
     immediately; only the Calendar **connect** flow shows Google's "unverified app" warning until
     the review completes — schedule/attendance/MoM flows are unaffected either way.
  ⚠️ Not executed as part of this session — these are Google Cloud Console actions on Poojan's own
  account/project, outside this agent's tool access.
- ⚠️ No live browser click-through this session — offered via the `run` skill and the user
  explicitly declined, preferring to verify manually. Verified instead via: full TypeScript
  compilation of both apps, `vite build`'s production output (confirms both new routes bundle and
  code-split correctly), the new `vitest` suite, and direct reading of `vercel.json`'s SPA rewrite
  rule (rather than assuming it exists).
- ⚠️ Known gap carried forward from P4/P5: real file uploads (MoM PDFs, report PDFs) remain
  untestable end-to-end in this sandbox (Supabase DNS) — same root cause, `StorageService` mocked
  in tests as before. Not a new gap.

### P6 — External evaluation engine (2026-07-15, D8/D9)

Evidence (every claim below is asserted by `apps/api/src/__tests__/p6/externalEvaluation.test.ts`
— 8 tests running the phase's own ~30-faculty/~40-unit verification scenario, part of the
**83/83-green** API suite — unless noted as a code-path reference):

- **New models** `Panel.ts` (3 members exactly, distinct faculty, tier seats 1/2/3 enforced by a
  pre-validate hook; draft→published status gates student visibility), `PanelAssignment.ts` (one
  per project per track, date + forenoon/afternoon slot + order — no exact clock times anywhere),
  `ExternalMark.ts` (unique per assignment×student×panelist×component), all exported from
  `models/index.ts`.
- **Tier-based formation (D9):** `panelService.formPanels` orders the eligible pool by designation
  rank **read from the User schema's own enum order** (no hardcoded institution list) then
  `dateOfJoining`, splits into 3 equal contiguous tiers, panel i = member i of each tier — jest
  asserts all 10 panels from a 30-faculty pool have seat 1/2/3 exactly matching pool[i]/
  pool[10+i]/pool[20+i]. `panelConfig.mode: 'custom'` uses the configured departments;
  `'same-as-project'` buckets by the supervising faculty's department and keeps panels
  departmental. <3 eligible faculty and internal-only tracks are rejected with typed errors;
  re-forming requires `force` and is blocked outright once published or marked.
- **Auto-assignment:** 38 groups + 2 solos distributed as exactly 4 units/panel (equal), random
  placement to the least-loaded conflict-free panel; the phase's hard constraint is asserted
  **programmatically** — `findSelfEvaluationConflicts(trackId)` returns `[]` (also exposed as
  `GET /panels/tracks/:id/conflicts` with a red banner in the coordinator UI). Scheduling packs
  each panel's units into date × forenoon/afternoon at ~20 min/unit (order 1–9 per 180-min slot,
  jest-verified) and refuses with `INSUFFICIENT_CAPACITY` naming the math when dates can't fit.
- **Faculty notification discipline:** `panel.duty-assigned` template carries panel number +
  date/slot schedule **only** — jest asserts 30 in-app notifications with `Panel N` present and no
  student names; the faculty duties endpoint returns schedule always but attaches group/student
  rosters only once published.
- **Marks (D8):** `PUT /panels/marks` → `enterMark` validates panelist membership, student
  membership, external-kind component and DOM range, then re-averages all marks present into the
  student's `StudentEvaluation` external component on every write (conduct = mean, convert = DOM
  formula) — jest runs 80/90/70 → conduct 80, convert 40 (100→50 weight), totalExternal 40, with
  running averages after each entry; entry pre-publish, by non-panelists, out-of-range, or on
  internal components all rejected. `getAssignmentMarks` returns all 3 panelists' marks +
  per-student averages for the near-realtime sync view (10s polling in `PanelDutiesPage`).
  The legacy path is closed: `updateComponentScore` now rejects external components for
  faculty/coordinator ("entered by evaluation panels") — admin override only; two pre-existing
  P1/P5 tests that seeded external marks as 'faculty' were updated to the admin path accordingly.
- **Publish gate + admin-only edits:** jest asserts `getStudentPanelView` is `null` pre-publish
  and returns panel number/3 panelists/date/slot post-publish; post-publish `swapPanelist`/
  `moveAssignment` reject coordinators (`ADMIN_ONLY_POST_PUBLISH`) and succeed for admin, with
  the no-self-evaluation constraint still hard on both tools even for admin
  (`SELF_EVALUATION_CONFLICT`); audit rows verified for form/auto-assign/publish/swap/move
  (`panel.*` actions), marks audited as `external-mark.enter`.
- **Exports:** `GET /panels/tracks/:id/export?kind=panels|assignments` builds CSV server-side
  (proper quoting, no new dependency) — jest checks headers and row counts; coordinator UI has
  both download buttons.
- **Legacy retirement:** `isExternalEvaluator` (User model/roleService/auth middleware/auth/users/
  admin/control routes/adminService) and `externalEvaluatorId` (Group + Submission models,
  indexes, populates, `gradeExternalSubmission`, `getExternalEvaluatorSubmissions`,
  `getExternalEvaluatorAssignmentsForFaculty` + its `/external-assignments` route,
  `assignExternalEvaluatorRole`/`removeExternalEvaluatorRole`) are deleted — repo-wide grep
  returns only explanatory comments. Frontend: the quarantined `ExternalEvaluators/` tab (5
  files), `useExternalEvaluators.ts`, faculty `ExternalEvaluatorTab.tsx` (confirmed zero callers
  before deletion) and the legacy evaluationService external methods are gone; `control/users/
  stats` now counts distinct Panel members instead of the deleted User flag.
- **Frontend (responsive per D22):** coordinator `ControlPanel/PanelsPage.tsx` (track picker
  filtered to external-DOM tracks, form/re-form with typed confirms, auto-assign date-list modal,
  publish confirm, swap/move modals, conflict banner, CSV exports) routed at `control/panels`
  replacing `external-evaluators`, with the landing card updated; faculty
  `PanelDutiesPage.tsx` at `/dashboard/faculty/panels` (+ sidebar entries for faculty and
  coordinator) with the marks sheet polling co-panelist entries every 10s; student
  `StudentPanelCard.tsx` on the home dashboard renders nothing until `/panels/my-assignment`
  returns a published assignment, then shows panelists + date + slot.
- **Builds/tests:** API `tsc -p tsconfig.build.json` green; web `pnpm --filter web build:check`
  (tsc + vite) green; API jest **83/83** (75 pre-existing + 8 new P6), run with `RESEND_API_KEY`
  blanked per the documented pre-existing sandbox condition (P5/P5R evidence) — notifications
  exercised log-only/in-app, as designed.
- ⚠️ No live browser click-through this session (per the user's preference established in P5 —
  manual verification happens against Render/Vercel after commits). Verified via full TypeScript
  compilation of both apps, the automated suite above, and direct reading of the route/service
  code against the phase's verification criteria.

### P7 — Carry-forward + project continuity (2026-07-15, D6/D7)

Evidence (every claim below is asserted by `apps/api/src/__tests__/p7/carryForward.test.ts` — 14
tests, part of the API suite — unless noted as a code-path reference). Plan was validated with the
Fable 5 advisor before implementation (three schema changes: new `CarryForwardRequest` model,
`Project.parentProjectId`, `ProjectType.order`); the advisor caught two real correctness holes in
the first draft (solo/non-leader source derivation, a duplicate-request race across former
members) that were folded into the design below before any code was written.

- **"Completed project" derivation (no dedicated status field exists anywhere in the schema —
  `Project.status` never reaches `'archived'` and `Enrollment.status:'completed'` is dead code):**
  `listEligibleSourceProjects` (`services/carryForwardService.ts`) queries `Enrollment` directly —
  `{userId, projectId: {$exists:true}, termId: {$in: archivedTermIds}}` — not `Group`, specifically
  because a solo-accepted project never gets a `Group` document (`acceptApplication`'s solo branch
  sets `assignedTo`/`Enrollment.projectId` with no group at all). jest proves this catches both a
  completed group project *and* a completed solo project, and that a project in a still-active term
  is correctly rejected (`PROJECT_NOT_COMPLETED`).
- **Any former member may request, not just the original leader (D7):** the requester becomes the
  new group's leader — jest verifies a non-leader original member successfully requests and leads
  the resulting group, covering the case where the original leader has since left/graduated.
- **New `CarryForwardRequest` model** (`models/CarryForwardRequest.ts`): `sourceProjectId/
  sourceTermId/sourceTrackId/sourceGroupId?` (group id absent for solo sources),
  `requestedById`, target `termId/trackId` (target term derived server-side from the track, never
  from the client), `facultyId` (defaulted to the source project's supervisor, not leader-chosen),
  `status: pending|approved|declined|cancelled`, a `memberSnapshot[]` eligibility snapshot (display
  data — the decision recomputes fresh), indexed for the faculty inbox, the student's own pending
  lookup, and a duplicate-source guard.
- **Duplicate guards (advisor-caught gap):** two different former members cannot both carry the
  same source project into the same target track — a second request against
  `(sourceProjectId, trackId)` while one is `pending`/`approved` is rejected `DUPLICATE_REQUEST`;
  a requester's second concurrent request on the same track is rejected `PENDING_REQUEST_EXISTS`.
  Both jest-verified.
- **Requester-eligibility race (advisor-caught gap):** if the requester commits to a path elsewhere
  on the target track while their carry-forward request is still pending, approval fails
  `REQUESTER_NO_LONGER_ELIGIBLE` instead of silently overwriting their enrollment — jest reproduces
  the race directly (mutate the enrollment mid-flight, then attempt approval).
- **Approve flow** (mirrors `applicationService.acceptApplication`'s ID-generation/group-promotion
  shape): re-validates faculty quota and project-type sequence, recomputes member eligibility fresh
  from the stored roster (not the stale request-time snapshot), generates the official D14 project
  ID via the existing `projectIdService`, creates a **new** `Project`
  (`parentProjectId: sourceProjectId`, `status:'assigned'`, capacity from the *target* track's
  rules) and a **new** `Group` (new `generateGroupCode()`, next sequential `groupNumber`,
  members = only the still-eligible subset), updates `Enrollment` for every carried member
  (`groupId/projectId/facultyId/applicationPath:'group'`) — all in one service call, all audited in
  a single `carry-forward.approve` row (before/after) with `after` carrying the resulting
  project/group ids. jest asserts the full arc: DB state, zero `StudentEvaluation`/`Submission`
  documents reference the new project (nothing but title/brief/description/lineage carried, per
  D6), and both directions of the lineage chain resolve.
- **Faculty quota (D6, first real enforcement of `maxGroupsPerFaculty` anywhere in the codebase):**
  the field previously only fed a read-only marketplace display count; carry-forward's approve path
  is the first hard `FACULTY_QUOTA_FULL` gate, checked via the same aggregate pattern
  `marketplaceService.ts` already used for the display count. jest-verified at zero remaining
  capacity.
- **Faculty-left check:** since `User` has no soft-delete/active flag anywhere in the schema, "left"
  is detected the only way this schema allows — `role !== 'faculty'` — checked both at request
  creation and at decision time; jest demotes a faculty's role mid-flow and asserts `FACULTY_LEFT`
  fires at request creation.
- **Project-type sequence (D6/D7 "logically follows a past project"):** new optional
  `ProjectType.order` field (admin-settable via the existing `POST/PATCH /terms/project-types`
  routes and the "create a new project type" flow in `AddTrackModal.tsx`; seed data now carries
  `IDP=1, UROP=2, CAPSTONE=3`) — the check is permissive by default (skipped entirely when either
  side's `order` is unset, never a hardcoded institution progression per D1/D3) and rejects only
  `target.order < source.order` (repeating the same type, e.g. UROP→UROP, is allowed — nothing in
  D6/D7 forbids it). jest constructs a real UROP→IDP "backwards" attempt and asserts
  `PROJECT_TYPE_SEQUENCE_INVALID`.
- **Over-cap eligible roster:** if the still-eligible subset of the original group exceeds the
  *target* track's `groupRules.maxSize`, approval fails `GROUP_TOO_LARGE` rather than silently
  creating an over-cap group the P3 join/merge engine can't handle — jest-verified. Under-cap is
  fine by construction (D7: vacancies fill via the existing join flow).
- **Decline flow:** requires a reason (min 5 chars, enforced both by zod on the route and the UI's
  disabled-submit state); makes **no** Group/Project/Enrollment mutation at all — since nothing was
  ever created pre-approval, the requester's `Enrollment.applicationPath` stays unset, so
  `PathChoice.tsx` naturally re-renders the normal solo/group choice with zero extra frontend
  state. jest asserts the enrollment is untouched after decline and that the audit/notification
  rows exist.
- **Cancel:** requester-only, pending-only, audited as `carry-forward.cancel` — jest also asserts a
  non-requester cannot cancel someone else's request (`NOT_YOUR_REQUEST`).
- **Audit coverage (phase's own criterion — "audit rows exist for every step"):** all four actions
  (`carry-forward.request`, `.approve`, `.decline`, `.cancel`) write a row; jest asserts each
  action's `AuditLog` count directly rather than just checking the mutation succeeded.
- **Notifications:** `carry-forward.received` (faculty), `carry-forward.member-notified` (other
  original members, sent at request time — their application path can be pre-empted by a decision
  they didn't initiate), `carry-forward.approved`/`.declined`/`.member-dropped` — all registered via
  the existing `registerSimple` template convention, all fired through the P0 notification service
  (log-only without Resend credentials), never blocking the mutation (`.catch(() => undefined)` at
  every call site per the existing codebase convention).
- **Lineage (visible on project views, both directions):** `GET /projects/:id/lineage`
  (`routes/projects.ts`) walks `Project.parentProjectId` both up *and* down (bounded 10 hops,
  visited-set-guarded against cycles) so the chain renders identically whether opened from the
  original archived project or a later continuation — jest asserts both directions resolve to the
  same ordered chain. Authorization: admin/view-only, any faculty who supervised a node in the
  chain, or any student ever enrolled against a node in the chain (checked via `Enrollment.exists`
  against the full chain's project ids, not just the requested one). Surfaced via a shared
  `components/common/ProjectLineage.tsx` breadcrumb on the student's accepted-project view
  (`MyApplications.tsx`) and the faculty project-details modal
  (`faculty/components/ProjectDetailsModal.tsx`); the admin archived-term browser has no
  per-track project listing yet to attach it to (confirmed by reading
  `ArchiveTermDetailPage.tsx` — it lists tracks only, per P2's own documented scope cut, "Group/
  Project/marks-by-term isn't wired until Enrollment-based P3 flows exist") — a real, narrow scope
  boundary, not an oversight, flagged here rather than silently skipped.
- **Real pre-existing frontend gap fixed along the way (not previously part of any phase's scope):**
  `ApplicationWorkspace.tsx`/`MyApplications.tsx`'s "accepted project" view was derived solely from
  `Application` records, which a faculty-pick (P3) or now carry-forward approval never creates
  (the group+project are created directly). Confirmed by reading `joinRequestService.ts`'s
  `faculty-pick` case before this phase — the same blind spot already existed for that path. Fixed
  by falling back to `state.group?.assignedProjectId` when no `Application` record matches, so both
  paths now render correctly; `AcceptedProjectView` takes a `project` prop directly instead of an
  `application` wrapper.
- **Builds/tests:** API `tsc -p tsconfig.build.json` green; web `pnpm --filter web build:check`
  (real tsc + vite build) green; new `__tests__/p7/carryForward.test.ts` **14/14 passed**. Full API
  suite run alongside: only the pre-existing, already-documented `RESEND_API_KEY` sandbox condition
  (P5/P5R evidence — a real key present in this environment's `.env` causes `sendNotification` to
  attempt a live Resend call instead of staying log-only) surfaced, in `p0/foundation.test.ts`'s
  notification tests — unrelated to any P7 code path, not a regression.
- ⚠️ No live browser click-through this session (same standing caveat since P5 — the user verifies
  manually against Render/Vercel after commits). Verified instead via full TypeScript compilation
  of both apps, the new automated suite (in-memory Mongo, real DB writes — not mocked), and direct
  reading of the full diff against the phase's own item list and verification criteria.
- ⚠️ Known scope boundary, not a gap: the admin "past-term browser" has no project-listing surface
  to hang a lineage view on yet (see above) — this is P2's own documented scope cut, not something
  P7 was expected to build a new admin project browser for.

### P8 — Audit UI, analytics, exports, view-only, notifications (2026-07-16, D11/D19/D23/D24/D25)

The largest phase to date — six waves, each its own commit, plus a worker/cron consolidation and a
follow-up commit fixing two real gaps the Fable 5 advisor found in pre-DONE review. Plan validated
with the advisor before implementation (corrected: recharts isn't a dependency — built plain SVG
charts instead; two duplicate legacy cron services needed consolidating before new jobs could land;
npm's `xlsx` package is frozen/advisory-flagged — used `exceljs`; the original SSE/Redis design had
a duplicate-delivery bug, fixed with nudge-only payloads + per-instance dedup; SSE query-token
pitfalls around EventSource's native retry). Full API suite **150/150** passing at phase end
(`__tests__/p8/*.test.ts`, 8 files, 53 P8-specific tests), both builds green throughout.

**Wave A — audit viewer + safety net (`aae90ac`, item 33):**
- Extracted `app.ts` (`createApp()`) out of `index.ts` so tests can mount the *real* Express route
  graph via supertest instead of hand-rolled mini-apps — this became the foundation every later
  wave's HTTP-level tests (and Wave D's guard test) reused.
- `GET /api/v1/audit` (admin-only, filter by actor/entity/action/term/date, paginated, before/after
  diffs) + `/facets` + `/export.csv`; rewrote the legacy `SystemAuditLogsModule.tsx` (previously
  calling a nonexistent endpoint against a mock shape) against the real `AuditLog` document.
- `auditSafetyNet` middleware: AsyncLocalStorage-tracked per-request flag, flipped by `audit()`
  itself; any mutating request that succeeds without an explicit `audit()` call gets a generic
  `unaudited.<method>` fallback row instead of going untracked.
- Coverage sweep found a real gap: `projects.ts`'s approve/reject/bulk-approve/delete routes
  mutated `Project` with no `audit()` call anywhere — fixed with explicit before/after rows.
  Broader gaps in `assessmentService`/`groupService`/`submissionService`/`windowService` remain
  covered only by the safety net's generic rows, not rich diffs — flagged, not silently left.

**Wave B — export framework (`6ee2c55`, D-nothing-specific — item "exports"):**
- `exportService.ts`: `buildRosterRows()` (Enrollment-driven) and `buildMarksExport()` — columns
  are exactly the track's DOM components in DOM order, never hardcoded labels. `GET /api/v1/exports/
  {roster,marks}/:trackId/{csv,xlsx}`, coordinator + admin. New `ExportsPage.tsx` under the existing
  `ControlPanel` route tree (live at both `/dashboard/control/exports` and `/dashboard/admin/
  control/exports`).
- Test proves the DOM-driven claim with a deliberately non-classic DOM (Review-1/Review-2/Panel
  Review) surfacing those exact names in CSV headers and a real round-tripped XLSX workbook.

**Wave C — admin analytics (`96ed54a`, item "admin analytics"):**
- `analyticsService.ts`: `getFacultyPerformance`/`getStudentPerformance` (meetings scheduled/
  completed, offline count, MoM submissions, grading progress — all track-scoped via Enrollment/
  MeetingLog/StudentEvaluation), `getMarkDistribution` (histogram bins + Gaussian overlay, real
  server-computed mean/stddev, optionally faculty-scoped), `getTermComparison` (avg total + publish
  rate across every term of a project type, active or archived).
- New `AnalyticsPage.tsx`: faculty/student tables + a distribution chart + a term-comparison chart,
  both plain SVG built to the `dataviz` skill's procedure (one shared y-axis — the Gaussian density
  is rescaled to expected-count units rather than a second scale — validated categorical slots 1/2,
  hairline gridlines, a legend for the two-series chart).
- Tests assert real numbers against hand-computed scenarios (mean 15/stddev 5 for a {10,20} score
  set; grading-progress percentage; term averages across an archived + a draft term), not "it runs."

**Wave D — view-only institute-wide dashboard (`7fb6bb1`, D11):**
- `viewOnlyGuard.test.ts`: mounts the real app + every real router, enumerates the actual Express
  route table (robust to multi-line route declarations — no text/regex parsing of route files),
  fires every non-GET route as a view-only actor, asserts 401/403 unless the route is in a
  documented allowlist. Found two real gaps: `PATCH /users/me` and `PUT /users/name` had no role
  gate at all (any authenticated role could edit its own profile) — fixed, view-only now explicitly
  blocked even from its own profile fields (D11: zero write ability, no self-scoped carve-out for
  fields that don't semantically apply to the role). One gap found and consciously left as data-
  model-safe-not-gate-safe: P3's join-request accept/decline/cancel routes have no role gate,
  relying on service-layer consent-party checks a view-only account can never satisfy (no
  Enrollment/Group ever exists for that role) — flagged in the allowlist comment, not silently
  relied upon.
- Widened specific *read* endpoints to include `'view-only'`: `GET /groups`, `GET /control/
  {stats,users/stats}` (via a new read-only `isCoordinatorAdminOrViewOnly`, never applied to
  control.ts's mutating routes), all four Wave C analytics routes.
- New `GET /api/v1/view-only/overview` (`viewOnlyOverviewService.ts`): real institute-wide counts
  (users by role, projects by status, groups, active windows, evaluation publish rate, active term +
  finalized tracks) — not the stale placeholder-zero stats in `adminService.getSystemStats`.
- New `ViewOnlyDashboard.tsx` wired into `DashboardPage.tsx`'s existing per-role switch: overview
  stat cards plus the same `AnalyticsPage` component coordinators use, reused as-is (renders nothing
  mutating, backend now allows the role). Sidebar nav entry added (Home + Settings).
- ⚠️ Post-review fix (`29e6efc`): the guard test's own `MOUNTS` array had already gone stale by the
  time Wave E shipped (missing the new `notifications` router) — the Fable 5 advisor caught this by
  reading the diffs directly, not by trusting the test's "checked > 50" sanity assertion. Fixed by
  adding the missing routers plus a new completeness test that parses `routes/index.ts`'s own source
  for every `API_PREFIX` mount and fails if `MOUNTS` doesn't cover it — this class of drift can't
  recur silently now.

**Worker/cron consolidation (`8dfd3bc`, D25 groundwork, prerequisite for Wave F):**
- The two P0-era scheduler services (`schedulerService.ts`'s node-cron, `simpleSchedulerService.ts`'s
  setInterval fallback) were duplicate implementations of the exact same one job (window status
  updates) — consolidated into `worker/jobs.ts` (a `registerJob()` registry, one `initializeJobs()`/
  `shutdownJobs()` pair trying node-cron then falling back to setInterval) before Wave F's three new
  jobs needed a home, per D25's "one module boundary." New `worker.ts`: standalone entrypoint (inert
  scaffolding, not referenced by any start script or `render.yaml` — activating it as a second
  Render instance in 9B is a deploy-config change, not a refactor). Both legacy files deleted.

**Notification channel matrix (`44d9fa7`, D19, shipped independent of Wave E per the advisor's
sequencing note — it doesn't depend on Redis/SSE):**
- `SystemConfig.notificationChannels`: an **array** of `{templateKey, inApp, email}` rows, not a
  Mongoose Map — template keys are dotted (`application.accepted`), and Mongoose Map keys become
  literal BSON field names, which MongoDB forbids from containing `.`. Caught by a real cast failure
  while writing the test, not by inspection.
- `sendNotification()`'s channel resolution: a caller-passed `channels` is a *constraint*,
  intersected with the matrix, never overridden by it — every ~30 existing P3-P7 call site that
  hardcodes its own channels list is still affected by an admin edit, not bypassed by one. A
  template absent from the matrix is unaffected (today's behavior, both channels).
- `GET/PUT /api/v1/admin/notification-channels` (admin, audited); `listTemplateKeys()` (new export
  off the template registry) drives both the UI and the PUT's unknown-key validation so neither can
  fall out of sync with the actual set of registered templates. New `NotificationChannelsPage.tsx`.

**Wave E — notification center + realtime SSE (`7ae349a`, D23/D24):**
- `config/redis.ts`: lazy, degrade-gracefully Redis access (Render Key Value free tier) — separate
  publisher/subscriber clients (ioredis can't run other commands on a subscribed connection); every
  caller treats a `null` return as "unavailable now, use the in-process path."
- `notificationBus.ts`: publishes a **nudge** (no payload), never the notification itself — Mongo
  stays the source of truth, so duplicate/out-of-order delivery is harmless and a dropped message
  self-heals on the next nudge or on reconnect's unread-fetch. Always publishes to a local
  `EventEmitter` first (the only path exercisable in this sandbox — no `REDIS_URL` here, confirmed
  by the advisor to be the *same* code path production would run, not a divergent untested one);
  when Redis is configured the same event also carries a per-process `instanceId`, and the
  subscriber drops any message tagged with its own id, so a multi-instance deployment never
  double-delivers to a client on the originating instance.
- `notificationCenterService.ts`: the read side P0-P7 never built — list (paginated, in-app rows
  only), unread-count, mark-read (verified self-scoped: another user's row is provably untouched),
  mark-all-read, clear-all.
- `GET/PATCH/DELETE /api/v1/notifications*` + `GET /notifications/stream` (SSE): heartbeat every
  25s; `compression` middleware explicitly excludes the stream path (would otherwise buffer nudges
  behind its own buffer). Stream auth is a purpose-typed, 60s-lived token (`generateSseToken`/
  `verifySseToken`, distinct `aud`/`type` claim, never accepted by the normal `authenticate`
  middleware) minted via an authenticated `POST /stream-token` — EventSource can't set an
  Authorization header, so the token rides the query string, scoped narrowly so a leaked query
  string (Render logs) only grants stream access, nothing else.
- Frontend `useNotificationStream`: treats EventSource's `onerror` as "close, mint a fresh token,
  reconnect" rather than trusting the browser's native retry, which would replay a now-expired
  token forever. `NotificationBell` (header dropdown, unread badge, mark-read/mark-all) + full
  paginated `NotificationsPage`; deep links resolve by templateKey prefix + role.
- Tests include a real raw-socket SSE integration test (Node's `http.get` against a live
  `app.listen()`) asserting an actual heartbeat and a nudge event arrive — not just a 200 response.

**Wave F — TTL retention, digest batching, deadline reminders, mail counter (`80fd8b8`, D19/D23):**
- `retentionService.purgeExpiredNotifications()`: read>readDays or any row older than allDays
  deleted (default 90/180, admin-configurable). Caught a real Mongoose gotcha writing the test:
  the timestamps plugin re-stamps `createdAt`/`updatedAt` on every `save()`/`updateOne()` that goes
  through Mongoose, so backdating a doc for a TTL test has to go through the raw driver collection.
- `deadlineReminderService.runDeadlineReminders()`: for submission windows closing within 48h,
  reminds enrolled students (solo via `Submission`, group via `Submission`-with-`groupId` or
  `GroupSubmission`) who haven't submitted — dedupes per (student, window) via a prior
  `reminder.deadline` Notification carrying that `windowId`.
- `emailVolumeService` + `GET /admin/email-volume`: monthly + current-month sent/logged email
  counts, surfaced as a stat card on `NotificationChannelsPage` (Resend quota watch).
- Digest batching (D19): `SystemConfig.notificationChannels` rows gained an optional `emailMode`
  (`'immediate' | 'digest'`); `digestService.runDigestJob()` batches at most one email per user daily.
- ⚠️ Post-review fix (`29e6efc`): the advisor found the digest job's original claim query
  (`status:'pending'`) could race the immediate-send path, which also transiently holds `'pending'`
  between `Notification.create()` and the adapter call — an overlapping digest run (or a second
  instance once 9B ships a worker process) could have claimed and sent a row mid-immediate-dispatch.
  Fixed by giving digest-routed rows a disjoint status (`'digest-pending'` → atomically claimed as
  `'digest-claimed'` with a per-run token before any sending) so the two paths can't collide by
  construction, not by timing — with a regression test proving an in-flight immediate-mode `'pending'`
  row is untouched by a concurrent digest run. Also fixed the setInterval fallback silently running
  the new daily/6-hourly jobs every 5 minutes (its interval-derivation only understood `*/N * * * *`)
  by adding an explicit `fallbackIntervalMs` per job.
- All three jobs registered in `worker/jobs.ts` alongside `window-status-update`.

**Builds/tests:** API `tsc -p tsconfig.build.json` green throughout every commit; web `pnpm --filter
web build:check` (real tsc + vite build) green throughout; API jest **150/150** at phase end (was
120 at end of P7 + worker consolidation; +53 new P8-specific tests across 8 files, with a handful of
earlier-phase test counts shifting from intermediate commits along the way — 150 is the final, real
number from the last full run).

**Advisor consultations (Fable 5), per this repo's model usage policy:**
1. Plan validation before implementation — caught the recharts/xlsx/duplicate-scheduler/SSE-dedup/
   SSE-token issues listed above, all incorporated before writing code.
2. Pre-DONE evidence review — given all 7 commit hashes and asked to verify claims against the real
   diffs, not summaries. Found the two real gaps documented above (digest race, `MOUNTS` drift);
   verified as sound: the audit safety net's AsyncLocalStorage propagation, the SSE/Redis fallback
   being genuinely non-divergent from the production path, and the deadline-reminder dedup logic
   (flagged one low-impact asymmetry: a render/lookup failure with no Notification row created means
   that student gets retried with an error log every 6 hours rather than permanently suppressed —
   acceptable, not fixed, since the alternative — a `'failed'` row permanently suppressing a
   legitimate reminder — is worse).

**Known gaps carried forward, not silently left:**
- Audit coverage: `assessmentService`, `groupService`, `submissionService`, `windowService` still
  have no explicit `audit()` calls with real diffs — only the Wave A safety net's generic fallback
  rows cover their mutations. A future phase or follow-up should retrofit explicit audit calls to
  these, same as `projects.ts` got in this phase.
- No live browser click-through this session (standing caveat since P5 — the user verifies manually
  against Render/Vercel after commits). Verified instead via full TypeScript compilation of both
  apps, the automated suite (in-memory Mongo, real DB writes, a real raw-socket SSE test — not
  mocked), and direct reading of the diffs against the phase's own verification criteria.
- Redis itself was never exercised live in this sandbox (no `REDIS_URL`, no external network) — only
  the in-process fallback path is test-covered directly; the Redis-configured path (instanceId
  dedup, psubscribe) is verified by code review and the advisor's review, not a live integration run
  against a real Redis instance. Worth a manual smoke test once `REDIS_URL` is set in Render (P9B).

### P9A.1 — State-layer foundation, TanStack Query core (2026-07-16)

Evidence (commit `804a7b5`; sub-phase of P9A per [P9A_PLAN.md](P9A_PLAN.md)):

- **Query-key registry:** new `apps/web/src/lib/queryKeys.ts` — typed `as const` factories for 13
  domains (dashboard, terms/tracks, windows, groups, application-phase, applications, meetings,
  submissions, evaluations, notifications, panels, admin, public), each with an `all` root for
  prefix invalidation, plus the `staleTimes` policy (config 10 min / standard 2 min / live 30 s;
  QueryClient default stays 5 min, `refetchOnWindowFocus` stays off globally until 9A.2's
  dirty-form guard — documented at the QueryClient construction in `App.tsx`). P3's
  `pages/student/application/hooks.ts` `PHASE_KEYS` now aliases the registry (same key shapes,
  zero call-site churn), so registry keys are the single source app-wide.
- **Shared helpers:** `hooks/api/useApiQuery.ts` — `useApiQuery` (unwraps the `{success,data,error}`
  envelope, throws server messages) and `useApiMutation` (error-toast convention, optional success
  toast, key invalidation, optimistic option); `lib/optimistic.ts` — snapshot → prefix-wide
  optimistic write (`setQueriesData`) → rollback on error → invalidate on settle, deliberately
  framework-light so it runs against a bare QueryClient; `hooks/api/usePrefetch.ts` —
  `prefetch`/`hoverPrefetch` (onMouseEnter/onFocus) for route-intent warming, consumed from 9A.4+.
- **Optimistic helper vitest-covered (phase criterion):** `lib/optimistic.test.ts` — 6 tests
  against a real QueryClient in node: prefix write across two cached paginations, **rollback
  restores both snapshots on error**, undefined-context safety, invalidate-on-settle (and its
  opt-out), and selective-update semantics. Web vitest now **9/9** (3 pre-existing academicYear
  + 6 new).
- **Skeleton primitives:** `components/ui/skeletons.tsx` — SkeletonStatCard/StatRow/Table/
  ListCard/List/FormBlock/PageHeader composed on the existing `ui/skeleton.tsx`, exported from
  `components/ui/index.ts`; static-height so content replaces them without layout shift.
- **Reference migrations (proof, not the full sweep):** `DashboardPage` (active-term +
  dashboard-data queries; the old `return null`-while-loading blank frame replaced by
  `DashboardPageSkeleton` on first load only); new shared `hooks/api/useDashboardData.ts` — one
  `queryKeys.dashboard.data()` query now feeds both `DashboardPage` and the rewritten
  `useStudentTrackData` (previously two independent fetches of the same endpoint), with the
  submissions/evaluations bundle cached per (track, group) and `reload` = prefix invalidation;
  `useTermTracks` and `useWindowManagement` rewritten on `useQuery` (tracks at config staleTime,
  windows at standard; window CRUD invalidates instead of manual refetch chains); notification
  center (`NotificationBell` + `NotificationsPage`) on `hooks/api/useNotifications.ts` — cached
  per-(limit,skip) lists sharing the `notifications` prefix, SSE nudge → invalidate, and
  mark-read/mark-all/clear-all as optimistic mutations with rollback (bell badge and page can no
  longer disagree).
- **O4 flicker root-cause note (phase criterion):** committed as
  [P9A1_FLICKER_NOTES.md](P9A1_FLICKER_NOTES.md) — 6 glitch classes with root cause + fix pattern
  each: (1) refetch-into-empty on every mount (the dominant ControlPanel cause), (2) blank-frame
  `return null` while loading (DashboardPage), (3) Suspense-fallback-then-page-spinner double
  loading on lazy routes, (4) full-page AnimatePresence replay keyed on full pathname (kept
  deliberately; data pop inside it killed via cache; escape hatch documented), (5) auth-gate
  full-tree unmount (verified initial-load-only, with a 9A.2 constraint recorded), (6) duplicate
  loading flags (`isInitialLoad` mirrors). Includes the 6-point checklist 9A.6/9A.7 must apply
  per swept route.
- **Control Panel fixed as the reference implementation (phase criterion):** fetch-on-mount
  effects deleted from all 7 track-consuming surfaces (`ControlPanelHome`, `ManageWindowsPage`,
  `SemesterPlanWizardPage`, `IndividualWindowWizardPage`, `PanelsPage`, `ExportsPage`,
  `AnalyticsPage`) — the shared queries fetch themselves and tab returns render from cache with
  `isLoading === false`, so a tab switch within staleTime has **zero** loading UI and a
  first-ever visit exactly one (shaped skeleton added to `ControlPanelHome`, which previously
  rendered zero-count cards that popped to real values; `ManageWindowsPage`'s duplicate
  `isInitialLoad` flag deleted).
- **Builds/tests:** web `pnpm --filter web build:check` (tsc + vite) green; web `vitest run` 9/9;
  API `tsc -p tsconfig.build.json` green; API jest **150/150** (run with `RESEND_API_KEY` blanked
  per the documented sandbox condition). API untouched by this sub-phase, verified anyway.
- ⚠️ No live browser click-through this session (standing caveat; owner verifies against
  Render/Vercel after commits). "Renders instantly from cache" and "single loading transition"
  are verified at the code-path level: staleTime + `isLoading`-only gates + deleted mount
  effects mean a remount within staleTime cannot show loading UI by construction; the devtools
  registry-key criterion is verified by the registry being the only key source on migrated
  surfaces (grep: no inline key arrays remain there).

### P9A.2 — Session & form safety, item 7 + O3 (2026-07-16)

Evidence (commit `fddb022`; sub-phase of P9A per [P9A_PLAN.md](P9A_PLAN.md)). Plan validated and
this evidence reviewed against the phase's verify criteria by the advisor (Fable 5) per the
model-usage-policy checkpoints, both before and after implementation:

- **O3 root cause, found by reading the live code (not assumed):** `hooks/useUserRefresh.ts` polls
  `authStore.refreshUserData()` every 5 minutes for any authenticated session; the old
  `refreshUserData()` hard-logged-out on **any** 401 from `/auth/me` without ever attempting a
  silent refresh first. The access token is a 15-minute JWT; the only proactive renewal was an
  in-tab `setTimeout` well-documented to be throttled/delayed in backgrounded tabs. So: a
  backgrounded tab misses its proactive refresh window, the token genuinely expires, and the next
  5-minute poll's 401 wiped a session that had a perfectly valid 30-day refresh token sitting right
  there — with "keep me signed in" checked. Backend verified separately: `POST /auth/refresh`
  (`routes/auth.ts` + `services/jwtService.ts`) is stateless JWT verification, no rotation/
  single-use/revocation-list logic, `JWT_REFRESH_EXPIRES_IN` honored at its full 30d — the bug was
  100% frontend.
- **Second, independent bug also fixed:** three uncoordinated storage writers for the same
  session existed simultaneously — `utils/session.ts`'s `SessionManager` (always `localStorage`),
  `utils/persistent-auth.ts`'s `PersistentAuth` (`localStorage` **or** `sessionStorage` by
  `rememberMe`), and `authStore`'s zustand `persist` middleware (unconditionally `localStorage`,
  ignoring `rememberMe` entirely — so a "don't remember me" login still survived a browser restart
  via this third writer). Collapsed to one authority; see below.
- **New `apps/web/src/lib/sessionAuthority.ts`** — single storage-location decision (`rememberMe`
  → `localStorage` else `sessionStorage`, one key, always cleared from the other storage on
  `save()`), single refresh scheduler (proactive timer + visibility-regain fallback, both
  dispatching one `srm-session:refresh-needed` event), single refresh HTTP call
  (`refreshTokens()`, single-flighted through the pre-existing `tokenRefreshQueue` so concurrent
  callers share one network round trip; on a definitive 4xx rejection the session is cleared, on a
  network error it's left intact). **`migrateLegacy()`** adopts the old `persistent-auth.ts`
  `auth_session` blob (if present) into the new scheme on first read, then scrubs every retired
  key from both storages — including the old zustand `auth-store` localStorage blob — so
  currently-logged-in production users are not logged out by this deploy (verified: migration +
  scrub tests in `sessionAuthority.test.ts`).
- **`utils/api.ts` — the one 401-handling path in the app:** `ApiClient.makeRequest` now attempts
  exactly one silent `sessionAuthority.refreshTokens()` + request replay on any 401 (excluding
  `/auth/refresh`/`/auth/google` themselves, so a rejected refresh can't try to refresh itself); on
  a definitive failure it dispatches a universal `srm-session:refresh-failed` DOM event and throws
  an error tagged `{code:'SESSION_EXPIRED', refreshFailed:true}` — every call site in the app gets
  this fix for free, not just `refreshUserData`. `handleResponse` now attaches `.code`/`.status` to
  every thrown error so callers match structured codes instead of message-substring guessing (the
  old `refreshUserData` matched `'401'`/`'not found'`/`'access revoked'` substrings — a real
  footgun, since any unrelated error message containing "not found" would trigger a logout).
- **`stores/authStore.ts` rewritten:** dropped the zustand `persist` middleware entirely — state
  now rehydrates from `sessionAuthority` via `checkAuth()` at boot only; `checkAuth()` shrank from
  ~230 lines of manual dual-system reconciliation to ~35, since 401-retry no longer needs
  hand-written handling. `refreshUserData()` only hard-logs-out on a structured `USER_NOT_FOUND`
  code (the account is actually gone); a `refreshFailed` error instead sets a new soft
  `sessionExpired` flag. `logout()` takes `{redirect?: boolean}` so a background-triggered session
  loss (cross-tab clear excepted — that still hard-redirects, correctly, since it means an
  explicit logout happened elsewhere) never forces a hard navigate out from under the user.
  `AuthContext.tsx`'s duplicate `'session-expired'` listener (racing authStore's own) removed.
- **`SessionExpiredOverlay` + `utils/googleOAuth.ts`:** a definitively-failed background refresh
  renders an in-place re-auth prompt — the route tree stays mounted underneath, no forced
  `navigate()`. `googleOAuth.ts` (extracted from the old inline `LoginPage` OAuth-URL builder, now
  shared by both `LoginPage` and the overlay) captures the current route as `returnTo` before the
  Google redirect; `AuthCallbackPage` consumes it so re-auth lands the user back on the same route
  they were on, not a hardcoded `/dashboard`.
- **Dirty-form guard + drafts (item 7):** new `lib/formGuard.ts` (pure reducer) +
  `contexts/FormGuardContext.tsx` (`useFormGuard`, `useAnyFormDirty`, `useIsFormDirty`) arms a
  native `beforeunload` prompt while any registered form is dirty. New `lib/draftStore.ts`
  (sessionStorage, namespaced per user+form) + `hooks/useDraftForm.ts`. Wired into
  `FeedbackWidget.tsx` as the representative adoption (draft restore affordance + guard).
  **Scope decision, carried forward explicitly in [P9A_PLAN.md](P9A_PLAN.md)'s 9A.6/9A.7 sections
  (not silently dropped):** the other named forms (student application/proposal, MoM summary,
  meeting request, grading modals) are still on raw `useEffect`/`useState`, not yet query-migrated
  — wiring drafts/guard into them now would touch each file twice ahead of their own sweep-phase
  migration. Likewise `useAnyFormDirty`/`useIsFormDirty` have no consumers yet — item 7a's
  "suppress query-invalidation-triggered refetches while dirty" is the primitive, not yet
  demonstrated against a real query; wiring it is now an explicit carry-forward line item in both
  sweep phases.
- **React-router constraint (documented, not worked around):** routing here is a plain
  `<BrowserRouter>`; `useBlocker`/`unstable_usePrompt` require a data router
  (`<RouterProvider>`/`createBrowserRouter`), which this sub-phase does not migrate to (out of
  proportion for a session-safety phase). The dirty-form guard therefore only arms the native
  `beforeunload` prompt — covers tab close/refresh and this app's own `window.location.href`
  navigations (which do fire `beforeunload`) — with no in-app confirm on a `<Link>`/programmatic
  `navigate()`. Verified this doesn't leave a gap for 9A.2's own scope: the one place the old code
  forced a background navigate (`logout()`'s hard redirect) is now itself eliminated for the
  soft-expiry path (overlay keeps the page mounted instead), so there is no remaining background
  navigate for the guard to intercept within this phase.
- **Legacy systems retired:** `utils/session.ts` and `utils/persistent-auth.ts` deleted; `grep -rn
  "sessionManager\|persistentAuth\|utils/session'\|utils/persistent-auth'" apps/web/src` returns
  zero matches (verified directly, not just claimed) — exactly one session authority remains.
- **Tests:** `apps/web` vitest **38/38** across 6 files — new: `formGuard.test.ts` (7, reducer
  transitions + referential-stability no-ops), `draftStore.test.ts` (6, round-trip/namespacing/
  corrupt-entry safety), `sessionAuthority.test.ts` (11: rememberMe storage-location split,
  cross-storage-clear on `save()`, 28-day inactivity eviction, legacy migration + scrub including
  the zustand blob, refresh success/4xx-clear/network-error-keeps-session/no-session-no-network-call),
  `authStore.test.ts` (5, O3 regression: `refreshUserData` soft-flags instead of logging out on a
  `refreshFailed` error, hard-logs-out only on `USER_NOT_FOUND`, `checkAuth` restore/no-session
  paths, `logout({redirect:false})` doesn't navigate). "Keep-me-logged-in survives a restart" is
  substantiated by `sessionAuthority.test.ts` re-importing the module fresh (`vi.resetModules()`)
  against real jsdom `localStorage` — the closest this sandbox can get to an actual browser
  restart without a browser-automation tool.
- **Builds:** `pnpm --filter web build:check` (tsc + vite) green; `apps/api` `tsc
  -p tsconfig.build.json` green (untouched by this phase, verified anyway); `apps/api` jest
  **150/150** (`RESEND_API_KEY` blanked per the documented sandbox condition — pre-existing,
  unrelated to this phase, same as every phase since P5R).
- ⚠️ No live browser click-through this session (standing caveat, same as P2–P5/P9A.1) — the
  "keep me signed in survives a browser restart" and "idle → re-auth → same page/draft" claims are
  substantiated by the unit tests above plus direct code reading, not an actual clicked-through
  browser session. The advisor reviewed both the plan and this evidence and returned a **GO**
  verdict conditioned on the two carry-forward notes above being written into P9A_PLAN.md (done)
  rather than silently deferred.

### P9A.3 — Shared UI kit: empty states, shadcn convergence, responsive shell (2026-07-16)

Evidence (commit `acb2687`; sub-phase of P9A per [P9A_PLAN.md](P9A_PLAN.md)). Plan validated by the
advisor (Fable 5) before execution per the model-usage-policy checkpoint — see below for the
corrections it made against the plan doc's claims.

- **Advisor pre-execution validation (GO-WITH-CONDITIONS), corrections applied:** the plan doc's
  survey (written 2026-07-16, same day) undercounted the actual codebase in four ways the advisor
  caught by reading the live code before implementation started: (1) `Sidebar.tsx` already has a
  functioning mobile drawer (custom-event driven from `AppLayout.tsx`) — "Sidebar as a drawer under
  `lg`" was refinement, not greenfield; (2) 5 prior-art empty-state components already existed
  (`AssessmentEmptyState`, `SubmissionEmptyState`, `MeetingEmptyState`, `PhaseEmptyState`,
  `ActiveProposalEmptyState`) that the plan didn't mention; (3) `components/ui`'s real inventory is
  ~2x the plan's claimed list (~25 additional PascalCase files — date pickers, `CommandPalette`,
  `Progress`, etc.); (4) two `window.confirm` sites exist, not one. All four folded into execution
  scope and the mapping doc below, rather than executing against the plan's stale survey.
- **`components/ui/EmptyState.tsx` (new):** forces a `variant` prop
  (`empty | error | not-yet-open | filtered-out`) — no default — so a caller cannot render "empty"
  copy without explicitly having ruled out loading/error first (O2's "unrepresentable" bar from the
  plan). `size: 'sm' | 'md' | 'lg'`: `sm` is a compact inline treatment (lists/panels); `md`/`lg`
  reproduce the rich animated-blob-behind-a-`GradientBorderBox` hero treatment the 5 legacy
  components independently reinvented, generalized to 10 themes. Per-mount-stable blob layout
  (`useMemo`, not re-randomized every render — the legacy versions re-randomized on every parent
  re-render, a minor visual jitter fixed as a byproduct of consolidation).
- **`alert-dialog.tsx` (new `@radix-ui/react-alert-dialog` dependency) + `ConfirmDialog.tsx`:**
  canonical shadcn primitive + a thin wrapper shaped like the legacy `ConfirmationModal`'s API
  (`title`/`description`/`confirmText`/`cancelText`/`destructive`) so the 14-call-site sweep
  migration (cataloged in the mapping doc) is mechanical, not a redesign per site. Both real
  `window.confirm` sites in the app migrated: `StudentDashboard.tsx` (remove group member) and
  `NotificationsPage.tsx` (clear all notifications) — `grep -rn "window.confirm" apps/web/src` now
  returns only the doc-comment in `ConfirmDialog.tsx` that names what it replaces.
- **`responsive.tsx` (new):** `WideTableWrapper` (`overflow-x-auto` container) and
  `TOUCH_TARGET_CLASS` (`min-h-[44px] min-w-[44px]`, WCAG 2.1 AA) — primitives for the 9A.6/9A.7
  wide-table/touch-target sweeps; no wide-table site exists among this phase's own touched surfaces
  to demonstrate on, so adoption is deferred to those sweeps by design (documented, not silently
  skipped).
- **Sheet reclassified, not rebuilt:** `components/ui/Sheet.tsx` was already a correct
  shadcn-convention primitive (`@radix-ui/react-dialog` + `cva` side variants, already responsive
  at `w-3/4 sm:max-w-sm`) despite its PascalCase filename — declared canonical as-is (not renamed;
  Windows' case-insensitive filesystem makes a case-only rename pure churn for zero behavior
  change) and added to `ui/index.ts`'s barrel export. Its two existing consumers
  (`AddUserDrawer.tsx`, `FeedbackPage.tsx`) needed no changes.
- **O2 condition audits at 3 representative adoption sites (not just reskins):**
  `DashboardPage.tsx` gated its skeleton on `dashboardQuery.isLoading` but had **no** `isError`
  branch — a failed dashboard-data fetch fell through to `dashboardData=null`, and
  `StudentDashboard.tsx` would silently render every card's "empty" state (including "No
  applications yet") for the wrong reason. Fixed: an `EmptyState variant="error"` branch with a
  retry action now intercepts before `StudentDashboard` ever renders on error.
  `NotificationsPage.tsx` had the identical bug class (`isLoading` handled, `isError` not — a
  failed list fetch defaults to `items=[]`, indistinguishable from a genuinely empty inbox); same
  fix applied. `student/MeetingsPage.tsx` (still raw `useEffect`/`useState`, full query migration
  is 9A.6 scope) had `fetchMeetings()`'s catch block only toast-and-swallow, leaving `meetings=[]`
  on error; added a `meetingsError` flag consulted before the empty-vs-error branch on the
  "upcoming" tab (the "past" tab's legacy `MeetingEmptyState` instance is left for 9A.6, which
  migrates the whole page in one pass regardless).
- **Responsive layout shell, O1-respected:** `AppLayout.tsx`'s "Swipe right for menu" hint removed
  — `grep -rn "swipe\|touchstart" components/layout/` confirmed no swipe handler was ever wired,
  so the affordance was actively misleading; the mobile sidebar-open button gained
  `TOUCH_TARGET_CLASS`. `Sidebar.tsx`'s **only** diff is the mobile drawer's close-button touch
  target (one hunk, lines 394-397) — verified via `git diff -- Sidebar.tsx`: the desktop `<aside>`
  and the `GlassSurface` liquid-glass sliding indicator (lines 1-365, everything above the mobile
  subtree) are byte-identical, satisfying O1's hard constraint. The mobile drawer itself
  (pre-existing, not built this phase per the advisor's correction above) was checked against
  360px and left as-is: `w-[85vw] sm:w-80` fits with margin at a 360px viewport.
- **Mapping doc:** [P9A3_UI_KIT_MAPPING.md](P9A3_UI_KIT_MAPPING.md) — full `components/ui`
  inventory classified (shadcn-canonical / new-this-phase / kept-as-domain-widget /
  migrate-in-sweep / dead-code-candidate); the 5 legacy empty-state components' call sites and
  target variant mapped one-by-one for 9A.6/9A.7; all 14 remaining `ConfirmationModal` call sites
  cataloged by file; `CommandPalette.tsx` flagged as having zero consumers anywhere in the app
  (grep-verified) — a dead-code candidate for 9A.8's cleanup sweep, not touched here.
- **Builds/tests:** web `pnpm --filter web build:check` (tsc + vite) green; web `pnpm --filter web
  test` (vitest) **38/38** (no new unit tests this phase — the changes are UI composition/wiring,
  not new pure-logic units); API `tsc -p tsconfig.build.json` green (untouched by this phase,
  verified anyway); API jest **150/150** (`RESEND_API_KEY` blanked per the documented sandbox
  condition; one earlier run showed 1 flaky failure unrelated to any file this phase touched,
  reproduced clean at 150/150 on immediate re-run).
- ⚠️ No live browser click-through this session (standing caveat, same as every phase since P2) —
  the 360/768/1024/1440 usability claims and the "zero horizontal page scroll" criterion are
  verified via Tailwind breakpoint reasoning against the actual rendered markup (documented above:
  header content-width budget, drawer width, touch targets) and the `git diff` proof for O1, not an
  actual clicked-through responsive check.

### P9A.4 — Student home rebuild, item 19 (2026-07-16)

Evidence (commit `06762fc`; sub-phase of P9A per [P9A_PLAN.md](P9A_PLAN.md)). Plan validated by the
advisor (Fable 5) before execution per the model-usage-policy checkpoint — corrections applied below.

- **Advisor pre-execution validation (GO-WITH-CONDITIONS), corrections applied:** reading the live
  code (not the P9A_PLAN.md survey) surfaced several corrections before implementation: (1)
  `user.assignedProject` was backend-dead (the route never set it) but still frontend-read by
  `StudentDashboard.tsx` — a permanently-false branch that made every solo student's project
  invisible; deleted, not preserved. (2) The single flattened `dashboardData.group` was a live
  multi-track bug, not just a UI limitation — `useStudentTrackData` resolved `group`/`isLeader`
  against whichever enrollment happened to have a group first, regardless of the *selected* track;
  reproduced and fixed (test below). (3) `windowService`'s read methods (`getWindowsByTrack` etc.)
  call `updateWindowStatuses()` internally — an unaudited **write** on every read — so the new
  windows timeline queries `Window.find()` directly and classifies open/upcoming/closed against
  `now` locally instead, never touching `isActive`. (4) The `/groups/my-group` fallback in
  `useDashboardData.ts` was itself an O2 violation (silently substituting a partial shape on
  aggregate failure renders "not enrolled" for the wrong reason) — removed; DashboardPage's 9A.3
  `isError` branch is the correct handling. (5) Solo-path faculty/project were never populated
  (bare ObjectIds) — `getActiveEnrollments` only populates `trackId`/`termId` — fixed via a batched
  `User`/`Project` lookup for the solo case alongside the batched `Group` lookup for the group case
  (no N+1: one `Group.find({_id:{$in}})`, one `User.find`, one `Project.find`, one `Window.find`
  regardless of enrollment count).
- **`services/studentDashboardService.ts` (new):** `getStudentDashboardTracks(userId)` — one
  summary per active `Enrollment` (a student can hold more than one at once, D3: IDP+UROP
  together), each carrying the track's DOM/groupRules, `applicationPath`/`pathChosenAt`, the
  resolved `group` (with `effectiveMaxSize = maxSizeOverride ?? track.groupRules.maxSize` — the
  phase's own "kill the hardcoded 4" criterion), `faculty` (with `cabinLocation`), `project` (with
  the D14 `projectId`), and a `windows[]` timeline labeled with the DOM component's configured
  `name` (never a literal). `GET /users/dashboard-data` (`routes/users.ts`) now delegates to it for
  the student branch; the unused `Group` import was removed from the route file.
- **Multi-track bug fix, live-verified:** `useStudentTrackData.ts` now derives `group` from the
  *active* enrollment's own track summary (`trackSummaries.find(t => t.enrollmentId ===
  activeEnrollment._id)`) instead of the old flat `dashboardData.group` — jest
  (`p9a4/studentDashboard.test.ts`, "multi-track" case) seeds a student enrolled in two tracks
  where only the second has a group, and asserts the first track's summary has `group: null` while
  the second correctly shows it (this would have failed against the pre-9A.4 shape). Downstream
  consumers `SubmissionPage.tsx`/`AssessmentPage.tsx` needed **zero changes** — `useStudentTrackData`'s
  public return shape (`enrollments`, `track`, `group`, `isGroupMember`, `isLeader`, …) is unchanged,
  only its internal derivation; `types/track.ts`'s `TermTrack` had `termId`/`visibility`/
  `fieldLimits`/`domLocked`/`status` relaxed to optional (grep-confirmed: none of those fields are
  read by any consumer of this hook) so the leaner per-track summary satisfies the same type.
- **`StudentDashboard.tsx` rewritten:** one `TrackCard` per active enrollment — pre-formation shows
  a "Choose how you'll work" CTA linking to `/dashboard/application` (only when `applicationPath`
  is unset **and** no group exists yet, so a solo student mid-application isn't shown the CTA
  again); group/solo card → faculty card (cabin location) → project card (D14 ID) appear
  progressively as each is populated; a `WindowsTimeline` strip renders the track's open/upcoming/
  closed windows (open first, nearest-upcoming next, closed history last), each chip labeled from
  real DOM component names off the aggregate, never hardcoded; `RubricsViewer` (P5, reused not
  rebuilt) shown per track, "from day one of term" per the phase spec — it already no-ops when the
  admin hasn't authored any rubric text/URL yet. Member-removal confirm dialog now carries the
  correct `groupId` per track (previously assumed a single global group). `StudentPanelCard` (P6)
  kept unchanged at the top. `DashboardPage.tsx`'s local `DashboardData` interface dropped the dead
  `assignedProject`/`assignedFaculty`/single-`group` fields to match.
- **Jest coverage (phase criterion — "aggregate endpoint jest-covered" / lifecycle walkthrough):**
  new `apps/api/src/__tests__/p9a4/studentDashboard.test.ts` (7 tests, real supertest requests
  against `createApp()`, not service-level mocks) — pre-formation (`group`/`faculty`/`project` all
  `null`), group-formed-not-assigned, `effectiveMaxSize` reflecting a granted `maxSizeOverride`
  against a non-default track `maxSize` (proving no hardcoded capacity), fully-assigned group
  (faculty `cabinLocation` + project D14 `projectId` both present), solo-assigned (faculty/project
  resolved from the Enrollment directly, no Group), the multi-track fix above, and windows
  classification (open/upcoming/closed against `now`, DOM-component-named, and a direct DB re-read
  proving `Window.isActive` is untouched by this endpoint — the write-on-read correction above,
  proven not just asserted).
- **No-hardcoding grep:** `grep -n "Members (.*4" apps/web/src/pages/dashboard/StudentDashboard.tsx`
  and a broader `/ 4` scan return nothing — capacity is `group.effectiveMaxSize` everywhere; track
  names render from `trackLabel`/`trackCode` (the seeded `ProjectType.label`/`code`), never IDP/
  UROP/CAPSTONE literals.
- **Builds/tests:** API `tsc -p tsconfig.build.json` green; API jest **157/157** (150 pre-existing +
  7 new, `RESEND_API_KEY` blanked per the documented sandbox condition); web `pnpm --filter web
  build:check` (tsc + vite) green; web `vitest run` **38/38** (unchanged — no new frontend unit
  surface, the new logic is server-side and covered by the supertest suite above).
- ⚠️ No live browser click-through this session (standing caveat since P2) — the per-stage card
  rendering is verified by the jest suite driving the real aggregate endpoint plus direct reading
  of `StudentDashboard.tsx`'s conditional rendering against each lifecycle state, not a clicked-
  through browser session. 360/768/1024/1440 reasoning follows the same Tailwind-breakpoint method
  as prior phases (`grid-cols-1 lg:grid-cols-2`, `overflow-x-auto` on the windows strip so it
  scrolls in its own container rather than the page at narrow widths).

### P9A.5 — Faculty home rebuild, item 20 (2026-07-16)

Evidence (commit `b17e35f`; sub-phase of P9A per [P9A_PLAN.md](P9A_PLAN.md)). Plan validated by the
advisor (Fable 5) before execution per the model-usage-policy checkpoint, in the same consult as
9A.4 above — corrections specific to this sub-phase applied below.

- **Advisor pre-execution validation, corrections applied:** (1) `getFacultyStudentEvaluations` (the
  existing detail-page service) is an N+1 — a `StudentEvaluation.findOne` per group member inside a
  loop; the new aggregate instead builds the roster (2 queries: assigned groups + solo enrollments)
  and issues **one** `StudentEvaluation.find({projectId:{$in:...}})` for all of it. (2) External/
  panel-graded DOM components must be excluded from a supervisor's grading-progress bars — a
  faculty member can never complete a "panel-review" internal-looking bar since P6 panels own that
  scoring — `gradingProgress` filters `kind === 'internal'` before counting (jest-verified: a
  track with one internal + one external component reports exactly one progress row). (3)
  `RescheduleRequest` has no `facultyId` field (only `meetingId`+`status`) — pending-count resolves
  via a two-step join (`MeetingLog.find({facultyId}).select('_id')` then `RescheduleRequest.find
  ({meetingId:{$in},status:'pending'})`), not a direct query, jest-verified with that exact join
  path. (4) `isCoordinator` dropped from the response — already present on the authenticated user
  from `/auth/me`, redundant to duplicate here (confirmed: a `User` with `isCoordinator:true`
  authenticates with **effective role `'coordinator'`**, per `authService.ts`'s `EffectiveRole`,
  not a separate flag the frontend needs from this endpoint). (5) `GET /projects/pending` is
  route-shadowed by `GET /projects/:id` (registered earlier) and dead — confirmed, not used by any
  deep link here or elsewhere; flagged for a later sweep, not touched in this phase's scope.
- **`services/facultyDashboardService.ts` (new):** `getFacultyDashboard(facultyId)` — per-active-
  term-track supervised group/solo/project counts, `pendingApplications` (one `Application.aggregate`
  `$group` by `trackId`, scoped to the faculty's own `Project` ids — `Application` has no direct
  `facultyId`), `pendingMomApprovals` (`MeetingLog{facultyId,status:'mom-submitted'}`, indexed,
  count + 5 most recent populated), `gradingProgress` (internal-only, per component, roster-based as
  above), `panelDuties` (assignment count + next date + published-panel count via `Panel`/
  `PanelAssignment`, not the heavier `getFacultyDuties` service), `meetings.upcoming` (`status:
  'scheduled', meetingDate >= now`, indexed), `pendingRescheduleCount`, `pendingMeetingRequestCount`
  (`MeetingRequest{facultyId,status:'pending'}`, indexed). New `GET /users/faculty-dashboard`
  route, `authorize('faculty','coordinator')` matching the established pattern on every other
  faculty-scoped route in this codebase (`applications.ts`, `groups.ts`, `applicationPhase.ts`).
- **`FacultyDashboard.tsx` rewritten** from the 24-line static stub into an action-queue: 4 stat
  tiles (pending applications / MoM awaiting review / upcoming meetings / panel duties) each
  deep-linking with a query param; a reschedule/meeting-request banner (only rendered when either
  count is nonzero); per-track supervised-count cards; a grading-progress card with one bar per
  internal DOM component (`graded / total`, green once complete); "Awaiting MoM Review" and
  "Upcoming Meetings" list cards (real project/group names off the aggregate, click-through to the
  filtered page); a panel-duties banner with the next duty date when any exist. Zero fan-out
  fetches — the whole page reads from the one `useFacultyDashboard()` query
  (`queryKeys.dashboard.faculty()`, new registry entry). `DashboardPage.tsx` gates it behind the
  same `isLoading`/`isError` (O2) treatment 9A.3/9A.4 established for the student side, with its own
  retry action.
- **Deep links wired, verified by direct code reading (each target page's own state, not new
  pages):** `FacultyApplicationsPage.tsx` reads `?tab=`/`?status=` once via `useSearchParams` at
  `useState` init (already TanStack-migrated since P3 — confirmed live, corrected against the plan
  draft's stale "not query-migrated yet" assumption caught by the advisor). `FacultyMeetingsPage.tsx`
  reads `?tab=`/`?sub=` the same way, covering both `logsSubTab`/`meetingsSubTab` (a single `?tab=`
  can't reach "pending MoM review" — needs both params, per the advisor's correction).
  `FacultyAssessmentPage.tsx` reads `?trackId=` into `selectedTrackId`'s initial state only — the
  page's own pre-existing effect (`if (trackIds.length === 0) return; if (!selectedTrackId ||
  !trackIds.includes(selectedTrackId)) setSelectedTrackId(trackIds[0])`) already no-ops while data
  is still loading and only overrides an id that isn't in the loaded list once it lands, so the
  param survives the load race without any new effect. No 9A.6-style full query migration performed
  on these pages — out of this sub-phase's scope per the plan's own sequencing.
- **Jest coverage (phase criterion — "seeded faculty with pending items in every category sees
  correct counts"):** new `apps/api/src/__tests__/p9a5/facultyDashboard.test.ts` (9 tests, real
  supertest requests against `createApp()`) — 403 for a student caller, correct zero-state, pending
  application count scoped by track, supervised group/solo/project counts alongside grading progress
  that excludes the external component and counts exactly 2 total/1 graded across a group member +
  solo student, pending MoM approvals + upcoming meetings with populated recent/upcoming lists,
  the reschedule-request join path, pending meeting-request count, panel duty count/next-date/
  published-panel count for a real 3-member published `Panel` + `PanelAssignment`, and a coordinator
  (`isCoordinator:true` → effective role `'coordinator'`) successfully authenticating against the
  same route.
- **No-hardcoding grep:** track names render from `trackLabel`/`trackCode` (seeded `ProjectType`
  fields) throughout `FacultyDashboard.tsx` — no IDP/UROP/CAPSTONE literals; component names in the
  grading-progress card come from the DOM's own `name` field.
- **Builds/tests:** API `tsc -p tsconfig.build.json` green; API jest **166/166** (157 from 9A.4 + 9
  new, `RESEND_API_KEY` blanked per the documented sandbox condition); web `tsc --project
  tsconfig.build.json` + `vite build` green; web `vitest run` **38/38** (unchanged — this phase's
  new logic is server-side, covered by the supertest suite above; the frontend changes are UI
  composition/query-param wiring, not new pure-logic units).
- ⚠️ No live browser click-through this session (standing caveat since P2) — deep-link correctness
  is verified by reading each target page's actual state-initialization code against the query
  params `FacultyDashboard.tsx` constructs, not a clicked-through browser session. 360/768/1024/1440
  reasoning follows the same Tailwind-breakpoint method as 9A.4 (`grid-cols-2 lg:grid-cols-4` stat
  row collapsing to 2 columns, `grid-cols-1 lg:grid-cols-2` card grid, list cards truncate long
  names rather than overflow).

### P9A.6 — Surface sweep I: student + faculty + shared pages (2026-07-16)

Evidence (9 commits `a865070`..`29a36c8`, 25 files, +948/−1565 lines; sub-phase of P9A per
[P9A_PLAN.md](P9A_PLAN.md)). Plan validated GO-WITH-CONDITIONS by the advisor (Fable 5) before
execution; evidence re-reviewed DONE-WITH-CAVEATS by the advisor after, both per the
model-usage-policy checkpoints — corrections from both consults applied below.

- **Live-code survey before planning, not the stale plan doc:** confirmed `student/application/*`
  (11 files) and `faculty/applications/*` (4 files) were already fully TanStack-migrated by prior
  sub-phases (cosmetic-only work remained there); found the real gaps were both `MeetingsPage.tsx`
  files (1,342 combined lines, **zero** `useQuery` usage — the largest genuine migration in scope),
  `PanelDutiesPage.tsx`, and `faculty/ProjectsPage.tsx`'s bare `confirm(...)` (missed by a literal
  `window.confirm` grep).
- **Meetings (student + faculty), commit `a865070`:** new `hooks/api/useMeetings.ts` — all
  reads/mutations for both roles, deliberately **no optimistic updates** (advisor: calendar sync,
  MoM pdf-stamping and the reschedule state machine have real server-side side effects that must
  come back from the server, not be guessed client-side); every mutation invalidates
  `queryKeys.meetings.all` **plus** `dashboard.faculty()`/`dashboard.data()` so the 9A.4/9A.5 home
  pages' meeting/MoM counts and the meetings pages themselves never disagree — verified the key
  shapes are byte-identical to what `useDashboardData.ts`/`useFacultyDashboard.ts` actually query,
  not just assumed compatible. Student page's blank `if (initializing) return null` (a real O4
  flicker instance, unfixed since before this phase) replaced with `DashboardPageSkeleton`; both
  pages' cross-role `MeetingEmptyState` import replaced with the canonical `EmptyState`. Student
  page now derives group/leader status from the already-cached `useStudentTrackData()` (9A.4)
  instead of two extra raw fetches (`/groups/my-group`, `/applications/my-application`) the old
  version ran on every mount — a simplification found during migration, not pre-planned. MoM
  summary field extracted into `MomUploadForm`, keyed by `meeting._id`, wired to
  `useFormGuard`+`useDraftForm` per 9A.2's carry-forward, draft cleared on successful submit.
- **PanelDutiesPage, commit `ac91ab6`:** new `hooks/api/usePanelDuties.ts`. The marks sheet's 10s
  co-panelist poll (P6, D8) became `refetchInterval: 10000` on the query, replacing a hand-rolled
  `setInterval`/`pollRef`; the "seed my own drafts once, never on a poll refresh" logic (the
  original safeguard against a poll silently overwriting in-progress edits) preserved via a
  `seededRef` guard. Plain-text "Loading panel duties…" → `SkeletonList`; ad-hoc empty div →
  canonical `EmptyState`.
- **Faculty ProjectsPage, commit `ea58f14`:** `useApiQuery`/`useApiMutation` on
  `queryKeys.projects.faculty()` — the **same** key the meetings page's `useFacultyProjects(undefined,
  …)` reads for its "any students assigned?" gate, so create/edit/delete here invalidates both
  surfaces (the cross-surface cache reconciliation the advisor asked for). Fixed the blank
  `if (initializing || windowLoading) return null` sitting under a **false** "parent Suspense
  handles it" comment (this page is not Suspended at that render point — same bug class 9A.1 found
  and fixed on `DashboardPage`) with a shaped skeleton. The bare `confirm(...)` → `ConfirmDialog`.
  `PhaseEmptyState` → canonical `EmptyState`; `ActiveProposalEmptyState` deliberately **kept**
  as-is — its bespoke feature-checkpoint CTA is judged not safely collapsible into the generic
  shape without losing real content, per the P9A.3 mapping doc's own warning against transplanting
  it blindly. `useWindowStatus` (P5-flagged shared legacy hook, also used by the P6-quarantined
  `ExternalEvaluators` tab) deliberately left un-migrated, outside this sweep's blast radius.
- **Cosmetic sweep, commit `43f5264`:** the 6 in-scope `ConfirmationModal` sites →
  `ConfirmDialog` — 4 in `student/application/*` (`MyApplications`, `GroupCard`, `PathChoice`,
  `ApplicationPhasePage`) plus 2 in `faculty/AssessmentPage.tsx`, the latter an **explicit
  scope addition**: not literally named in the phase's own scope sentence, folded in because it
  shares `AssessmentEmptyState`/`ConfirmationModal` 1:1 with the in-scope student `AssessmentPage`
  and stranding half-dead components across two sub-phases was judged worse than a small scope
  stretch (advisor-approved). 3× student `AssessmentEmptyState` + 1× faculty `AssessmentEmptyState`
  → canonical `EmptyState`. `Marketplace.tsx`'s text-only "Loading marketplace…" →
  `SkeletonListCard`. `MeetingRequests.tsx`: ad-hoc empty-state paragraph → `EmptyState`; its
  `MeetingRequestDialog` (9A.2's carry-forward-named "meeting-request form") wired to
  `useFormGuard`+`useDraftForm`, keyed `meeting-request-${trackId}-${faculty._id}` — a second,
  independent per-entity draft-keying instance alongside the MoM form's.
- **SubmissionPage, commit `4b3646f`:** raw `api.post` calls (group-submissions / submissions) in
  a hand-rolled try/finally → two `useApiMutation` hooks (`submitSolo`/`submitGroup`), one
  `.isPending`. The "Processing Submission…" spinner deliberately **kept** as an action-in-flight
  indicator, not converted to a skeleton — skeletons are for page load, this is a submit-in-progress
  state (advisor-confirmed). 3× `SubmissionEmptyState` → canonical `EmptyState`
  (`variant="not-yet-open"`, per the mapping doc).
- **CarryForwardPanel, commit `45e2459`:** the exact class-2 O4 flicker bug
  (`if (isLoading) return null`) sitting inside an otherwise-already-9A.5-migrated file, fixed with
  a shaped `SkeletonList`.
- **SettingsPage, commit `2d4240d`:** Google Calendar status/connect/disconnect + faculty
  signature upload → `useApiQuery`/`useApiMutation` on a new `queryKeys.settings` domain.
  `CalendarCallbackPage` **deliberately exempted** from the TanStack mandate (advisor: a one-shot
  OAuth code exchange is semantically wrong as a query/mutation-in-effect; the pre-existing
  `hasRun` ref already guards the StrictMode double-invoke case a `useMutation`-in-`useEffect`
  would still need) — kept a guarded one-shot effect, only change is invalidating
  `settings.calendarStatus()` on success so an already-mounted Settings tab doesn't show stale
  "not connected."
- **HelpSupportPage, commits `5ae3937` + `29a36c8`:** the contact form's `setTimeout`+`alert()`
  (told users "your message has been sent" while sending nothing anywhere — flagged by the advisor
  as a UX-integrity defect, not cosmetic) replaced with a real `mailto:` built from
  `useInstituteInfo().supportEmail` (D1-compliant, sourced from `SystemConfig`), with an explicit
  error toast when no support email is configured. The advisor's post-hoc review caught a
  same-page inconsistency this fix itself introduced — the Quick Links panel's mailto still
  pointed at a hardcoded `support@srmap.edu.in` three lines away — fixed in the same phase
  (`29a36c8`) to also read `supportEmail`. The Quick Links "University Website" href
  (`https://srmap.edu.in`) **remains hardcoded and is not fixed this phase**: no `SystemConfig`
  field for an institute website URL exists yet, and adding one is a schema change that needs its
  own advisor checkpoint per this repo's standing rule, not a field smuggled into a UX sweep —
  logged here as a named, owner-less gap rather than silently deferred.
- **Dead-component retirement, commit `3be443d`:** grep-verified **zero remaining import
  statements** (not just zero JSX usage) for `MeetingEmptyState`, `SubmissionEmptyState`,
  `AssessmentEmptyState`, `PhaseEmptyState` before deletion — all four had their only usages
  converted earlier in this same sweep. A fifth, `ApplicationEmptyState`, turned out to have had
  **zero importers anywhere in the app even before this phase started** — the P9A.3 mapping doc's
  own call-site note for it ("application workspace") was stale/wrong; deleted anyway since it
  satisfies this task's literal criterion, flagged as pre-existing dead code this phase didn't
  orphan. `ConfirmationModal` itself is untouched: **8** remaining JSX usages (not the plan doc's
  estimated 7 — a recount margin in the earlier survey, not a new regression), all in
  `pages/admin/TermPlan/**` or `pages/coordinator/ControlPanel/**` — correctly out of 9A.6's scope,
  9A.7's starting count.
- **Verification method (advisor-mandated wording):** flicker-checklist and per-route behavior
  were verified by TypeScript compilation + direct diff reading against the 9A.1 six-point
  checklist and each phase criterion, **not** by an actual browser observing the double-flash
  disappear — no browser-automation tool exists in this sandbox (standing since P2). Per-commit
  green builds (`tsc --noEmit`) were asserted at execution time for every one of the 9 commits
  above; the full `build:check`/`vitest`/API-`tsc`/API-`jest` suite below was independently
  re-run once at the end, not only claimed mid-sequence.
- **D22 viewport matrix: explicitly NOT verified this sub-phase.** Per [P9A_PLAN.md](P9A_PLAN.md)
  §9A.8, the documented per-role × per-route × 4-width matrix is owned by 9A.8, not started here —
  this is a clean deferral to the phase that owns it, not a partial-coverage claim. Individual
  layout choices in the diffs above (`grid-cols-1 lg:grid-cols-2`/`grid-cols-2 lg:grid-cols-3`
  responsive classes, `overflow-x-auto` where relevant) follow the same Tailwind-breakpoint
  convention as every prior sub-phase, but that is not the same as the matrix being run.
- **Remaining raw-fetch surfaces named for the next phase to find:** `useWindowStatus`
  (`hooks/useWindowStatus.ts`, faculty ProjectsPage's window-status dependency, also used by the
  P6-quarantined `ExternalEvaluators` tab) and `useInstituteInfo`
  (`pages/legal/useInstituteInfo.ts`, reused as-is by `HelpSupportPage` this phase) are both
  still raw `useEffect`+`api.*` and were **not** migrated — both are pre-existing shared hooks
  outside this sweep's named file list, not new raw-fetch surfaces this phase introduced. The
  "zero raw `api.*` calls" grep claim below is scoped to the six swept pages' own data layers,
  not these two shared hooks.
- **Builds/tests:** web `pnpm --filter web build:check` (tsc + vite) green; web `vitest run`
  **38/38** (unchanged from 9A.2/9A.3's baseline — no new frontend unit-test surface this phase;
  the new logic is data-layer composition over already-tested primitives — `useApiQuery`/
  `useApiMutation`/`useDraftForm`/`useFormGuard` — not new pure-logic units needing their own
  tests). API `tsc -p tsconfig.build.json` green (untouched by this phase, verified anyway); API
  jest with `RESEND_API_KEY` blanked (documented sandbox condition since P5) **166/166**
  (unchanged from 9A.5's baseline).
- **Grep-verified phase criteria:** zero raw `api.get/post/put/patch/delete` calls outside
  `useApiQuery`/`useApiMutation` fetcher functions across all 6 swept pages; zero old plain-text/
  spinner-only loading strings ("Loading panel duties…", "Loading marketplace…",
  `return null`-while-loading) remain on swept surfaces; zero `window.confirm`/bare `confirm(...)`
  remain under `pages/`.

### P9A.7 — Surface sweep II: coordinator + admin + view-only pages (2026-07-16)

Plan validated GO-WITH-CONDITIONS by the advisor (Fable 5) before execution, against a fresh
codebase survey (not the plan doc's estimates, which the survey found partially stale — e.g.
`IndividualWindowWizardPage.tsx`/`SemesterPlanWizardPage.tsx` are large files but had near-zero raw
fetches; the real severity ranking was `PanelsPage.tsx` > `useWindowManagement.ts` >
`AnalyticsPage.tsx` > `useGradeRelease.ts`/`ExtensionApprovalsPage.tsx` > `useStats.ts`). Evidence
re-reviewed GO-WITH-CAVEATS by the advisor after execution; both pre-DONE checks the advisor
required were run and passed before this write-up (see below). 15 files' worth of typecheck
checkpoints were run one cluster at a time during execution (not just once at the end).

**Coordinator ControlPanel:**
- `useGradeRelease.ts`/`useStats.ts`/`ControlPanelHome.tsx`: migrated to `useApiQuery`/
  `useApiMutation` (`useQueries` for the grade-release per-track fan-out, keyed onto the existing
  `evaluations.releasedCount(trackId)` key so it shares cache with any other release-status check).
  Found and fixed a real O2/O4 bug in `CoordinatorDashboard.tsx`/`AdminDashboard.tsx`: the old
  `stats || statsLoading ? <StatsCards> : <FailedToLoad>` showed "Failed to load statistics" for one
  paint before the mount effect had even fired (`stats=null`, `statsLoading=false` on first render) —
  now a real `isLoading`/`isError` three-state. `ControlPanelHome.tsx`'s grade-release
  `ConfirmationModal` → `ConfirmDialog`.
- `useWindowManagement.ts`: normalized the already-`useQuery` reads and migrated the 5 write calls
  (create/bulk-create/delete/bulk-delete) to `useApiMutation`/`useMutation`, preserving the hook's
  exact external interface (verified — no call-site changes needed beyond the modal swap below).
  `ManageWindowsPage.tsx`: the legacy `components/Modals/DeleteConfirmationModal.tsx` local component
  (richer than plain `ConfirmDialog` — a warning box + window-details card + bulk-info box) replaced
  by moving that same content into `ConfirmDialog`'s `description` `ReactNode` prop, then the dead
  file deleted (confirmed zero remaining importers before deletion). `WindowsList.tsx`'s ad-hoc empty
  div → canonical `EmptyState` with a "Create Window" action.
- `PanelsPage.tsx` (651 lines, the single biggest offender — 9 raw calls, 3 `ConfirmationModal`, 1
  ad-hoc empty state): overview+conflicts → two `useApiQuery` calls (own key + the existing
  `panels.conflicts(trackId)` key); form/publish → `useApiMutation`; all 3 confirms → `ConfirmDialog`;
  empty state → `EmptyState` with a "Form panels" CTA reusing the same handler; `SwapModal`'s inner
  faculty-list fetch (a raw call my pre-execution survey undercounted) → `useApiQuery` under a new
  dedicated `control.facultyPool()` key, deliberately **not** reused from `admin.users()` since the
  request shape differs from other consumers of that key (unfiltered `/users`, but a distinct
  semantic use — kept isolated to avoid a cache-identity collision). Migrated in place; did not
  restructure the 650-line file (advisor caution against architectural changes in a polish phase).
- `AnalyticsPage.tsx`: 4 raw calls (faculty-perf, student-perf, mark-distribution, term-comparison) →
  4 `useApiQuery` calls keyed on their actual params (trackId/componentKey/projectTypeId all in the
  key, via the existing `admin.analytics(kind, params)` key). Fixed loading/error/empty three-state
  in two table bodies that previously only distinguished loading vs "no data" with zero error
  handling. Embedded directly by `ViewOnlyDashboard.tsx` (view-only role) — endpoints/auth unchanged
  by this migration (only the fetch mechanism changed), so the P8-era role-access vetting for that
  reuse was not re-verified from scratch, per the advisor's sign-off on that reasoning.
- `ExtensionApprovalsPage.tsx`: was already on raw `useQuery`/`useMutation` (not this app's wrapper
  convention) — normalized to `useApiQuery`/`useApiMutation`; a clean mechanical swap, not a sign the
  raw shape was load-bearing.
- `ExportsPage.tsx`: blob download left raw as a **documented exception** (advisor-approved) — added
  the required comment explaining why; confirmed it already had in-flight state (per-button
  `busyKey`) and an error toast, so only the comment was net-new.
- `SemesterPlanWizardPage.tsx`/`IndividualWindowWizardPage.tsx`: confirmed mostly clean already (0–1
  raw calls, no confirms, no ad-hoc empty states). Found and fixed a real 360px layout bug outside
  my original raw-fetch/confirm/empty-state survey's detection range: both wizards share a
  `h-[calc(100vh-140px)] ... overflow-hidden` + `h-full` fixed-viewport split-scroll shell that, below
  `md`, forces the sidebar-stepper and step content to compete for one fixed height with no natural
  page scroll. Fixed by making the fixed-height/`overflow-hidden` behavior `md:`-only — desktop layout
  is byte-for-byte unchanged, mobile now scrolls the page naturally. `WizardNav.tsx`'s step-nav
  sidebar (shared by `TrackWizardPage`) already had the "stacked step navigation on phones" pattern
  the plan doc predicted would be needed (horizontal scrollable pill row on mobile) — no work needed.

**Admin TermPlan (advisor-flagged highest-risk cluster):**
- `useTerms.ts`/`useTermDetail.ts`/`useProjectTypes.ts` migrated to `useApiQuery`/`useApiMutation`
  per the advisor's protocol: preserved each hook's exact returned field names, one file at a time,
  typechecked after each. `useTermDetail` keyed by `termId` (`terms.detail(termId)`) so cross-term
  navigation can't flash another term's cached tracks. Read all 7 wizard step components (`DomStep`,
  `GroupRulesStep`, `VisibilityStep`, `FieldLimitsStep`, `PanelConfigStep`, `ProjectIdPatternStep`,
  `ReviewStep`) and confirmed they seed local form state via a one-time `useState(prop)` initializer,
  not a `useEffect` re-sync — already structurally immune to a background-refetch clobbering an
  in-progress edit, since a prop change alone (without a remount) never touches their local state.
  The one gap: `TrackWizardPage.tsx` renders the current step at a stable JSX position with no `key`,
  so switching between two *tracks* while the same step tab stayed selected would, once caching made
  `isLoading` false immediately on a cache hit, skip the old "loading→skeleton→remount" cycle that
  used to force a fresh seed — silently carrying track A's local edits into track B's form. Fixed
  with `key={track._id}` on the step-container div to force a remount on track switch. ⚠️ Not
  observed live (no browser tool) — reasoned from reading the render tree; **named as a 9A.8
  live-verification item below.**
- Found and avoided a double-toast bug: `TermListPage.tsx`, `TermDetailPage.tsx`,
  `AddTrackModal.tsx`, and `ReviewStep.tsx` all already wrap `createTerm`/`activateTerm`/
  `archiveTerm`/`addTrack`/`createProjectType`/`finalizeTrack`/`archiveTrack` in their own
  try/catch with manual success/error toasts — `useApiMutation`'s default `errorToast: true` would
  have doubled every error toast. Set `errorToast: false` on exactly those 6 mutations, verified
  individually against each call site (not blanket-applied). Left `updateTrack` (the `DomStep` et
  al. save path) on the default error toast after confirming via grep that no wizard step had *any*
  save-failure toast before this phase (`withSaving`'s try/finally has no catch) — a genuine
  pre-existing gap this migration incidentally fixes, not a double-toast risk.
- `ConfirmationModal` → `ConfirmDialog` in `TermListPage`, `TermDetailPage`, `ReviewStep` (×2,
  finalize + archive track). **Pre-DONE check (advisor-required):** swept every `ConfirmDialog`
  `onConfirm` added this phase for the close-on-success behavior difference from the old
  self-closing `ConfirmationModal` — `TermListPage`/`ReviewStep`×2 needed and got an explicit
  `setXConfirm(false)` in the success branch (added during execution); `TermDetailPage` navigates
  away on success (no close needed); `ControlPanelHome`/`PanelsPage`×3 close immediately
  pre-mutation, an unchanged fire-and-forget pattern carried over byte-for-byte from the original
  `ConfirmationModal` call sites (verified against the pre-migration code, not assumed);
  `ManageWindowsPage`/`UserManagementModule` close only inside their pre-existing `if (success)`
  branches, unmodified by this phase. No dialog-stays-open-after-success regression found.
- Empty states: `ArchiveBrowserPage`, `ArchiveTermDetailPage`, `TermDetailPage` → canonical
  `EmptyState` (all three already had correct loading/empty separation, only the visual swap was
  needed). `FieldLimitsStep.tsx`/`PanelConfigStep.tsx`'s "No field limits/departments" lines
  deliberately **left unchanged** — read both fully per the advisor's caution that these might be
  form-scaffold placeholders rather than data-empty states: confirmed both are inline one-line hints
  beside an "Add" button inside a synchronous local-array form (no loading/error state applies),
  not a data-fetch result.

**Master control (5 files):**
- `MasterControlPage.tsx`: removed its own two duplicate raw-fetch effects (a stats fetch + a
  500ms-debounced search fetch, both re-fetching the same full `/users`/`/projects` lists that
  `UserManagementModule`/`ProjectRegistryModule` also fetch independently) and replaced them with
  `useApiQuery` on the *same* cache keys (`admin.users()`, `admin.projects()`) those two modules
  use — stats/search are now `useMemo` derivations over shared cached data, not parallel network
  calls. A real simplification found during migration, not pre-planned.
- `UserManagementModule.tsx`: list → `useApiQuery(admin.users())`; role-update/delete →
  `useApiMutation`, both invalidating `admin.users()`. Replaced a raw
  `alert("Failed to update user role.")` (worse than `window.confirm` — not caught by the
  pre-execution `confirm()`-only grep) with a toast. Replaced a bespoke inline shadcn `Dialog`
  delete-confirmation (a third confirm pattern, distinct from both `ConfirmationModal` and
  `window.confirm`, already flagged in the pre-execution survey as worth a look) with
  `ConfirmDialog`.
- `AddUserDrawer.tsx`: single POST → `useApiMutation` invalidating `admin.users()`. Removed the
  `onUserAdded` callback prop entirely (found during migration): the parent used to manually
  prepend/merge the new user into local state, fixing only `UserManagementModule`'s own list; the
  shared cache invalidation now refreshes that list **and** `MasterControlPage`'s stats/search
  **and** `ProjectRegistryModule`'s faculty-name enrichment from one invalidation. Kept the drawer's
  own inline step-by-step error/success UI (a multi-step wizard with its own success screen, not a
  fire-and-forget action) — `errorToast: false` since errors surface in that inline UI.
- `ProjectRegistryModule.tsx`: list (with its pre-existing `/projects/public` fallback preserved) →
  `useApiQuery(admin.projects())`; faculty-name enrichment now reads the **shared**
  `admin.users()` query (`useMemo` join) instead of its own parallel `/users` fetch. Found and
  removed genuinely dead code: a `handleStatusUpdate` function (containing a live `confirm()` +
  `alert()`) with **zero call sites anywhere in the file** — the dropdown's "Delete Project" item is
  also unwired (no `onClick` at all). Rather than invent a UI trigger for a half-built admin
  feature (out of this sweep's scope), removed the dead `confirm()`/`alert()` code and left the
  equally-unwired "Delete Project" stub alone. **Named backlog item, not silently dropped:** both
  a project status-override action and a project-delete action exist as unwired stubs in this
  dropdown; neither has ever had a working trigger in the app's history as far as this session
  could tell — a future phase (or 9B) should either wire real handlers or remove the dead menu
  items.
- `SystemAuditLogsModule.tsx`: facets fetch + paginated/filtered logs fetch → two `useApiQuery`
  calls, filters+skip all in the query key (new `admin.auditFacets()` key added) so paging/filtering
  renders from cache on revisit. CSV export left raw per the same justified-exception pattern as
  `ExportsPage.tsx`. Loading/error/empty three-state fixed in the table body.

**Smaller admin pages:**
- `NotificationChannelsPage.tsx`: two parallel GETs → two `useApiQuery` calls; the channel matrix
  has local editable checkbox state with a manual Save button, so a small `useEffect` seeds local
  state from the query **only when not dirty** (guards the exact clobber scenario) rather than
  wiring full `useFormGuard`/`useDraftForm` (not named in this phase's carry-forward scope for this
  page).
- `FeedbackPage.tsx`: list → `useApiQuery(admin.feedback())`; patch → `useApiMutation`. Fixed
  loading/error/empty three-state (previously only loading vs "no results," zero error UI). Split
  the empty state into `empty` (zero feedback ever) vs `filtered-out` (some exists, none match
  filters) — the original single message conflated both.
- `EligibilityUpload.tsx`: the one genuine O4 flicker bug the pre-execution survey found —
  `if (loading) return null;` with a comment claiming "Let the parent Suspense/PageLoader handle
  the initial skeleton." **Verified the claim against `App.tsx`'s actual route wrapper before
  touching it** (per the advisor's explicit caution not to assume either way): a
  `<Suspense fallback={<PageLoader/>}>` does wrap the route, but Suspense only intercepts the
  lazy-chunk code-split load, not this component's own `useState`/`useEffect`-driven data fetch —
  the comment was factually wrong about what it protected, and the blank-frame flash was real on
  every visit. Migrated the existing-users fetch to `useApiQuery` sharing the `admin.users()` cache
  key (confirmed identical unfiltered `apiClient.get('/users')` call, no params, across all 4
  consumers of that key — `UserManagementModule`, `MasterControlPage`, `ProjectRegistryModule`,
  `EligibilityUpload` — verified by direct grep, not assumed, since a differently-shaped request
  under a shared key would silently corrupt the cache), replaced `return null` with the
  already-imported `DashboardPageSkeleton`, added an `isError` branch. Caught and fixed a real
  hooks-rule violation introduced mid-edit (a `useApiMutation` call placed after the loading/error
  early returns) via the next typecheck pass — moved the hook above both early returns.
- `ViewOnlyDashboard.tsx`: single overview fetch → `useApiQuery(viewOnly.overview())`. Fixed the
  exact O2 bug the pre-execution survey flagged (`overview ? <stats> : <p>Failed to load...</p>` —
  conflated "fetch failed" with "data is null for any other reason") into a real
  `isLoading`/`isError`/success three-state; hand-rolled `animate-pulse` divs → canonical
  `SkeletonStatRow`; "no active term" (a genuine correctly-computed empty case, not a bug) →
  `EmptyState variant="not-yet-open"`, gated on `isSuccess` so it can't render before the fetch
  settles.

**Grading modals (`SoloGradingModal.tsx`/`GroupGradingModal.tsx`, faculty-owned, coordinator-
reachable per the advisor's 1e ruling):**
- Wired `useFormGuard`+`useDraftForm` into both (item 7a carry-forward). Both modals are long-lived
  `Dialog` instances that don't unmount between different students/groups (only `isOpen`/props
  change) — meaning `useDraftForm`'s mount-time-only sessionStorage read would never re-fire for a
  new grading target without a remount. Added a `key={...}` (componentKey+studentId, or
  componentKey+groupId) on both call sites in `AssessmentPage.tsx` to force a fresh mount per
  grading target, mirroring the exact pattern `MeetingsPage.tsx`'s `MomUploadForm` already uses for
  the identical reason (that component's own doc comment names the same constraint). Removed the
  old `useEffect(() => {...}, [isOpen, student/members, componentKey])` reseed effect (which
  depended on object identity that changes on every unrelated parent refetch, even for the same
  actual student) in favor of seeding via `useDraftForm`'s initializer — now moot since the modals
  remount per key. Draft cleared on successful save. ⚠️ Not exercised live (no browser tool) —
  **named as a 9A.8 live-verification item below.**

**Named descope — SystemConfig admin page:** the plan doc's "master control ... system config"
scope item does not exist as a UI surface anywhere in the frontend — grepped the entire
`apps/web/src` tree (SystemConfigPage, system-config, systemConfig, supportEmail,
allowedEmailDomains) and found only a stub query key in `lib/queryKeys.ts`. The backend API
(`GET/PUT /api/v1/admin/system-config`) has existed since Phase 0; per every P0–P8 evidence entry,
no phase ever built an admin page for it. Building one now would be net-new admin feature work
(institute name/branding, `allowedEmailDomains[]`, `allowlistEmails[]`, `supportEmail`, feature
toggles, default char limits, project-ID pattern default — real product decisions), not a
UX/query-migration retrofit like everything else in this sweep — descoped on the advisor's explicit
ruling. This is the same missing surface as 9A.6's already-logged "University Website hardcoded
URL" gap (`HelpSupportPage.tsx` — no `SystemConfig` field for an institute website URL exists
either) — both gaps point at one missing page and should be resolved together, not separately, by
whichever phase builds it (P9B or later).

**Builds/tests — verified by execution:**
- 15 separate `tsc --noEmit --project tsconfig.build.json` checkpoints run from `apps/web` during
  execution, one per cluster (not just once at the end) — every one clean, including catching and
  fixing the `EligibilityUpload.tsx` hooks-rule violation immediately via the next checkpoint.
- Final full suite, run once at the end: web `tsc --project tsconfig.build.json && vite build` —
  clean, real production build (3705 modules; no new warnings). Web `vitest run` — **38/38**
  (unchanged from the 9A.2/9A.3/9A.6 baseline — no new frontend unit-test surface this phase,
  consistent with 9A.6's own reasoning that data-layer composition over already-tested primitives
  doesn't need new unit tests). API `tsc -p tsconfig.build.json` — clean (zero API files touched
  this entire phase — confirmed by `git status --short` showing all 37 changed files under
  `apps/web/`, not asserted from memory). API jest with `RESEND_API_KEY` blanked (documented
  sandbox condition since P5): first run showed 1 failed/165 passed; the failing test's name was
  not captured in that run's scrollback; an immediate rerun of the identical command with zero code
  changes in between produced **166/166 clean**. Recorded as an intermittent failure with an
  unconfirmed identity, clean on rerun, phase diff confined to `apps/web` — **not** claimed as a
  confirmed instance of the known P5R flake family, since the test name wasn't actually matched.
- **Grep-verified phase criteria:** zero `ConfirmationModal`/`window.confirm`/bare `confirm(...)`
  remain under `pages/coordinator/ControlPanel`, `pages/admin`, `components/admin/master-control`,
  or `pages/dashboard/ViewOnlyDashboard.tsx`; zero raw `alert(...)` remain in the same scope.

**Verified by code inspection only — live verification deferred to 9A.8 (no browser-automation
tool in this session, standing since P2):**
1. `TrackWizardPage.tsx`'s `key={track._id}` fix — switch between two tracks in the same term with
   the DOM step selected on both, confirm track B's form shows track B's saved DOM, not track A's
   in-progress edits.
2. Grading-modal draft persistence/dirty-guard across grading-target switches — open
   `SoloGradingModal`/`GroupGradingModal` for one student/group, type a partial grade, switch to a
   different student/group, confirm the draft doesn't bleed across targets and clears on successful
   save.
3. The `SemesterPlanWizardPage.tsx`/`IndividualWindowWizardPage.tsx` mobile-scroll fix — confirm
   both wizards are usable end-to-end at 360px (the D22 viewport matrix itself is 9A.8's, per
   `P9A_PLAN.md` and 9A.6's own precedent; this is one concrete instance found and fixed this
   phase, not a substitute for the matrix).
4. Control Panel and every sub-page (windows, wizards, grading, extensions, panels, exports,
   analytics) and the TermPlan/master-control/eligibility/view-only surfaces confirmed
   single-loading-transition, no double flash — verified by `isLoading`/`isError`/skeleton
   state-machine correctness against the 9A.1 six-point checklist, not by observing an actual
   browser not-flash.

### P9A.8 — Final polish + phase-level verification (2026-07-16, item 34, O5/O6)

Plan validated by the advisor (Fable 5) before execution (sequencing: onboarding rebuild first,
then dead-UI removal, then the polish/aesthetics pass, then matrix/Lighthouse/evidence last — so
polish isn't redone against a surface that's about to be rebuilt). Evidence re-verified by the
advisor against this phase's own criteria before being written here; four gaps it flagged are
closed below (focus states, Lighthouse wording, onboarding field-parity proof, grading aesthetics)
rather than papered over.

- **Onboarding modal completely redesigned (this phase's own named scope item):**
  `components/modals/UserOnboardingModal.tsx` rewritten from a single long form (crammed into a
  fixed `max-w-2xl` card that didn't fit small viewports — the literal reported bug) into a
  4-step guided flow: welcome (2–3 minute estimate, what-you'll-need checklist) → About You (name,
  mobile, gender, institutional email) → role-specific Details (student: AP registration number;
  faculty: designation, employee ID, date of joining, optional cabin location) → Review & Confirm
  (grouped summary with per-section "Edit" jump-back links, the critical-verification checkbox).
  Mobile renders as a full-height sheet (`h-full` under `sm`); desktop as a centered card
  (`sm:max-w-xl sm:rounded-[2rem]`) — two layouts, not one layout scaled, per the phase's own
  brief. **Field/validation parity explicitly verified, not asserted** (advisor gap #3): every
  field (`firstName/lastName/mobileNumber/gender/department/departmentOther/specialisation/
  specialisationOther/studentIdSuffix/initial/designation/facultyId/dateOfJoining/cabinLocation`),
  every validation rule (10-digit mobile regex, 11-digit registration regex, conditional
  `departmentOther`/`specialisationOther` requirement, faculty-only required fields, the agreement
  checkbox gate), and the exact `profileData` payload shape sent to `PATCH /users/me` were diffed
  line-by-line against the pre-9A.8 file (read in full before rewriting) — byte-identical business
  logic, only the step grouping and presentation changed.
- **Draft persistence closes the phase's own new-surface risk (advisor gap A from the pre-phase
  review):** wired the existing 9A.2 primitives (`useDraftForm`/`useFormGuard`) with a single
  draft object covering every field **plus the current step index** — backgrounding the tab,
  a token refresh, or an inactivity re-auth cycle mid-onboarding resumes on the exact step with
  every typed value intact (a "welcome back" toast on restore); `clearDraft()` on successful
  submit. This is itself the phase's "form survives background refresh + inactivity" criterion,
  demonstrated on the one form in the app that had never been covered by 9A.2.
- **Dead UI removed (item 34):** `utils/design-system.ts` (grepped — zero consumers beyond its own
  barrel export) and `components/ui/ConfirmationModal.tsx` (zero JSX call sites; its own doc
  comment already named `ConfirmDialog` as its replacement, per 9A.3) moved to `_legacy-backup/`
  per repo convention (not hard-deleted). Two empty leftover directories from an earlier
  quarantine (`components/examples`, `pages/design-system` — the master plan's own named
  examples) removed. One remaining bare `alert(...)` (`pages/auth/LoginPage.tsx`, the
  Google-Client-ID-missing path) replaced with the app's `sonner` toast convention. Repo-wide grep
  afterward: zero `window.confirm`/`window.alert`/bare `alert(` remain anywhere in `apps/web/src`.
- **Focus-visible states fixed — a real, previously-undetected accessibility gap (item 34's own
  "focus states" sub-criterion, advisor gap #1):** audited the shared input primitives and found
  `Input.tsx`, `Textarea.tsx`, `Button.tsx`, `select.tsx` and `checkbox.tsx` all explicitly
  stripped `focus-visible:ring-0 focus-visible:outline-none` with **no replacement indicator** —
  every text field, button, dropdown and checkbox in the entire app (all P0–P9A surfaces, since
  these are the canonical shared primitives) was invisible to keyboard-only focus navigation.
  Fixed at the shared-component level (5 files, one fix covers every consuming surface at once):
  kept the mouse-click ring suppressed (`focus:ring-0`, the deliberate no-ring-on-click look) but
  added a real `focus-visible:ring-2 ring-primary/50 ring-offset-2` (+ `border-primary` on
  text inputs/select) for keyboard navigation. `<100ms interaction feedback` on primary actions
  was already satisfied pre-existing (`Button`'s `active:scale-[0.98]` is a synchronous CSS
  transform, not awaiting any network round-trip; 9A.1's optimistic-mutation helper covers the
  async side).
- **New 360px bug found and fixed (outside any prior sweep's detection range):**
  `SoloGradingModal.tsx` had an unconditional `flex` two-pane split with a hard `w-[400px]` right
  pane — wider on its own than a 360px viewport, forcing the grading form to overflow/clip inside
  the modal on phones. `GroupGradingModal.tsx` had the softer version (`w-1/3`/`flex-1`, workable
  but cramped). Both changed to `flex-col md:flex-row` (stacked full-width on phones, byte-for-byte
  unchanged side-by-side layout at `md:` and up) — the same `md:`-only-fixed-layout convention
  9A.7 already established for the coordinator wizards, applied here to grading for the first
  time. Grading's O6 aesthetics (advisor gap #4): the entrance/exit motion, zoom, and slide already
  come from the shared `Dialog` primitive (`data-[state=open]:animate-in ... zoom-in-95
  slide-in-from-top-[48%]`, pre-existing since 9A.3) and every interactive element already routes
  through the just-fixed `Button`/`Input`/`Checkbox` primitives — no separate aesthetics pass was
  needed on top of the layout fix and the shared-primitive focus-ring fix; the surface reads
  finished through inheritance, not a bespoke pass.
- **Item 7a resolved by architecture, not by wiring an artificial consumer (advisor-endorsed
  approach):** `useAnyFormDirty`/`useIsFormDirty` (built in 9A.2, flagged with zero consumers in
  both 9A.6 and 9A.7's own evidence) were investigated against both of their originally-intended
  use cases and both are structurally moot: (a) query-invalidation clobbering an open grading
  draft — `AssessmentPage.tsx` keys `SoloGradingModal`/`GroupGradingModal` by
  `` `solo-${componentKey}-${studentId}` ``/`` `group-${componentKey}-${groupId}` ``, so a
  background refetch changes props without remounting for the same target, and `useDraftForm`'s
  seed only runs on mount — the clobbering scenario the suppression mechanic targets cannot occur
  here; (b) a hard redirect on background session-expiry — `authStore.ts`'s `logout()`
  (`window.location.href`) only fires on explicit user-initiated logout or `USER_NOT_FOUND`, never
  on background expiry (that path shows the O3 in-place re-auth overlay and never calls
  `navigate()`). Both of `FormGuardContext.tsx`'s own documented deferred use cases were closed by
  earlier phases choosing a better mechanism, not left undone — recorded here rather than forcing
  a consumer that would add complexity with no remaining failure mode to prevent.
- **The 4 items 9A.7 explicitly deferred to 9A.8 ("live verification deferred", no browser tool),
  all re-confirmed by direct code reading this phase:** (1) `TrackWizardPage.tsx:109`
  `key={track._id}` present — cross-term navigation remounts fresh, can't bleed one track's DOM
  edits into another. (2) Grading-modal draft isolation — the same keying cited in the 7a note
  above. (3) `SemesterPlanWizardPage.tsx`/`IndividualWindowWizardPage.tsx`'s
  `md:h-[calc(100vh-140px)] ... md:overflow-hidden` shell confirmed present in both files (lines
  ~608/624) — mobile scrolls the page naturally, desktop unchanged. (4) `ControlPanelHome.tsx`'s
  single `windowsLoading || tracksLoading` skeleton gate confirmed (one loading transition).
- **Aesthetics pass (O6) on the named highest-traffic surfaces:** `StudentDashboard.tsx` and
  `FacultyDashboard.tsx` (9A.4/9A.5 rebuilds) had almost no motion beyond one page-level fade
  (grepped — 3 hits total in the whole `StudentDashboard.tsx` file); added staggered
  entrance animation to the track-card list, the applications list, and the faculty stat-tile row
  (Tailwind's pre-existing `animate-in`/`slide-in-from-bottom-N` utilities — already used
  elsewhere in the app, not a new dependency) — `GlassCard.tsx` gained an optional `style` prop to
  carry the per-card stagger delay. Student `ApplicationWorkspace.tsx` tabs previously swapped
  content with no transition — added a `key={tab}` cross-fade. `NotificationsPage.tsx` gained a
  page-level entrance fade for consistency with the rest of the sweep. Typography/spacing/color
  consistency on every touched surface is inherited from 9A.3's shadcn convergence (same `Label`/
  `Input`/`Button`/`Badge`/`GlassCard` primitives reused throughout, no ad-hoc styles introduced).
- **Documented viewport test matrix committed:**
  [P9A8_VIEWPORT_MATRIX.md](P9A8_VIEWPORT_MATRIX.md) — every `ROLE_NAVIGATION` route per role plus
  the heaviest named sub-routes, at 360/768/1024/1440, verified by code audit (fixed-px-width grep,
  `grid-cols-N` without a responsive fallback, wide-table-wrapper presence) — the same
  no-browser-tool method every phase since P2 has used, made explicit and exhaustive here per the
  phase's own deliverable. Two genuinely new issues surfaced and fixed this pass (the onboarding
  modal and the grading-modal overflow, both above); every other row is a re-confirmation of
  9A.3–9A.7's already-evidenced responsive work, not a fresh claim.
- **Lighthouse — a real run, with an honest scope limit (advisor gap #2):** production `vite build`
  (3703 modules, clean) + `vite preview`, then a real headless-Chrome Lighthouse run (this
  machine has Chrome/Edge installed) against the **public landing page only** — the rebuilt
  **home pages are auth-gated and could not be Lighthouse-tested live**: there is no way to obtain
  a real logged-in session in this sandbox (Google OAuth requires live browser interaction with a
  real Google account). The default simulated-mobile-throttling run returned a nonsensical
  performance score (32, LCP 72s) — traced to this sandbox's CPU-benchmark calibration being wildly
  skewed, confirmed by rerunning with `--throttling-method=provided` (real machine timing):
  **performance 95, accessibility 98, best-practices 96, SEO 92, LCP 2.3s, TBT 0ms, CLS 0** — a
  genuine result, not fabricated, with the throttling caveat on record. **This does not satisfy
  "Lighthouse/UX spot checks on the rebuilt home pages" as literally written** — substituted with a
  static build audit of those pages instead: 35 lazy route chunks confirm code-splitting held
  through this phase's edits; the root `index-*.js` entry chunk is **944KB / 260KB gzip** — flagged
  here as a **named P9B carry-forward** (bundle-size reduction / further code-splitting), not
  fixed in this phase and not silently dropped. Real authenticated-page Lighthouse runs belong at
  the D26 manual QA gate, where the owner has a live logged-in session against the deployed app.
- **Builds/tests, run repeatedly through execution (not just once at the end):** web
  `tsc --noEmit -p tsconfig.build.json` clean after every file group; web `vitest run` **38/38**
  (unchanged from the 9A.7 baseline — no new frontend unit-test surface, consistent with prior
  sweep phases' own reasoning that UI/composition-only changes over already-tested primitives
  don't need new unit tests); web `vite build` clean, production bundle above. API
  `tsc -p tsconfig.build.json` clean; API jest with `RESEND_API_KEY` blanked (documented sandbox
  condition since P5) — **166/166** (matches 9A.7's ending count exactly; confirmed via
  `git status --short` that this phase touched **zero API files** — all 13 changed/added paths are
  under `apps/web/` or `docs/plan/`).
- **Master plan Phase 9A "Verify" block, run end-to-end (parent P9A row goes DONE on this basis):**
  builds+tests green (above); "form survives background refresh + inactivity cycle without data
  loss" — demonstrated fresh on the onboarding wizard (new this phase) and re-confirmed on the
  grading modals (built in 9A.7, re-verified via the keying argument above) — no browser tool, so
  this is the same code-path verification standard as every prior phase, not a live click-through;
  "responsive test matrix passes at 360/768/1024/1440 for every role with zero horizontal page
  scroll" — `P9A8_VIEWPORT_MATRIX.md`, one real bug found+fixed; "Lighthouse/UX spot checks on the
  rebuilt home pages" — honest partial, see above, real numbers on the public page, authenticated
  pages deferred to D26/P9B with the reason stated, not glossed over.
- ⚠️ **Known gaps carried forward, explicitly not closed this phase:** (1) authenticated-page live
  Lighthouse/browser click-through — no tooling path exists in this sandbox; D26 is the backstop.
  (2) The 944KB main JS chunk — a P9B bundle-optimization candidate, not a 9A blocker. (3) Same
  Supabase-DNS file-upload gap carried since P4/P5 — untouched by this phase, still applies to any
  future upload-path work.

**Manual QA gate (D26) begins now.** Per the master plan: the owner tests every feature
end-to-end (all roles, all flows P0–P9A) on the deployed app; bugs found are logged, fixed, and
verified as 9A follow-up commits; Phase 9B does not start until sign-off is recorded here.

### P9B.1 — Code hardening + R2 storage cutover (2026-07-19, D18/D27)

Executed as one pass at the owner's request (QA gate deferred to after this phase per D27;
the owner runs it next, then purchases plans for 9B.2). Every claim verified by: API
`tsc -p tsconfig.build.json` green, web `build:check` (tsc + vite) green, API jest
**167/167** (20 suites, includes the previously-known Resend-env flake workaround
`RESEND_API_KEY=` per the P5/P5R evidence entries). Evidence:

- **Supabase fully removed (D18):** `@supabase/supabase-js` uninstalled; `config/supabase.ts`
  deleted; `grep -ri supabase apps/` returns only explanatory comments, the migration script's
  legacy-URL parser, and the web `pdfUtils` legacy-URL branch. New `config/r2.ts` (S3Client,
  endpoint `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, region auto) +
  `storageService.ts` rewritten on `@aws-sdk/client-s3`: PutObject uploads into the same
  folder layout, stored refs are `r2://<key>` (private bucket — no permanent public URLs,
  fixing readiness sweep item 4), DeleteObject/HeadObject for delete/exists,
  `downloadObject` for the MoM stamping re-fetch (`meetingService.fetchStoredFile` handles
  both `r2://` refs and legacy Supabase URLs).
- **Presigned downloads with zero frontend changes:** new `middleware/presignFileUrls.ts`
  wraps `res.json` and rewrites every `r2://` string in any response to a time-limited
  presigned GET URL (`R2_SIGNED_URL_TTL_SECONDS`, default 1h); bodies without the marker pay
  one `String.includes`. Legacy Supabase public URLs pass through untouched (D18's
  read-fallback window). Presigned **uploads** (direct-from-browser) deliberately deferred
  to 9B.2 per D27 — server-side multer uploads are fine at 3k and the validation
  (type/size caps) stays server-owned.
- **Migration script:** `pnpm --filter @srm-portal/api migrate-storage [--yes]`
  (`scripts/migrate-storage-to-r2.ts`) — dry-run by default; copies Supabase objects to R2
  under identical keys via public-URL fetch (no SDK), rewrites
  Submission/GroupSubmission/MeetingLog/User fields to `r2://` refs, idempotent
  (HEAD-checks R2, skips non-Supabase values). NOT run in this session — Supabase DNS is
  unresolvable from this sandbox (documented since P4) and the owner's R2 credentials
  didn't exist yet.
- **Auth-path DB amplification (sweep item 1):** `authenticate` is now one cached resolver —
  `roleService.getAuthContext` (new `services/authContextCache.ts`, 60s TTL, 10k-entry
  bound): 1 lean `User.findById` + (students only) 1 lean Group-leader probe cold, **0
  queries warm**, vs 4–5 before; per-request `await import()` removed. Cache invalidation
  hooks on Group save/findOneAndDelete (leadership) and User save/findOneAndUpdate
  (role/coordinator flips) so permission changes apply immediately, not after 60s.
  `getEnhancedUserRole` deleted (auth middleware was its only caller).
- **Submission-ID race (sweep item 2):** `generateSubmissionId` now uses an atomic
  `SubmissionIdCounter` upsert+`$inc` per (track, component) — the projectIdService pattern —
  seeded from the legacy `countDocuments` on first use so existing sequences continue.
  Repo-wide check: no other `countDocuments + 1` ID generator remains.
- **`.lean()` sweep (item 3, targeted):** applied to the auth-path queries, student dashboard
  aggregate (`studentDashboardService`), `getAllStudentSubmissions`, and faculty
  `getSubmissionsWithEvaluations` (its `.toJSON()` spreads dropped accordingly) — the
  hottest read paths; broader opportunistic sweep continues as files are touched.
- **Infra config:** `maxPoolSize` env-driven (`MONGODB_MAX_POOL_SIZE`, default 10 — set 25 at
  9B.2/M10, item 5); Winston file transports now dev-only, production logs to stdout JSON
  for Render capture (item 6); `/api/v1/status/ready` really probes Mongo ping + R2
  HeadBucket behind 2–3s timeouts (item 8); `/status` reports the R2 provider/bucket.
- **Two production bugs found by this phase's audit (not on the sweep list), fixed:**
  (1) missing `app.set('trust proxy', 1)` behind Render's proxy — all anonymous requests
  shared one IP-keyed rate-limit bucket, so login-window bursts would 429 every user at
  once; (2) SIGTERM handler called `process.exit(0)` immediately, dropping in-flight
  requests on every deploy — replaced with a real drain (`server.close` +
  `closeIdleConnections`, Mongo close, 15s force-exit ceiling); `database.ts`'s competing
  SIGINT exit removed.
- **Sentry (item 7):** API — `config/sentry.ts`, initialized before startup, captures all
  5xx paths via the central `errorHandler`; SPA — dynamic-import init in `main.tsx` behind
  `VITE_SENTRY_DSN` (zero bundle cost when unset). Both no-ops without a DSN, same posture
  as the Resend-less notification service.
- **Scheduler leader lock (item 10, D24):** `worker/jobLock.ts` — Mongo
  `findOneAndUpdate` TTL lock (4-min TTL: above cross-instance cron skew, below the 5-min
  shortest job interval), fails open on Mongo errors; wired into `runSafely` so every job
  firing runs on exactly one instance (protects against Render's zero-downtime deploy
  overlap today, second instance after 9B.2).
- **Deferred to 9B.2 (D27):** load tests on paid infra, Redis-backed shared rate limiting
  (only meaningful multi-instance), presigned direct uploads if load tests demand,
  `MONGODB_MAX_POOL_SIZE=25`, D25 worker decision.
- **Cutover completed and live-verified (2026-07-19, post-session):** owner created the R2
  bucket + API token, set env vars on Render, redeployed. Live check —
  `GET /api/v1/status/ready` → `{"ready":true,"checks":{"database":"ok","storage":"ok"}}`,
  the `storage: ok` being a real `HeadBucket` call, not just env-var presence. Migration
  script (`migrate-storage-to-r2.ts`) turned out to be unnecessary: the Supabase project
  held zero files at cutover time, so there was nothing to copy — the owner deleted the
  Supabase account and its env vars outright rather than leave an unused resource around.
  Two platform-level deploy bugs surfaced and fixed in the same pass (both outside this
  phase's original scope, found via the actual Render/Vercel deploy logs): (1) Render's
  dashboard `NODE_ENV` was never set to `production` (unrelated to this repo — a
  pre-existing dashboard gap), which had left `/api/v1/debug/logs` serving unauthenticated
  request/response logs and `/debug/oauth` leaking the OAuth client ID prefix; fixed by
  setting it and confirmed `/api/v1/debug/logs` now 404s. (2) Render's Build Command ran
  `pnpm install --recursive` with no `--frozen-lockfile` and a mismatched global `pnpm@9`
  (repo pins `pnpm@10.20.0`), which silently re-resolved a newer TypeScript than the one
  in the committed lockfile and broke the build (`TS5108: moduleResolution=node10 removed`);
  root-caused and fixed by pinning `typescript` to an exact version (no caret) in every
  `package.json` plus correcting the Build Command. The same lockfile-bypass bug existed
  independently in `apps/web/vercel.json` (`npm install --legacy-peer-deps --ignore-scripts`,
  ignoring `pnpm-lock.yaml` entirely) — switched to `pnpm install --frozen-lockfile`,
  confirmed on the next Vercel build (no more `npm warn deprecated` noise, since Vercel is
  now installing the actually-tested dependency graph). Also fixed in the same pass: a
  stale `site.webmanifest` icon reference (`srm-icon.svg`, deleted pre-rebrand) and three
  route-specific `<link rel="preload">` tags in the single shared `index.html` that were
  firing (and going unused) on every route except their one target route.

### P10 — Cryptographic MoM signatures (2026-07-20, D28)

Full plan/spec in `mom_signing_new_implementation_plan.md`. **Not yet committed** — evidence below
is against the working tree; fill in the commit hash once the owner asks for a commit.

- **`@signpdf/signpdf` (not the deprecated `node-signpdf`)** + `@signpdf/signer-p12` +
  `@signpdf/placeholder-pdf-lib` + `node-forge` + `qrcode` added to `apps/api`; `pdfjs-dist` added
  to `apps/web` (code-split into its own chunk, confirmed via `vite build` output — not in the
  main bundle).
- **`SigningCertificate` model** (`models/SigningCertificate.ts`) — append-only cert-version
  history, partial-unique index enforcing at most one `active` row, never stores private key
  material. Design validated with the Fable advisor before implementation (schema shape, why the
  collection is needed despite PAdES self-validation, rotation-script atomicity). `MeetingLog`
  gained `signingCertificateId` (sparse index) + `momPdfSha256`.
- **`User.signatureUrl` retired** — field, `POST /api/users/me/signature` route, and
  `SignatureCard.tsx` all removed; `apps/web/src/types/index.ts` updated.
- **`pdfStampService.ts` rewritten** (`stampAndSignMom`) — appends the same "Approval Record"
  page (name, timestamp, doc hash, QR to the verify portal) but with no embedded signature image,
  then adds a PAdES (`ETSI.CAdES.detached`) signature placeholder via `pdflibAddPlaceholder` and
  signs with `@signpdf/signpdf` + `P12Signer` against the active cert's `.p12`
  (`signingCertificateService.ts` resolves cert metadata from Mongo + key material from
  `MOM_SIGNING_CERT_P12_BASE64`/`_PASSPHRASE`, fails closed with a clear error if either is
  missing).
- **Cryptographic correctness independently verified, not just trusted** — new
  `__tests__/utils/padesVerify.ts` extracts `/ByteRange`+`/Contents`, parses the embedded PKCS#7
  SignedData with `node-forge`, and checks (a) the `messageDigest` signed attribute matches a
  freshly computed SHA-256 of the ByteRange-covered bytes and (b) the RSA signature over the
  signed attributes verifies against the cert's public key. `__tests__/p10/pdfStampService.test.ts`
  (3/3 passing): valid+independently-verifiable signature, tamper detection (flip one byte inside
  the ByteRange span → `messageDigestMatches` flips to `false`), and rejection of a
  corrupted/encrypted source PDF.
- **`meetingService.approveMom` rewired** to the new pipeline; `MeetingLog.toJSON` now strips
  `momPdfUrl`/`momSignedPdfUrl` (would otherwise get silently presigned by the existing
  `presignFileUrls` middleware — exactly the DOM-exposed link the view-only renderer exists to
  avoid) and exposes `hasMomPdf`/`hasMomSignedPdf` booleans instead. New authenticated streaming
  route `GET /meetings/:id/mom/file?variant=draft|signed` (same participant-based authorization as
  `getMeetingForUser`) replaces the presigned-URL exposure.
- **Verification portal**: `GET /api/v1/public/verify/:docId` (unauthenticated, minimal — approver
  name/date/cert version/doc hash only, no meeting content) + `apps/web` route
  `/verify/:docId` (`VerifyDocumentPage.tsx`).
- **View-only renderer** (`MomPdfViewer.tsx`): `pdfjs-dist` loaded via dynamic `import()`, fetches
  bytes through the authenticated streaming route (never `URL.createObjectURL`), renders
  canvas-only (no text/annotation layer), disables `contextmenu`, burns a per-viewer
  name+timestamp watermark into each page's pixels. Wired into both `student/MeetingsPage.tsx` and
  `faculty/MeetingsPage.tsx`, replacing the old `<a href={momSignedPdfUrl}>` links.
- **Rotation**: `scripts/rotateSigningCertificate.ts` — generates a new self-signed ColabHub cert,
  inserts it `active` first (partial-unique index rejects a second active row), only then retires
  the previous one, audits via `audit()`. Actually run once against the real dev Atlas DB: cert
  v1 generated and confirmed live (`MOM_SIGNING_CERT_P12_BASE64`/`_PASSPHRASE` still need pasting
  into Render for staging/prod — that manual step was **not** done as part of this session).
- **Verify:** API `tsc --noEmit` clean; web `build:check` (tsc + vite) clean, `pdfjs-dist` confirmed
  in its own chunk; `__tests__/p10/*` 3/3 passing; `__tests__/p8/analytics.test.ts` +
  `__tests__/p9a5/facultyDashboard.test.ts` re-run clean (both reference `momPdfUrl` directly on
  Mongoose docs, unaffected by the `toJSON` change); `__tests__/p4/meetings.test.ts` **8/8
  passing**, including the full MoM lifecycle test's real PAdES verification assertions (see
  below).
- **Pre-existing gap found and fixed (unrelated to D28, owner asked for it to be fixed here):**
  `__tests__/p4/meetings.test.ts` failed on `main` before any P10 changes —
  `scheduleSupervisorMeeting`/`scheduleInternalMeeting` throw `APPLICATION_WINDOW_NOT_OPEN` because
  the test never seeded a matching `Window` document; confirmed via `git show
  HEAD:apps/api/src/services/meetingService.ts` that the gating check predates this session. Fixed
  by seeding a real `application`-type `Window` (`startDate` in the past, `trackId`/`termId`
  matching the test's track) in `beforeEach`, matching the pattern already used in
  `p9a4/studentDashboard.test.ts`. All 8 tests now pass, including the MoM cycle test's real
  crypto verification (`verifyPadesSignature` against the buffer captured from the mocked
  `StorageService.uploadFile` call).
- **Outstanding manual steps for the owner** (see mom_signing_new_implementation_plan.md §1.3,
  §4): paste `MOM_SIGNING_CERT_P12_BASE64`/`_PASSPHRASE` into Render for any non-dev environment;
  decide/commit this working tree.
