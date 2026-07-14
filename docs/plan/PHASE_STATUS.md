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
| P4 | Meetings & MoM system | DONE | 2026-07-14 | (uncommitted) |
| P5 | Submissions & grading, DOM-driven | NOT STARTED | — | — |
| P6 | External evaluation engine | NOT STARTED | — | — |
| P7 | Carry-forward + project continuity | NOT STARTED | — | — |
| P8 | Audit UI, analytics, exports, view-only, notifications | NOT STARTED | — | — |
| P9 | UX polish & production hardening | NOT STARTED | — | — |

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
