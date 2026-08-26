# Window sequencing + home page revamp

Two phases, in order. Phase 1 makes "exactly one window is open per track" a guarantee instead of a
convention; Phase 2 rebuilds every role's home page on top of that guarantee. **Phase 2.1** (polish)
follows owner Phase 2 landing — density, skeletons, empties, timeline scroll, layout — before
Control Panel work resumes. Track status in `PREMIUM_UX_STATUS.md`.

## Context

Every role's home page currently opens on numbers that don't help anyone act. Global admin, institute
admin and coordinator all render the identical `StatsCards` block (four stat tiles, programme
distribution, operational-health donuts, an active/upcoming windows list) fed by
`GET /control/stats` — a coordinator running a term day-to-day sees exactly what an institute admin
checking in monthly sees. Faculty and student homes open on four vanity tiles above the content that
actually matters.

The replacement centres on one **shared track card** — the existing track picker + term timeline +
mark distribution — extended with a **phase block** showing only what is happening in that track
*right now*, reused across global admin, institute admin, coordinator and faculty, differing only in
scope (whole institute vs. just me).

That phase block is only meaningful if at most one window is open per track at a time. Today the
Semester Plan wizard enforces that chain ("Application phase must start after Proposal phase ends",
"Assessment must start after Submission ends") but **the API does not** — so the guarantee is a
convention that individual window creation/editing can break. Hence Phase 1 first.

Two other findings shaped this plan:

- **The faculty timeline is genuinely wrong today.** `buildTrackPathSteps` does
  `.filter(w => w.windowType !== 'proposal')` and `getStudentWorkflowSlots` is commented
  "proposal is faculty-only" — so faculty are shown the *student* path and never see the proposal
  window. Since proposal is now wanted for students too, this becomes one shared fix, not two variants.
- **There are no existing production windows.** The data is fresh, so no migration, backfill, or
  pre-enforcement cleanup is required — but enforcement should land before real scheduling data
  accumulates.

---

# Phase 1 — Window sequencing enforcement

## Current holes

Four window write paths exist; three have no overlap check:

| Path | Overlap check |
|---|---|
| `POST /control/windows` | Same `windowType` + `componentKey` only |
| `PUT /control/windows/:id` | None |
| `POST /windows` | None — calls bare `createWindow()` |
| `PUT /windows/:id` | None |

`PUT /windows/:id` additionally calls `updateWindow()` → `findByIdAndUpdate`, which **bypasses
Mongoose pre-save hooks**, so the model's `endDate > startDate` validator and the `isActive`
recompute never run on that path. An end-before-start window can already be persisted today.

Enforcement therefore lives in **one shared validator in the service layer**, called by every path
(including the two new actions below), never in the routes.

## The invariant (per track)

1. **One window per (track, windowType, componentKey).** Reopening edits the existing row; it never
   creates a second. Proposal/application carry no component → one each per track.
2. **No two windows on a track may overlap at all**, regardless of type/component. Subsumes the
   existing same-type check; this is what makes "only one open at a time" true.

Deliberately **not** enforced: phase ordering. Reopening backwards (submission after assessment
began) is a required workflow, so order stays a wizard-time convention.

Validation must compute open/closed from **dates** (`classifyWindow`), never the stored `isActive`
flag, which goes stale until something saves the row or `updateWindowStatuses()` runs.

## Reopen semantics — window "runs" (schema change)

Extending `endDate` cannot work: submission Feb 1–10, assessment Feb 11–15 (just ended now, Feb 15);
extending submission's end to Feb 18 makes it Feb 1–18, overlapping assessment. Rule 2 rejects it.

So **reopen moves the window to now** and **archives the previous interval**, giving each window a
history of runs: `Run 1: 1–10 Feb, Run 2: 15–18 Feb`.

**Terminology:** these are *runs*, not "phases" — `proposal`/`application`/`submission`/`assessment`
are already the phases everywhere in this codebase, and overloading the word would undo exactly the
clarity the phase block is meant to create.

**Schema addition to `Window`** (optional, append-only, oldest first):
```ts
previousRuns?: Array<{ startDate: Date; endDate: Date }>;
```

