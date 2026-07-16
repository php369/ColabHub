# P9A.8 — Documented viewport test matrix

**Scope:** every primary nav route per role (`ROLE_NAVIGATION` in
`apps/web/src/utils/constants.ts`) plus the heaviest sub-routes named in the master plan
(coordinator wizards, admin Term Plan wizard, grading modals, master control tabs). Widths:
**360px** (small phone), **768px** (tablet portrait), **1024px** (tablet landscape / small
laptop), **1440px** (desktop).

**Verification method:** no browser-automation tool is available in this environment (standing
condition since P2 — see every phase's own evidence log). Every row below is verified by direct
code reading against the actual rendered class list for each breakpoint — checking for: fixed
pixel widths with no responsive override, `grid-cols-N` (N≥3) without a smaller-breakpoint
fallback, wide tables not wrapped in an `overflow-x-auto`/`WideTableWrapper` container, and modal/
wizard panes that would need more horizontal room than the target width provides. This is the same
method P9A.6/P9A.7 used for their own responsive claims (their evidence logs are the audit trail
for the sweep work; this matrix is 9A.8's own pass plus the live gaps those phases explicitly
deferred here). Live, clicked-through verification is the owner's job at the D26 manual QA gate —
this matrix is the code-level substitute the whole 9A effort has used throughout, made explicit and
complete as this sub-phase's own deliverable.

Legend: ✅ = verified clean by code audit. 🔧 = bug found and fixed *this phase* (see note). — =
route doesn't apply to this width class (e.g. a route that's desktop-only by design has none).

## Student

| Route | 360 | 768 | 1024 | 1440 | Notes |
|---|---|---|---|---|---|
| `/dashboard` (Student home) | ✅ | ✅ | ✅ | ✅ | 9A.4 rebuild; track cards single-column, stat/timeline strips wrap; no fixed widths. |
| `/dashboard/application` (workspace) | ✅ | ✅ | ✅ | ✅ | Tabs wrap (`flex-wrap`); marketplace/group/meetings panes are single-column with `md:` grids inside. |
| `/dashboard/submission` | ✅ | ✅ | ✅ | ✅ | `SkeletonStatRow`/upload cards stack below `md`; no `overflow-x` triggers found. |
| `/dashboard/assessment` | ✅ | ✅ | ✅ | ✅ | DOM component cards stack; `RubricsViewer` is an accordion, not a wide table. |
| `/dashboard/meetings` | ✅ | ✅ | ✅ | ✅ | `TabsList` uses `grid-cols-2 lg:w-[400px]` (2 cols always fits 360px); dialogs `sm:max-w-[500px]` cap width, no fixed sub-panes. |
| `/dashboard/settings` | ✅ | ✅ | ✅ | ✅ | Single-column form, no tables. |
| Onboarding modal (blocking, all roles) | 🔧 | ✅ | ✅ | ✅ | **9A.8 rebuild**: full-height sheet below `sm`, centered card at `sm:` and up. Previously a single fixed `max-w-2xl` form that didn't fit small screens — this phase's own named issue. |

## Faculty / Coordinator

| Route | 360 | 768 | 1024 | 1440 | Notes |
|---|---|---|---|---|---|
| `/dashboard` (Faculty home) | ✅ | ✅ | ✅ | ✅ | 9A.5 rebuild; `grid-cols-2 lg:grid-cols-4` stat tiles (2 cols fits 360px), 2-col action grid collapses to 1 below `lg`. |
| `/dashboard/projects` | ✅ | ✅ | ✅ | ✅ | Card list, no fixed widths (9A.6 sweep). |
| `/dashboard/faculty/applications` | ✅ | ✅ | ✅ | ✅ | Filter bar wraps; roster tables use the wide-table wrapper per 9A.6/9A.7. |
| `/dashboard/faculty/assessment` (grading) | 🔧 | ✅ | ✅ | ✅ | **9A.8 fix**: `SoloGradingModal`/`GroupGradingModal` had an unconditional two-pane `flex` row — Solo's right pane was a hard `w-[400px]` that alone exceeded a 360px viewport, forcing internal overflow. Both now `flex-col md:flex-row` (stacked on phones, side-by-side ≥`md`), matching the same `md:`-only-fixed-height convention 9A.7 already used for the coordinator wizards. |
| `/dashboard/faculty/meetings` | ✅ | ✅ | ✅ | ✅ | Same `grid-cols-2 lg:w-[400px]` tab pattern as student meetings; dialogs capped `sm:max-w-*`. |
| `/dashboard/faculty/panels` (Panel Duties) | ✅ | ✅ | ✅ | ✅ | Schedule table (`min-w-[760px]`) is inside an `overflow-x-auto` wrapper — scrolls horizontally in its own container, page itself doesn't. |
| `/dashboard/control` (Control Panel home) | ✅ | ✅ | ✅ | ✅ | 9A.1/9A.7: cache-backed, single skeleton→content transition; stat row collapses `lg:grid-cols-3`. |
| Control Panel wizards (`SemesterPlanWizardPage`, `IndividualWindowWizardPage`) | ✅ | ✅ | ✅ | ✅ | **9A.7 fix, verified this phase**: shared `md:h-[calc(100vh-140px)] ... md:overflow-hidden` shell confirmed in both files — below `md` the fixed-height/overflow-hidden split no longer applies, page scrolls naturally; `WizardNav`'s step pills already scroll horizontally as a pill row on phones. |
| Control Panel sub-pages (windows, extensions, panels, exports, analytics) | ✅ | ✅ | ✅ | ✅ | 9A.7 sweep — wide-table pattern applied throughout; spot-checked `PanelsPage.tsx`'s schedule table (wrapped) and `ControlPanelHome.tsx`'s skeleton gate. |

