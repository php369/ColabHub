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
| D11 | **View-only role (deans/HODs): institute-wide visibility**, one shared dashboard design, zero write ability over portal domain data. Provisioned via a new category in eligibility upload. **Clarified 2026-07-20:** self-scoped profile onboarding (name/contact/department, same first-login wizard every role gets) is an explicit exception, kept for future data-collection value even though the role never writes portal data. Calendar sync and the notification center are personal productivity features this role has no use for (no meetings to sync, no events to be notified of) — both are switched off entirely, GET included, not just their write routes; the bell/connect UI is hidden accordingly. Enforced via `viewOnlyGuard.test.ts`'s allowlist plus per-router role blocks in `routes/googleCalendar.ts` / `routes/notifications.ts`. |
| D12 | **Google Calendar via per-user OAuth consent** (no Workspace service account for now). |
| D13 | ~~True LaTeX under the hood for MoM + report pipelines~~ **REVERSED 2026-07-14 by D20** after P5: server-side TeX was judged not worth the CPU load, infra cost, and deploy complexity. The pipelines built in P4/P5 are dismantled in **Phase 5R**. |
| D14 | **Project ID = admin-defined token pattern**, default `{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}` → e.g. `CAPSTONE_2022_20125_1`. SEQ = nth group joining that faculty for that type in that term. |
| D15 | **JWT secret rotation is Phase 0** (signed prod JWTs were committed in `apps/api/tokens.txt`; never rotated). |
| D16 | **Infra purchases: latest at Phase 9 START** — *amended by D26 (2026-07-15): purchase point is now **Phase 9B start*** (load tests must run on production infra), earlier at owner's discretion — buying early is harmless, it just costs extra months. Plans locked 2026-07-14 (see [Capacity & infrastructure plan](#capacity--infrastructure-plan-2026-07-14)): Render Standard (API; optional second Standard as worker), Atlas M10, Vercel Pro, Cloudflare R2, Resend Pro (~$125/mo at 3k users after LaTeX removal). Exception: the Google OAuth production path is settled by **D21** (personal External app) and executed in **Phase 5L** — free, but submit verification early since review takes ~1 week. |
| D17 | **Resend email**: build the notification service abstraction early (log-only mode); wire real credentials when provided. All features add their email hooks as they're built. |
| D18 | **Cloudflare R2 replaces Supabase Storage** (decided 2026-07-14). Zero egress fees vs Supabase's 250 GB cap + $0.09/GB — grading/panel sweeps make egress the dominant storage cost. R2 is S3-compatible: swap the driver inside `storageService.ts`, move to **presigned URLs** (upload + time-limited download) so file bytes stop transiting Render. Migration lands in P9; Supabase remains until cutover. |
| D19 | **Email budget policy** (decided 2026-07-14): email is for *actionable or deadline-critical* events only; everything else is in-app-only. Per-event-type channel matrix (in-app / email / both) lives in `SystemConfig`, admin-editable. Low-priority events batch into at most one daily digest per user. Deadline reminders go only to users who haven't submitted. Target: stay within Resend Pro 50k/mo at 3k users. |
| D20 | **MoM and reports are manual PDF uploads** (decided 2026-07-14, reverses D13). No server-side document generation, no admin-configured `.tex`/field-spec templates, no TeX runtime. Leader/solo student uploads the MoM PDF; students upload the report PDF (existing type/size validation applies). Faculty MoM approval is recorded digitally (approver + timestamp + audit row); the faculty **signature image** is stamped onto the uploaded PDF with `pdf-lib` (pure-JS, milliseconds — preserves the "signed MoM returned to the group" feature from item 28 without LaTeX). Executed as **Phase 5R**. |
| D21 | **Personal (External) Google OAuth app** (decided 2026-07-14; closes the Internal-vs-External question from D16). Poojan's own Cloud project, consent screen published to Production; Google verification submitted for the sensitive `calendar.events` scope (free, ~1 week). This keeps D2's `patelpoojan308@gmail.com` admin allowlist working (an Internal app would have blocked non-SRM accounts). Requires publicly accessible Privacy Policy + Terms of Service pages on the app's domain — built in **Phase 5L**. |
| D22 | **Fully responsive portal** (decided 2026-07-14): every page must work on phones, tablets, laptops, and desktops. Standing rule for all new UI from now on; a full retrofit audit of P0–P5-era pages runs in P9 (see its responsive task). |
| D23 | **In-app notification center + SSE realtime delivery** (decided 2026-07-15). Notifications get first-class UI in P8: header bell icon with unread badge, dropdown panel (recent ~15), full paginated notifications page, mark-read / mark-all-read / clear-all, deep links to the source entity. Delivery: `GET /api/v1/notifications/stream` (SSE) fanned out via Redis pub/sub; **MongoDB stays the source of truth** — clients fetch unread on connect/reconnect, so missed pub/sub events (Redis restart) cost nothing. Retention: TTL-based purge (read > 90 days, all > 180 days; admin-configurable) keeps the collection well under 1 GB at any scale — M10 is unaffected (~400 B/doc, ≈0.5 GB/yr at 3k users even without purge). In-app and email are separate channels; the D19 matrix decides per event which fire. |
| D24 | **Redis adopted from P8** (decided 2026-07-15): Render Key Value **free** instance (25 MB, ephemeral, same region as the API), env var `REDIS_URL`. Scope: SSE pub/sub fan-out (P8), then shared rate limiting + cross-instance hot-read cache (P9B). Explicitly **not** used for: notification storage (ephemeral + 25 MB) or the scheduler leader lock — the lock stays a MongoDB `findOneAndUpdate` TTL lock (atomic + persistent; a Redis restart losing the lock could double-run cron jobs). The 60s in-process role cache (readiness item 1) also stays in-process — local memory beats a network hop; Redis caching is only for data needing cross-instance consistency. Every Redis-backed feature must degrade gracefully to an in-process fallback when Redis is down: Redis is an accelerator, never a source of truth. |
| D25 | **Worker instance is deploy-ready but evidence-gated** (decided 2026-07-15). P8/P9 build a separate worker entrypoint (`worker.ts`: node-cron jobs, email/digest dispatch, export generation — behind one module boundary, publishing completion events to Redis pub/sub). Launch at 3k with **one** Render Standard (API); post-LaTeX the heavy work (async email, admin exports, ms-level pdf-lib stamping) doesn't justify a second instance up front, and idle SSE connections are cheap. Flip the worker on as a second Standard ($25/mo) if 9B load tests show contention (API p95 > 400 ms during job runs) — a Render-dashboard action, not a refactor. Becomes recommended regardless at 10k. |
| D26 | **Phase 9 split: 9A (UX polish) → manual QA gate → 9B (production hardening & infra)** (decided 2026-07-15). After 9A the owner manually tests every feature end-to-end; bugs found are fixed as 9A follow-ups before 9B starts. Amends D16: **paid infra purchase moves to 9B start** (9A + QA run on existing infra; the free Redis instance arrives with P8 at $0). One accepted re-test: uploads move to R2 presigned URLs in 9B, so upload flows get a short second manual pass after that cutover. *Amended by D27: QA gate deferred to after 9B.1.* |
| D27 | **9B split: 9B.1 (code hardening, no paid infra) → owner QA gate → 9B.2 (purchase + load-test)** (decided 2026-07-19, owner). 9B.1 executes everything that needs no paid subscription: the R2 storage cutover (R2 is pay-as-you-go, already enabled on the owner's Cloudflare account), the readiness sweep's code fixes (auth-path DB amplification, submission-ID race, `.lean()` sweep, env-driven `maxPoolSize`, production log transports, Sentry wiring, real `/ready` probe, scheduler leader lock, graceful SIGTERM drain, `trust proxy`). 9B.2 (after the owner purchases Render Standard, Atlas M10, Vercel Pro, Resend Pro) covers: load tests at 3k/10k profiles on production infra, Redis-backed shared rate limiting (only matters multi-instance), presigned **direct-from-browser uploads** if load tests demand it (presigned *downloads* land in 9B.1), `maxPoolSize` bump to 25, D25 worker decision, cutover checklist. The D26 manual QA gate moves to **between 9B.1 and 9B.2** at the owner's request (2026-07-19) — one QA pass covers 9A polish + the R2 upload/download flows together. |
| D28 | **MoM approval upgraded to cryptographic PKI signatures** (decided 2026-07-20, owner — reverses D20's `pdf-lib` visual-stamp approach *for MoM only*; report PDFs stay on D20's plain-upload flow, out of scope). Faculty approval now PAdES-signs the uploaded MoM PDF (`@signpdf/signpdf` — the maintained successor to the abandoned `node-signpdf`) against a ColabHub-issued certificate, instead of stamping an embedded signature image. `User.signatureUrl` is retired. Cert: self-signed `.p12` for now (free; Adobe shows a "not trusted" banner until the viewer clicks Trust), swappable later for a CA-issued cert — generation script included, dev/staging only, owner handles prod key material. MoM viewing moves from a plain `<a href>` link to a `pdf.js`-canvas "view-only" renderer (text/annotation layers off, no native download/print, per-viewer watermark) served over an **authenticated streaming endpoint** — deliberately not the D18 presigned-URL path, since a presigned URL pasted into a new tab would bypass the canvas renderer entirely. Executed as **Phase 10**. |
| D29 | **Google Calendar connection is mandatory at onboarding** (decided 2026-07-23, owner — reverses D12's "optional, connect whenever" framing for student/faculty/coordinator/admin; view-only stays exempt per D11, its Calendar routes already 403). Calendar sync moved from a nice-to-have to a real dependency once meeting scheduling switched to the organizer-invites-attendees model (single event on the scheduler's calendar, other participants added by email via Google's own attendee/invite flow, not N independent per-participant events). `UserOnboardingModal.tsx` gained a `'calendar'` step; `AppLayout.tsx` gained a narrow route bypass so the OAuth redirect-back page can complete the token exchange mid-onboarding. Confirmed with the owner that all current production users are already connected — no retroactive re-lock for existing accounts, onboarding-only enforcement going forward. The application-phase meeting-request flow was also extended with faculty counter-proposals (accept as-is / propose a different time requiring student approval / schedule a different time immediately) — see the P4 addendum in `PHASE_STATUS.md` for full detail. |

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
- Application-phase **meeting requests** to faculty (students request slots + an optional mode/
  link preference, faculty confirms one, counter-proposes a different time — with or without
  requiring the student's sign-off — or declines; D29) — reuses P4 meeting primitives where
  sensible; if P4 hasn't run, build the minimal request/confirm core here and P4 extends it.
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
  schedule/reschedule/cancel, graceful no-consent degradation. **Superseded by D29 (2026-07-23):**
  connection is now mandatory at onboarding for every role except view-only, and event sync moved
  from N independent per-participant events to a single organizer-invites-attendees event (the
  scheduler's calendar, other participants added by email) with an explicit `SystemConfig.timezone`
  — see the P4 addendum in `PHASE_STATUS.md`.
- **[SUPERSEDED by D20/Phase 5R — built as specified, then removed]** LaTeX MoM pipeline (item 28, D13): stand up the TeX compile service (Docker + tectonic;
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
- **[SUPERSEDED by D20/Phase 5R — built as specified, then removed]** LaTeX report pipeline
  (item 29): admin's report `.tex` template + field spec (with per-field char limits from track
  config) → student form → compiled polished PDF + `.tex`, both stored with the submission.
  Reuses P4 compile service.

**Verify:** with a custom seeded DOM (e.g., 2 internals named "Review-1/Review-2" + external),
grading UI/windows/student views all render the custom names; absent flag produces 0 + stored
reason; report form compiles to PDF + .tex attached to submission; visibility toggle flips student
grade view live.

### Phase 5R — LaTeX removal & manual-upload MoM/reports (D20)
**Objective:** dismantle the P4/P5 LaTeX pipelines and replace both flows with plain PDF upload.
Runs BEFORE Phase 6 (added 2026-07-14 after D13 was reversed).
- **Remove the TeX stack:** delete `texCompileService.ts` and its routes/queue; strip the TeX
  runtime from the Docker/Render build; remove LaTeX-injection escaping utilities; drop the
  `track-templates` storage folder usage.
- **De-template TermTrack:** remove MoM/report `.tex` template + field-spec fields from the
  `TermTrack` schema, the admin Term Plan wizard steps that edit them (P2 stubs + P4/P5 editors),
  and seed v2's template data. Per-field char limits on *remarks/summary text* fields stay (they
  predate templates); template-driven form specs go.
- **MoM flow (replaces the P4 form→compile→preview path):** meeting lifecycle + faculty-marked
  attendance are untouched. Leader/solo uploads the MoM as a PDF (type/size validated, ≤10 MB) with
  an optional short summary text field. Faculty reviews the uploaded file → approve (with stored
  signature image stamped onto the PDF via `pdf-lib` + approval metadata page-stamp) or reject with
  remarks → stamped PDF stored back to the group's records. Attendance remains DB data shown beside
  the MoM, not injected into the document. Notifications/audit hooks carry over unchanged.
- **Report flow (replaces the P5 form→compile path):** submission = manual PDF upload alongside the
  existing GitHub link; the student remarks field (item 14) stays. No generated `.tex`/PDF pair.
- **UI:** replace fill-form/preview/generate screens with consistent upload components (drag-drop,
  progress, replace-before-deadline); student/faculty views show the uploaded file + metadata.
- Update tests (P4/P5 suites covering compile paths), seed script, and PHASE_STATUS evidence.

**Verify:** `grep -ri "latex\|tectonic\|\.tex" apps/` returns nothing functional (docs/comments
aside); admin Term Plan wizard shows no template steps; MoM E2E: upload → faculty approve →
signature-stamped PDF downloadable by group; report E2E: upload + remarks stored with submission;
both builds + tests green; Render build no longer pulls a TeX image.

### Phase 5L — Legal pages, OAuth production prep & dynamic dates (D21)
**Objective:** everything needed to submit the Google OAuth verification (so the ~1-week review
runs in parallel with P6–P8), plus the small date-display fixes. Runs after 5R, before P6.
- **Public Privacy Policy + Terms of Service pages:** real routes (`/privacy`, `/terms`) in the SPA,
  publicly accessible **without login** and survivable on direct load/refresh (verify Vercel SPA
  rewrites serve them). Existing draft text becomes properly structured, clearly documented pages
  (headings, last-updated date, contact email, readable typography, responsive per D22). Content
  must explicitly cover: what Google login data we receive (name, email, avatar) and why; what the
  **Google Calendar scope** does (create/update/delete meeting events on the user's calendar,
  only for portal meetings, revocable anytime); where data lives (Atlas, storage provider, region);
  JWT/session cookies; notification emails; audit logging; retention; user rights/contact;
  third-party subprocessors (Google, Vercel, Render, Atlas, storage, Resend). ToS: eligibility
  (university accounts), acceptable use, IP, termination, liability, governing law (India).
  Institution-specific strings read from `SystemConfig` per standing rules.
- **Wire the links:** login page consent line ("By continuing you agree to…") links to both pages;
  landing-page and app footers link them too. No dead text.
- **Dynamic © year:** login form's static "© 2025 SRM-AP" and any other footer copyright become
  `new Date().getFullYear()`.
- **Dynamic academic year (landing page top-centre):** shared `academicYear()` helper — cycle runs
  **August–May**, so the label rolls over on 1 August: months Aug–Dec of year Y → "Y–(Y+1)", months
  Jan–Jul of year Y → "(Y−1)–Y" (Jan 2027 → "2026-27"). Authenticated surfaces should prefer the
  **active Term's** `academicYear` from the DB when one exists; the helper is the public/fallback
  path. Unit-test the boundaries (31 Jul / 1 Aug / Jan).
- **Operator checklist (Poojan; only-you steps, documented in the phase output):** Google Cloud
  console → OAuth consent screen: app name/logo/support email; homepage URL; privacy + ToS URLs
  (the new pages); authorized domains (verify domain ownership via Search Console); **Publish to
  Production**; submit verification with the `calendar.events` scope justification (what the app
  does with events + link to the privacy section). Login scopes work unrestricted immediately;
  Calendar shows "unverified" warning only until approval lands.

**Verify:** `/privacy` and `/terms` return the pages logged-out, on hard refresh, and on mobile
viewport; login/landing/footer links navigate to them; copyright year renders current year;
academic-year helper passes boundary unit tests and landing page shows the computed cycle;
operator checklist delivered in PHASE_STATUS evidence with the consent-screen fields filled in.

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

### Phase 8 — Audit UI (there exist old audit ui in the admin master control page), analytics, exports, view-only, notifications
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
- **Notification center UI + realtime delivery (D23/D24):** the read side that P0–P7 never built —
  `GET/PATCH /api/v1/notifications` (list, unread count, mark-read, mark-all-read, clear), header
  bell icon with unread badge, dropdown panel (recent ~15), full paginated page with deep links to
  the source entity. Realtime push via `GET /api/v1/notifications/stream` (SSE: heartbeat comment
  every ~25–30 s so proxies keep the stream open; auth via cookie or short-lived token param since
  EventSource can't set headers; unread-fetch on connect/reconnect so missed events backfill from
  Mongo). Fan-out through Redis pub/sub (`REDIS_URL`, Render Key Value free — created now at $0)
  with an in-process EventEmitter fallback when Redis is unreachable. TTL retention per D23
  (read > 90 d, all > 180 d, admin-configurable). Worker entrypoint groundwork per D25: crons +
  email dispatch behind one module boundary (`worker.ts`-ready), publishing events to Redis.
- **Email budget enforcement (D19):** per-event-type channel matrix in SystemConfig (admin UI);
  daily digest batching for low-priority events; deadline reminders target non-submitters only;
  a sent-mail counter surfaced in Master Control so admin sees monthly volume vs the Resend quota.

**Verify:** random mutating endpoints all produce audit rows with correct diffs; export of a
custom-DOM track yields correctly-named columns in CSV and XLSX; view-only user can see everything
and write nothing (verified against guarded endpoints); one real email delivered end-to-end via
Resend (or log-only proof if credentials still pending); notification center: a triggered event
appears in the bell dropdown without a page reload (SSE), unread badge decrements on mark-read,
and the stream keeps working (via fallback + backfill-on-reconnect) with Redis stopped.

### Phase 9A — UX polish (D26)
**Objective:** items 7, 19, 20, 34, empty states, Apple-fast UX. Runs on existing infra — no
purchases here (D16 as amended). Ends at the **manual QA gate** below.

> **Execution decomposition (2026-07-16):** 9A is executed as eight sub-phases **9A.1–9A.8** —
> see [P9A_PLAN.md](P9A_PLAN.md) (current-state analysis + per-sub-phase tasks/verification).
> "Execute phase 9A.n" follows the standard protocol against that document; the parent P9A row
> in PHASE_STATUS.md goes `DONE` only when 9A.8's phase-level verification (this section's
> Verify block) passes.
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
- **Responsive retrofit (D22):** audit every route at 360px / 768px / 1024px / 1440px; fix the
  P0–P5-era pages (wizards, marketplace, grading modals, dashboards, tables) — collapse patterns
  for wide tables (card lists or horizontal scroll containers), touch-target sizing, no horizontal
  page scroll anywhere; documented viewport test matrix per role (student/faculty/coordinator/
  admin/view-only).
- General UI/UX pass (item 34) across the redesigned surfaces.
- While you make UI/UX changes, for all of the previous phases P0-P8, wherever a new component has been added, make use of shadcn styled componets there, like drop down menu, etc for consistency.

**Verify:** builds + tests green; form survives a background refresh + inactivity cycle without
data loss; responsive test matrix passes at 360/768/1024/1440px for every role with zero
horizontal page scroll; Lighthouse/UX spot checks on the rebuilt home pages.

**Manual QA gate (D26):** after 9A is `DONE`, the owner manually tests every feature end-to-end
(all roles, all flows P0–P8) on the deployed app. Bugs found are logged, fixed, and verified as
**9A follow-up commits** — Phase 9B does not start until the owner signs off. Record the sign-off
date in PHASE_STATUS.md.

### Phase 9B — Production hardening & paid infra (D26, split by D27)
**Objective:** 10k-user readiness, load-tested performance, storage migration, paid infra.
**Split (D27, 2026-07-19):** **9B.1** = everything below that needs no paid subscription
(R2 cutover + all readiness-sweep code fixes) — executed before the QA gate. **9B.2** =
load tests, Redis shared rate limiting, paid-infra migration, D25 worker decision — after
the owner purchases plans. The D26 QA gate sits between them.
**Purchase point (D16 as amended by D27):** buy the paid plans at 9B.2 start — load tests must
run on production infra.
- **Readiness sweep (carried over from the 2026-05-11 audits — re-verified still present on
  2026-07-14; details in [Capacity & infrastructure plan](#capacity--infrastructure-plan-2026-07-14)):**
  1. **Auth-path DB amplification:** `authenticate` still fires 4–5 Mongo queries per request
     (`middleware/auth.ts` → `roleService.getEnhancedUserRole` re-fetches the user, then
     `Group.findOne` probes). Collapse to one `User.findById` + short-TTL (60s) in-process role
     cache; derive coordinator from the already-loaded user doc; replace the per-request
     `await import()` with a top-level import. Biggest single lever — ~4× fewer reads portal-wide.
  2. **Submission-ID race:** `submissionService.generateSubmissionId` still does
     `countDocuments + 1` (`submissionService.ts:562-573`) — duplicate IDs under deadline
     concurrency. Reuse the atomic counter pattern already built for `projectIdService` (P1).
     Audit other `countDocuments + 1` ID generators while there.
  3. **`.lean()` sweep** on read-only populate-heavy paths (submission/group/application/
     evaluation/meeting services) — 3–10× cheaper reads.
  4. **Signed URLs:** `storageService` still returns permanent public URLs for student work —
     subsumed by the R2 presigned-URL migration (D18).
  5. **Mongoose `maxPoolSize`** still 10 (`config/database.ts`) → raise to 25 on paid Atlas.
  6. **Logs off ephemeral disk:** drop Winston file transports in production (Render wipes them);
     stdout capture + free-tier sink (Axiom/Better Stack) for retention.
  7. **Error tracking:** Sentry (free tier) wired into API + SPA.
  8. **`/ready` endpoint** that really pings Mongo + storage, separate from `/health`; point
     uptime monitoring at it.
  9. ~~TeX compile queue~~ **Dropped** — LaTeX removed in Phase 5R (D20). Residual check: confirm
     `pdf-lib` signature stamping stays under ~100 ms/doc (it does; no queue needed).
  10. **Scheduler single-run guard:** node-cron fires per instance; before running ≥2 instances
      (API or worker), add a leader lock — MongoDB `findOneAndUpdate` TTL lock **per D24** (stays
      Mongo even with Redis adopted: the free Redis is ephemeral, and a lock lost on restart could
      double-run jobs). Jobs live behind the `worker.ts` module boundary (D25) so activating the
      worker instance is a deploy action, not a refactor.
  11. **Staging environment:** free-tier Render service + Vercel preview as a smoke-test gate for
      production deploys.
  12. **Google OAuth Internal app** under SRM Workspace (removes the 100-user Testing-mode cap and
      Calendar-scope verification) — free, but chase IT early (D16). User said: I am sticking to my personal gmail account, I have submitted the oauth for verification, its currenlty in production mode, so limit is off, and calendar is accessible, its just not verified.
- **Redis-backed shared state (D24):** move rate limiting from the in-process
  `middleware/userRateLimit.ts` store to Redis (shared across instances, survives deploys within
  TTL windows; in-process fallback when Redis is down); add a Redis hot-read cache **only** where
  cross-instance consistency matters — the 60s in-process role cache from sweep item 1 stays
  in-process. Verify SSE fan-out (built in P8) still degrades cleanly with Redis stopped.
- **Hardening:** load test at realistic peaks (window-deadline bursts, upload bursts, SSE
  connection counts at peak concurrency) with k6/artillery at 3k and 10k profiles; index audit
  vs. real query shapes; rate limits tuned; DB backup/restore runbook; uptime monitoring.
- **Storage migration to R2 (D18):** S3-compatible driver in `storageService` (presigned PUT/GET),
  copy existing objects, flip config, keep Supabase read-fallback for one term, then decommission.
- **Paid infra migration (D16 as amended, D25):** per the [Capacity & infrastructure plan](#capacity--infrastructure-plan-2026-07-14)
  — Render Standard ×1 (API; worker as a second Standard only if load tests trigger D25), Atlas
  M10, Vercel Pro, R2, Resend Pro, Redis stays on the free Key Value instance; migrate, re-run
  load tests on production infra, cutover checklist, rollback plan.

**Verify:** load-test report meeting agreed thresholds (p95 latency under deadline-burst scenario,
SSE stable at peak connection count); rate limiting + SSE verified functional with Redis stopped
(fallback path) and restarted; monitoring dashboards live; production deployment serving on paid
tier; short manual re-pass on upload/download flows post-R2 cutover (D26); D25 worker decision
recorded with the load-test evidence.

---

### Phase 10 — Cryptographic MoM signatures (D28)
**Objective:** replace D20/Phase 5R's `pdf-lib` visual signature-image stamp with a real PAdES
cryptographic signature on faculty-approved MoM PDFs, and replace the plain `<a href>` MoM link
with a view-only canvas renderer. Report PDFs are unaffected (D20's plain-upload flow stays).
Full spec: [mom_signing_new_implementation_plan.md](../../mom_signing_new_implementation_plan.md).
Sequencing note: this runs ahead of the still-pending QA gate / 9B.2 load-test phase — owner's
call to prioritize it now; re-run this phase's own manual verification after 9B.2 if timing slips.

- **Certificate:** generation script (`node-forge`) producing a self-signed ColabHub `.p12`
  keystore — run by the coding agent for dev/staging **and** production (owner receives only the
  resulting base64 to paste into Render; no Render API access exists to automate that step, and
  it isn't worth adding one at a twice-a-year cadence). Rotated once per academic Term,
  owner-triggered; history tracked in a new `SigningCertificate` collection (design validated with
  the Fable advisor — see `mom_signing_new_implementation_plan.md` §4) specifically because Render
  env vars are overwritten in place on each rotation, so the DB is the only durable record of
  which cert was live when, needed for incident response on a suspected key leak.
  `MeetingLog.signingCertificateId` links each signed MoM to the cert that signed it. Document the
  swap path to a CA-issued cert.
- **Signing pipeline (`pdfStampService.ts` rewrite):** on `approveMom`, still append the
  "Approval Record" metadata page (name, timestamp, doc hash, QR to a verification route) but
  drop the embedded signature-image step entirely; retire `User.signatureUrl` (schema + upload
  route + `SignatureCard.tsx`). Pass the finished buffer to `@signpdf/signpdf` (not the
  deprecated `node-signpdf`) with the `.p12` key to produce the actual PAdES signature. Reject
  path (facultyNotes required) is unchanged — no signing on rejection.
- **View-only renderer (`web`):** new authenticated streaming endpoint (`GET
  /meetings/:id/mom/signed-file` or similar) that pipes bytes server-side from R2 — **not** the
  existing D18 presigned-URL path, since a presigned URL pasted into a new tab bypasses any
  frontend renderer entirely. Frontend fetches via authenticated `fetch()` → `ArrayBuffer` →
  `pdfjs-dist` (lazy-loaded on the MoM route only, not the main bundle) rendered to `<canvas>`
  with text/annotation layers disabled (no native text-select/copy, no built-in print/download
  toolbar), `contextmenu` disabled, and a per-viewer watermark (name + timestamp) burned into
  each page for leak traceability. Document plainly (in the spec doc, not just in code comments)
  that this deters casual download/print but cannot stop a determined technical user — same
  honesty the original draft plan already had.
- **Verification portal:** minimal `GET /verify/:docId`-style route the QR code links to,
  confirming a doc hash was issued by this system — no signature re-validation UI needed beyond
  that (Adobe/Acrobat does the actual PAdES check for anyone who opens the PDF directly).

**Verify:** unit tests — signing a buffer with `@signpdf/signpdf` produces a structurally valid
PAdES signature; mutating one byte after signing invalidates it. Manual: open a signed MoM in
Adobe Acrobat, confirm the signature panel appears (self-signed trust warning expected and
documented, not a bug); confirm editing the PDF breaks the signature; confirm the web MoM viewer
blocks right-click and the native download/print affordances render inert; both builds green.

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
- **Responsive by default (D22):** every screen built or touched from Phase 5R onward must work at
  phone (~360px), tablet (~768px), and desktop widths — Tailwind mobile-first breakpoints, no
  fixed-width layouts, tables/toolbars collapse or scroll gracefully. The P0–P5 backlog is
  retrofitted in P9.
- Update [PHASE_STATUS.md](PHASE_STATUS.md) at phase end — it is the inter-session trace.

## Capacity & infrastructure plan (2026-07-14)

Supersedes `production_readiness_analysis.md` / `production_readiness_10k_users.md` (2026-05-11
audits of the pre-refactor code). Their still-valid findings were re-verified against the P5
codebase and folded into the P9 readiness sweep; capacity/cost numbers below account for the
refactor's new workloads (TeX compilation, audit-log writes, notification dispatch, exports).

### Load model

**Semester 1 — ~3,000 students (4th years: UROP + Capstone tracks) + ~200 faculty/staff.**
- Onboarding week / novelty spike: most of the cohort logs in within a few days; peak ~400–800
  concurrent, dominated by reads (profiles, marketplace) — cache-friendly.
- Steady state: 30–100 concurrent.
- Deadline bursts (application close, submission windows, grade release): 300–600 concurrent,
  100–300 req/s, plus PDF upload bursts in the last day (bytes go straight to R2 via presigned
  URLs after D18, so uploads barely touch the API). *(TeX compile bursts deleted from this model —
  LaTeX removed in Phase 5R.)*
- With the auth-path fix + `.lean()` (P9 sweep): peak Mongo ops ≈ 600–900/s → fits M10 (~3k IOPS).
  Without those fixes: 2–4× that — which is why the sweep is a launch gate, not optional.

**Year 2 — ~10,000 students, all tracks.**
- Deadline peaks: 1,000–1,800 concurrent, 600–1,200 req/s, 2–4k Mongo ops/s → M20 + 2 API
  instances + shared state in Redis (rate limits, cache, scheduler leader lock) become mandatory.

### Plans to purchase — 3k launch (buy at P9**B** start — D16 as amended by D26)

| Service | Plan | $/mo | Notes |
|---|---|---:|---|
| Render — API | Standard (1 vCPU / 2 GB) | 25 | Always-on; region Singapore. With LaTeX gone (P5R), one Standard instance carries 3k comfortably after the P9 readiness sweep. |
| Render — worker | *optional* Standard | (25) | Was mandatory for TeX; now optional. Exports/email digests are light enough to run in-process at 3k. **D25:** code ships worker-ready (`worker.ts` entrypoint); activate as a second Standard only if 9B load tests show contention (API p95 > 400 ms during job runs). Becomes recommended again at 10k. |
| Render — Redis | Key Value **free** (25 MB) | 0 | Same region as the API. SSE pub/sub + shared rate limits/cache only (D24); ephemeral — never a source of truth, notification storage stays in Mongo. Created at P8, before the paid purchases. Env var `REDIS_URL`. |
| MongoDB Atlas | M10 (AWS Mumbai) | 57 | Continuous backup incl.; audit-log volume is negligible (~1 KB/write). |
| Vercel | Pro | 20 | ToS (commercial use) + 1 TB bandwidth. |
| Cloudflare R2 | pay-as-you-go | ~1–3 | ~30–60 GB/semester stored; **$0 egress** (the whole point — grading/panel sweeps re-download every file several times). |
| Resend | Pro (50k emails/mo) | 20 | Sufficient at 3k **only with D19 policy** (see math below). |
| Sentry, UptimeRobot, Axiom | free tiers | 0 | Error tracking, uptime, log retention. |
| Google OAuth | Workspace **Internal** app | 0 | Removes 100-user Testing cap + Calendar-scope verification. Needs SRM IT — start early. |
| **Total** | | **~$125** (+$25 if worker added) | ≈ ₹10,500 at ~₹84/USD. LaTeX removal (P5R) is what dropped this from ~$150. |

Upgrade triggers: API p95 > 400 ms sustained or RSS > 1.5 GB → Render Pro ($85); Atlas storage
> 7 GB or > 1.5k sustained ops/s → M20; Resend > 40k/mo two months running → Scale.

### Plans — 10k (year 2, buy only when enrollment actually scales)

| Service | Plan | $/mo |
|---|---|---:|
| Render — API ×2 | Pro (2 vCPU / 4 GB) ×2 | 170 |
| Render — worker | Standard | 25 |
| Upstash Redis (or Render Key-Value) | pay-as-you-go / starter | ~10 |
| MongoDB Atlas | M20 | ~117 |
| Vercel | Pro | 20 |
| Cloudflare R2 | ~100–150 GB | ~3 |
| Resend | Scale (100k emails/mo) | 90 |
| Sentry Team + UptimeRobot Solo | | ~33 |
| **Total** | | **~$470** (vs ~$560+ pre-refactor estimate — R2 and the fixed read paths are the savings) |

The old 10k audit priced Render at 2× Pro Plus ($350) against the *unfixed* code (4–5× auth
amplification, no `.lean()`, no caching). With the P9 sweep done, 2× Pro is the right starting
point; autoscale/upsize on evidence, not in advance.

### Resend email math (D19)

3k users, necessary-only policy: window open/close announcements (~8–10 broadcast events/track/
semester ≈ 6–8k/mo), deadline reminders to non-submitters only (~2–4k/mo), transactional
(application decisions, meeting schedule/reschedule, MoM approval, external publish ≈ 5–12k/mo).
**Peak month ≈ 20–35k → Pro (50k) holds.** Without the policy (every event → every member →
email), meeting traffic alone can blow past 50k. At 10k users the same policy lands at 65–115k
peak → Scale (100k) plus digest batching.

### Why R2 over Supabase (D18)

Egress is the only line that scales badly: each submitted file is downloaded 3–6× (supervisor
grading, 3 panelists, student re-downloads, admin exports). At 3k that's ~80–150 GB/mo in grading
months (Supabase Pro includes 250 GB — fine); at 10k it's 200–400+ GB/mo (overage + headroom
anxiety). R2 charges $0 egress, $0.015/GB-mo storage; total bill ~$1–3 vs $25–55. Presigned URLs
also remove file bytes from Render's CPU/bandwidth path. Supabase is used **only** for storage in
this codebase (auth is Google OAuth, DB is Atlas), so nothing else is lost by leaving.

## Known issues

- **HeroUI/Tailwind peer-dependency warning:** HeroUI currently declares a peer requirement of `tailwindcss >=4.0.0`, while this repository intentionally remains on Tailwind CSS `3.4.19`. pnpm reports this as an unmet peer-dependency warning during install. It is not a hard install or build failure: the clean frozen install completed successfully, and the API, web, and shared UI workspace builds all completed successfully with Tailwind 3.4.19. Tailwind 4 migration is intentionally deferred to a separate review.