`startDate`/`endDate` keep their exact current meaning — **the current run**. This is the property
the whole design rests on, and it was verified by sweeping every consumer: `classifyWindow` in
`facultyDashboardService.ts` and `gradeReleaseEligibilityService.ts`, the `/stats` upcoming-deadline
query in `control.ts`, `deadlineReminderService.ts`'s `window.endDate`, and `windowEnforcement.ts`
via `isWindowActive`. **None of them need history, so all keep working untouched.** Optional field,
no migration, no backfill.

Reopen: push `{startDate, endDate}` onto `previousRuns`, then set `startDate = now`,
`endDate = chosen`.

**Three semantics to hold to:**

1. **Overlap validation ignores `previousRuns`.** History is a record, not a gate — validating
   current-vs-current is the only rule that stays coherent, otherwise reopening becomes progressively
   impossible as history accumulates.
2. **Reopen is valid only when the window is `closed`.** Open → nothing to reopen. Upcoming → edit it
   instead. Keeps Reopen and End-now non-overlapping.
3. **Edit ≠ reopen.** Editing an ended window's dates (which coordinators can now do) corrects the
   current run in place and does *not* push a run. Only the explicit Reopen action archives.

**One consequence to be explicit about:** if a window is ended early via End-now and then reopened,
the archived run records what *actually* happened (1–8 Feb), not what was originally scheduled
(1–10 Feb). That is the intended reading — the run log is a record of when the window was genuinely
open. The original schedule remains in `AuditLog`.

**Display:** the window card shows the current run prominently, with prior runs listed beneath
(`Run 1 · 1–10 Feb`) and a "Reopened" badge when `previousRuns` is non-empty.

## New actions

**`POST /control/windows/:id/end`** — sets `endDate = now`.
- Valid only while the window is open. Upcoming → 400 "this window hasn't started — edit or delete
  it instead" (prevents writing end < start). Already ended → 400/no-op.
- **UI: the End-now icon sits alongside edit/delete on the window card and is disabled (not
  clickable) unless that window is currently open**, matching the existing disabled-affordance
  pattern already used for `canEdit`.
- Audited.

**`POST /control/windows/:id/reopen { endDate }`**
1. If another window on that track is currently open → 400 naming it: *"End CLA-1 Assessment first —
   only one window can be open at a time."*
2. Validate against future windows (rule 2).
3. Archive the current run, set `startDate = now`, `endDate` as given. Audited.

## Error shape

Overlap rejections must be actionable, not just "overlap": include the conflicting window's
type/component label, its start, and the latest permitted end — e.g. *"CLA-1 Submission can run
until 18 Feb 09:00, when CLA-2 Submission opens. Choose an earlier end, or reschedule CLA-2
Submission."* Never auto-shift another window; silently moving a coordinator's plan is worse than
refusing.

## Also in Phase 1

- **Coordinator may edit ended windows.** Frontend-only gate at `WindowCard.tsx:22` —
  `const canEdit = !hasEnded || isAdmin`. Backend already permits it.
- **Fix `PUT /windows/:id`** to load-modify-save (or run validators + recompute `isActive`) so it
  stops bypassing the model's hooks.
- **Remove dead code:** `WindowService.deleteEndedWindows()` (deletes *every* ended window) and
  `getEndedWindowsCount()` have **zero callers** — no route, no cron. They are unrelated to the
  working inline delete (`deleteWindow` → `DELETE /windows/:id`) and bulk delete (`deleteWindows` →
  `DELETE /windows/bulk`). Delete them rather than leave a live footgun that would wipe run history.
- **No unique DB index** for rule 1 — application-level enforcement in the shared validator is
  sufficient and keeps the model change to one optional field.

## Phase 1 verification

- Both builds green.
- Rejects: overlapping create, overlapping edit, duplicate (track, type, component), end-before-start
  through `PUT /windows/:id` (the path that currently allows it).
- End-now on an open window truncates it; on an upcoming window it is refused and the UI shows the
  icon disabled.
