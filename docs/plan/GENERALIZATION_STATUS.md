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
| W1 | Faculty window visibility (application/submission/assessment) | DONE | 2026-08-06 | pending commit |
| W2 | Grade-release fix (window removal + real visibility leak + GD3 enforcement gaps) | DONE | 2026-08-06 | pending commit |
| G0 | Institute model + auth-path institute resolution | NOT STARTED | — | — |
| G1 | Scoping infrastructure (denormalization + shared frontend context) | NOT STARTED | — | — |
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