## Admin

| Route | 360 | 768 | 1024 | 1440 | Notes |
|---|---|---|---|---|---|
| `/dashboard/admin/eligibility` | ✅ | ✅ | ✅ | ✅ | 9A.7 sweep; upload table wrapped, warning banner `max-w-[420px]` self-contained. |
| `/dashboard/admin/terms` (Term Plan + wizard) | ✅ | ✅ | ✅ | ✅ | 9A.7: `useTermDetail` keyed by `termId`; 7 wizard steps seed local state via one-time initializer (immune to background-refetch clobbering); container capped `max-w-[1400px]` (never a *minimum*, so it compresses fine at 360px). |
| `/dashboard/admin/feedback` | ✅ | ✅ | ✅ | ✅ | `max-w-[1600px]` outer cap only; `truncate max-w-[200px]` badges are text-overflow safety, not layout-breaking. |
| `/dashboard/admin/control` (Control Panel, admin-scoped) | ✅ | ✅ | ✅ | ✅ | Same component tree as coordinator Control Panel — see above. |
| `/dashboard/admin/notification-channels` | ✅ | ✅ | ✅ | ✅ | Simple form/list, no tables. |
| `/dashboard/admin/system` (Master Control) | ✅ | ✅ | ✅ | ✅ | 9A.7: audit log / user management / add-user drawer modules on wide-table wrapper; `ConfirmDialog` replacing the old bespoke inline dialog. |

## View-only

| Route | 360 | 768 | 1024 | 1440 | Notes |
|---|---|---|---|---|---|
| `/dashboard` (View-only dashboard) | ✅ | ✅ | ✅ | ✅ | 9A.7; `SkeletonStatRow` collapses `md:grid-cols-3 lg:grid-cols-5` down to a single column below `md`. |
| `/dashboard/settings` | ✅ | ✅ | ✅ | ✅ | Shared settings page, same as other roles. |

## Shared / cross-role

| Surface | 360 | 768 | 1024 | 1440 | Notes |
|---|---|---|---|---|---|
| Sidebar / `AppLayout` shell | ✅ | ✅ | ✅ | ✅ | 9A.3: drawer under `lg`, liquid-glass indicator untouched (O1) — diff on its component file is whitespace-only, re-confirmed unchanged this phase (no edits made to `Sidebar.tsx`'s indicator in 9A.8). |
| Legal pages (`/privacy`, `/terms`), landing, login | ✅ | ✅ | ✅ | ✅ | P5L; single-column prose, no tables/wide grids. |
| Notifications page/bell | ✅ | ✅ | ✅ | ✅ | `max-w-3xl mx-auto` cap only; list rows are `w-full` blocks. |

## Net result of this phase's own audit

Two concrete, previously-unverified issues were found and fixed by this pass (not merely
re-confirmed from prior evidence): the **onboarding modal** rebuild (this phase's own explicit
scope item) and the **grading-modal fixed-width right pane** (a real overflow bug at 360px,
outside any prior sweep's detection range since grading modals weren't in 9A.6/9A.7's raw-fetch/
empty-state/confirm-dialog audit criteria). Everything else in this matrix is a code-audit
re-confirmation of work already done and evidenced in 9A.3–9A.7.