- Reopen with another window open is refused and names that window; reopen colliding with a future
  window returns the latest permitted end; a clean reopen archives Run 1 and starts Run 2.
- Wizard-generated plans still save unchanged (the chain it produces already satisfies both rules).

---

# Phase 2 — Home page revamp

## Decisions locked

1. **`StatsCards` is retired entirely** — removed from global admin, institute admin and coordinator.
   That takes out the four stat tiles, programme distribution, operational health, and the
   active/upcoming windows list in one go.
2. **Four-tile rows come off faculty and student homes too** (`MetricTile` row on faculty,
   `StudentMetrics` on student). The four detailed *section* cards on faculty (MoM review, meetings,
   applications, panel duties) stay — those are what coordinator also inherits.
3. **Proposal becomes the first step of the term path for every role, students included.** Rationale:
   a student seeing that proposals are open/underway is useful — e.g. when a student and faculty have
   agreed on a project offline, the student knows to remind them to list it.
4. **One phase block, not five.** The card shows the phase of the single currently-open window for
   the selected track. If none is open, it falls back to that **same track's** most recently ended
   window. If that track has never had a window close, it shows an empty state.
5. **Meetings is a persistent block**, shown alongside whichever phase is active — it has no window
   of its own, so it never competes for the "active" slot.
6. **Submission and assessment blocks are scoped to the specific component** whose window is open.
7. **Scope modes**: global admin and institute admin see institute-wide totals; faculty sees only
   their own; coordinator gets a toggle (defaults to **Total**). Institute admin gets no toggle —
   they aren't a faculty member.
8. **Faculty's always-visible grading-progress panel is replaced** by the phase block. Outside an
   open assessment window they see the last finished phase instead.

## Shared building block: the Track Card

Used by global admin, institute admin, coordinator and faculty. Same component, different scope.

**Always present:**
- Track picker (existing `TrackPickerSelect`)
- Term path timeline (existing `TrackPathTimeline`) — **now starting at Proposal**
- Mark distribution (existing `TrackDomCard`)
- Meetings block (persistent): average meetings per accepted application, and how many accepted
  applications — solo or group — have had no supervisor meeting in 3 weeks, clickable to see which

**Plus exactly one phase block**, for the track's currently-open window:

| Open window | Total scope shows | "Me" scope shows |
|---|---|---|
| Proposal | How many faculty have listed ≥1 project, click → who | How many projects *I* listed; if zero while the window is open, an action-needed prompt to propose one |
| Application | Pending / accepted / rejected | My pending / accepted / rejected |
| Submission (that component) | Groups + solo students submitted, out of total | Submitted among the units I supervise |
| Assessment (that component) | Students marked out of total, plus whether marks are released for that component | My students marked out of my total |

Fallback order: open window → that track's most recently ended window → empty state.

## Global Admin home

1. **Money and growth row** — revenue this month with trend vs last month (summed from paid
   `PaymentRecord`s, stored in integer paise), active institute count with delta vs last month, and
   weekly active users.
2. **Institutes needing attention** — a list of clickable rows (not a picker), one per institute with
   a problem: payment overdue, suspended for non-payment, awaiting DNS setup. Each row opens that
   institute.
3. **Onboarding funnel** — aggregate across all institutes: how many are sitting at each stage of
   sign-up, as a stepper/progress display.
4. **Institute card** — a single page-level institute picker drives the page; inside the card, a
   **track picker** (an institute can run several active tracks). Shows that institute's user count,
   active terms and new signups in the last week, plus the full Track Card above (timeline, mark
   distribution, phase block, meetings) at Total scope.

## Institute Admin home

- **Billing card** — plan, seat limit, next billing date, status badge in plain words (Active,
  Payment overdue, Awaiting DNS setup).
- **Recent activity line** — new accounts this week.
- **Track Card**, institute-wide, Total scope, no toggle.

## Coordinator home

- **Track Card** with a **Me / Total toggle**, defaulting to Total. Toggling to Me shows the same
  phase block scoped to the coordinator's own faculty work, exactly as faculty see it.
