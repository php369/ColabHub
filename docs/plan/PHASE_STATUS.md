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
| P2 | Config-driven windows, wizards & term lifecycle | NOT STARTED | — | — |
| P3 | Application phase overhaul | NOT STARTED | — | — |
| P4 | Meetings & MoM system | NOT STARTED | — | — |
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