- **Faculty section cards** — pending MoM review, upcoming meetings, pending applications, panel duties.
- **Overdue check-ins** — how many of their accepted applications (solo or group) have had no meeting
  logged in 3 weeks; click to expand the list with each one's last-met date.

## Faculty home

- **Track Card**, Me scope only, no toggle. Its phase block **replaces** the current
  "grading progress per component" panel.
- **Four stat tiles removed** from the top; the four detailed section cards stay.
- **Overdue check-ins**, same as coordinator.

## Student home

- **Four metric tiles removed** (`StudentMetrics`).
- **Timeline now starts at Proposal**, so students can see whether projects are being proposed, are
  open for proposals, or haven't started.
- **New "Your results" card** — appears once marks are released for that track, showing the score per
  component and the total. Only rendered when the coordinator has allowed students to see internal
  marks (already enforced server-side by `getStudentOwnEvaluation`).
- Everything else unchanged: priority action banner, panel card, track workspace, applications.

## Cross-cutting rules

- **3 weeks** is the staleness threshold for "no meeting logged", as a single shared constant used by
  both the Track Card's meetings block and the faculty/coordinator overdue check-ins tile.
- **`Application.status: 'released'` is excluded** from application counts — it's an internal
  auto-cleanup status, not a real state to show an admin.
- **Submission counts per unit, evaluation counts per student.** A group of four submits once but is
  marked four times; these denominators must never be merged, and labels must say which is which.
- **Meeting and roster logic covers solo accepted applications, not just groups.**
- **Name lists are capped** (50) with a "and more" indicator.
- **No hardcoded institution specifics** — track names, components and labels all read from
  `TermTrack`/DOM config.
- **Copy tone per role** — oversight for global/institute admin and coordinator, task-and-action for
  faculty, plain and reassuring for students. Copy pass per dashboard as it lands, not deferred.

## Phase 2 verification

- Both builds green.
- Timeline checked on all five roles — proposal appears first everywhere, and student's existing
  steps are unchanged after it.
- Phase block exercised against: an open proposal window, an open submission window, no open window
  but a closed one, and a track with no windows at all (empty state).
- Me vs Total toggle on coordinator changes the numbers; faculty shows the same figures as
  coordinator's Me mode.
- Visual pass on port 5173 per CLAUDE.md, after API changes are deployed.

---

# Phase 2.1 — Home page polish (current priority)

**Prerequisite:** Phase 2 structural revamp landed (Track Card, role-specific homes, `StatsCards`
retired). Owner review (2026-08-26): layout direction is right but density, empty states, skeletons,
timeline scroll, and several role-specific surfaces need a professional polish pass before any
Control Panel work resumes.

**Deferred until Phase 2.1 is accepted:** Control Panel premium pass (hub, windows, wizards, panels,
extensions, exports, analytics, grade release). Bug fixes that block daily use (e.g. Create Window
Lenis wheel scroll, query-key collision on faculty Projects) ship with Phase 2.1 only if still
reproducible on current code.

## Locked decisions (Phase 2.1)

| # | Decision |
|---|----------|
| H2.1 | **Space-efficient metrics** — number-only KPI strips (revenue, institutes, WAU, billing status, signups) use compact inline/chip layout, not full `SurfaceCard` hero tiles. Reserve card height for content that needs context or action. |
| H2.2 | **Sign-up pipeline** — replace the plain count + chevron row with a visual funnel/stepper (stage labels, proportional bars or connected steps, optional highlight on the bottleneck stage). Must read at a glance on mobile. |
| H2.3 | **Global admin** — remove the "Manage" link beside the institute picker on Institute detail; navigation to institutes registry stays elsewhere in nav. |
| H2.4 | **Empty states** — every home empty/fallback uses the established contract: `DashedEmptyRegion` / centred `EmptyState` inside `StudentPageRoot`/`PageEmptyRegion` where page-level; subsection empties title-less and full-bleed dashed. No bare text, no `return null` while loading. |
| H2.5 | **Timeline scroll** — `TrackPathTimeline` is **native horizontal scroll on all viewports** (touch, trackpad, mouse wheel with `data-lenis-prevent`). Remove desktop arrow buttons. Edge fades are optional and must not clip the first/last step when scrolled flush to start/end. |
| H2.6 | **Track picker always visible** — `TrackPickerSelect` renders even when only one track (admin institute card, institute admin, coordinator, faculty, student). Student options = enrolled tracks only; single enrollment still shows the one-item dropdown. |
| H2.7 | **Per-role home skeletons** — replace generic `SkeletonStatRow` with shaped shells mirroring each role's real layout (no title flash, no pop-in cards). Institute admin billing + recent-activity cards skeleton **in place** while their queries load — never `return null` then appear. |
| H2.8 | **Layout rethink** — reorder sections per role for first-login clarity (see below). Less vertical noise; group related actions; primary Track Card remains the hero for institute-scoped roles. |

## Per-role layout targets

### Global admin
1. Compact money/growth strip (3 KPIs, one row on desktop).
2. Needs attention list (only when non-empty).
3. Sign-up pipeline funnel (redesigned).
4. Institute detail: picker + compact institute stats row + **Track Card** (no Manage CTA).

### Institute admin
1. Billing + recent activity as **compact paired cards** with matched skeletons.
2. Track Card (institute-wide, Total scope).

### Coordinator
1. Track Card with Me/Total toggle (picker always shown).
2. Faculty worklist sections below (existing `FacultyActionCards`).

### Faculty
1. Track Card (Me scope, picker always shown).
2. Four section cards below.

### Student
1. Priority action → panel card → Track workspace (picker always shown for enrollments) → applications.
2. Results card when marks released (unchanged logic).

## Phase 2.1 tasks (execution order)

**H2.1a — Shared primitives**
- `TrackPathTimeline.tsx` — scroll-only UX; fix fade/clipping at scroll origin.
- `TrackCard.tsx` — always show track picker; tighten header density.
- `TrackPickerSelect.tsx` — verify single-option UX (dropdown still opens, shows current track).
- New `apps/web/src/pages/dashboard/homeSkeletons/` — `AdminHomeSkeleton`, `InstituteAdminHomeSkeleton`, `CoordinatorHomeSkeleton`, `FacultyHomeSkeleton`, `StudentHomeSkeleton`.

**H2.1b — Global admin** (`AdminDashboard.tsx`)
- Compact KPI strip; funnel redesign; remove Manage button; wire `AdminHomeSkeleton`; empty states.

**H2.1c — Institute admin** (`InstituteAdminDashboard.tsx`)
- Billing/recent-activity skeletons in grid; compact cards; `InstituteAdminHomeSkeleton`.

**H2.1d — Coordinator + faculty** (`CoordinatorDashboard.tsx`, `FacultyDashboard.tsx`)
- Role skeletons; track picker fix; empty/error gates.

**H2.1e — Student** (`StudentDashboard.tsx`, `TrackWorkspace.tsx`)
- Enrolled-track picker always; skeleton; empty states aligned with faculty/student V4 pattern.

**H2.1f — Verify**
- `pnpm --filter web build:check` green.
- Live verify 5173 + `__viewport.html` (390/768/1024/1440), light + dark, all five roles.
- Explicit: timeline scroll without arrows; scroll to start shows first step fully (no fade clip); institute admin no card pop-in.

## Out of scope (Phase 2.1)

- Control Panel subtree polish (deferred to **Phase CP** below).
- V6 fleet / Master Control / Term Plan (unchanged).
- Backend/schema changes unless a skeleton or empty state exposes a missing API field.

---

# Phase CP — Control Panel premium pass (deferred)

Resume after Phase 2.1 is `DONE` in `PREMIUM_UX_STATUS.md`. Scope unchanged from the 2026-08-22
coordinator premium plan: hub tiles, windows list/modals, wizard chrome, panels, extensions, grade
release, exports, analytics — inherit student/faculty contract (`SurfaceCard`, bare headers,
`toastAfterClose`, Dialog blur, calm skeletons). Partial work may already exist on branch; re-verify
against owner acceptance before marking done.
