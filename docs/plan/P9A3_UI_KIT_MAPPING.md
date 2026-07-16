# P9A.3 — `components/ui` canonical mapping

**Created:** 2026-07-16 · Companion to [P9A_PLAN.md](P9A_PLAN.md) §9A.3 ("shadcn convergence:
... document the mapping (legacy → canonical) in the component index").

The lowercase shadcn-style set is canonical. This table classifies every file in
`apps/web/src/components/ui/` as of this sub-phase. "Migrate in sweep" means the file has real
call sites that 9A.6/9A.7 will move onto the canonical piece — not touched here, per 9A.3's own
scope ("migrate new-in-P0–P8 components ... starting with whatever the layout shell and both home
pages consume").

## Shadcn primitives (canonical, keep)

`skeleton`, `skeletons`, `table`, `tabs`, `dropdown-menu`, `dialog`, `label`, `tooltip`, `popover`,
`checkbox`, `switch`, `select`, `sonner` — pre-existing, unchanged this phase.

**New this phase:** `alert-dialog` (new `@radix-ui/react-alert-dialog` dependency) — canonical
replacement for `window.confirm` and `ConfirmationModal`.

**Reclassified this phase:** `Sheet.tsx` — despite the PascalCase filename, this file is *already*
a correct shadcn-convention primitive (built on `@radix-ui/react-dialog`, `cva`-driven `side`
variants, already responsive at `w-3/4 sm:max-w-sm`). Declared canonical as-is; not renamed
(Windows is case-insensitive on this filesystem — a case-only rename is unnecessary churn for zero
behavior change). Existing consumers (`AddUserDrawer.tsx`, `FeedbackPage.tsx`) already use it
correctly and need no migration. Added to `ui/index.ts`'s barrel export.

## New composed components this phase

- **`EmptyState.tsx`** — canonical empty-state component. Forces a `variant` prop
  (`empty | error | not-yet-open | filtered-out`) so a caller cannot render "empty" copy while
  loading or after a failed fetch (O2). `size: 'sm' | 'md' | 'lg'` — `sm` is a compact inline
  treatment (lists/panels), `md`/`lg` reproduce the rich animated-blob/`GradientBorderBox`
  treatment the legacy empty-state components established (10 themes vs. their 3-6 each).
  Adopted in 3 representative sites (see below); full adoption is 9A.6/9A.7.
- **`ConfirmDialog.tsx`** — thin wrapper over `alert-dialog` with a `ConfirmationModal`-shaped API
  (`title`/`description`/`confirmText`/`cancelText`/`destructive`) to make the sweep-phase
  migration mechanical.
- **`responsive.tsx`** — `WideTableWrapper` (`overflow-x-auto` container for tables wider than the
  viewport) and `TOUCH_TARGET_CLASS` (`min-h-[44px] min-w-[44px]`, WCAG 2.1 AA). No table sites
  exist among the layout-shell/home surfaces touched this phase; adoption on the coordinator/admin
  wide tables happens in 9A.7.

## Legacy empty-state components (5 files — pre-existing, not this phase's invention)

All five share near-identical structure (blob-animated `GradientBorderBox` hero) with `EmptyState`
absorbing that pattern. **Not deleted this phase** — each still has active call sites outside the
3 representative adoptions below; deleting now would break those pages. Mapping for the sweeps:

| Legacy component | Call sites | → |
|---|---|---|
| `components/assessment/AssessmentEmptyState.tsx` | `faculty/AssessmentPage.tsx`, `student/AssessmentPage.tsx` | `EmptyState` (size="md"/"lg") |
| `pages/faculty/components/MeetingEmptyState.tsx` | `faculty/MeetingsPage.tsx`, `student/MeetingsPage.tsx` (1 of 2 sites already migrated this phase) | `EmptyState` |
| `pages/student/components/SubmissionEmptyState.tsx` | `student/SubmissionPage.tsx` (×3) | `EmptyState` variant="not-yet-open" |
| `pages/faculty/components/PhaseEmptyState.tsx` | `faculty/ProjectsPage.tsx` | `EmptyState` variant="not-yet-open" |
| `pages/faculty/components/ActiveProposalEmptyState.tsx` | `faculty/ProjectsPage.tsx` | `EmptyState` variant="empty" (has a custom CTA layout — audit on migration, don't transplant blindly) |
| `pages/faculty/components/ApplicationEmptyState.tsx` | (application workspace) | `EmptyState` variant="not-yet-open"/"empty" depending on call site |

## Legacy PascalCase design components (kept — domain widgets, not shadcn-replaceable)

`Button`, `Badge`, `Card`, `Input`, `Textarea`, `Progress`, `ProgressIndicator`, `Breadcrumb`,
`NumericStepper`, `Separator`, `AnimatedCounter`, `QuickActionCard`, `RichTextEditor`,
`GlassCard` (~15 importers — out of scope for 9A.3, sweep candidate), `GlowButton`,
`GradientBorderBox` (now also used by `EmptyState`), `CustomCursor`, `TiltedCard`, `Loader`,
`ISTClock`, the date-picker family (`CustomCalendar`, `CompactDatePicker`,
`CompactDateRangePicker`, `RangeCalendarUI`, `MeetingDateTimePicker`, `TimeScroller`) — these are
this app's own design language / domain widgets, not shadcn primitives with a canonical
replacement. No migration target; kept as-is.

## Migrate in sweep (9A.6/9A.7)

- **`Modal.tsx` / `ConfirmationModal.tsx`** → `dialog` / `alert-dialog` + `ConfirmDialog`. 14
  existing `ConfirmationModal` call sites (grep, 2026-07-16) outside this phase's scope —
  `ControlPanelHome`, `PanelsPage`, `ManageWindowsPage`, `PathChoice`, `MyApplications`,
  `faculty/AssessmentPage`, admin `TermPlan` (`ReviewStep`, `TermDetailPage`, `TermListPage`),
  `GroupCard`, `ApplicationPhasePage`, `Modals/DeleteConfirmationModal`. Each needs its own
  `open`/`onOpenChange` state wiring, not a mechanical find-replace.

## Explicitly not converged

- **`CommandPalette.tsx`** — exported from `ui/index.ts` but **zero consumers anywhere in the app**
  (grep, 2026-07-16). Not a shadcn-convergence target (no `cmdk` dependency installed, no reason to
  add one for an unused component) — flagged as a dead-code removal candidate for 9A.8's "dead UI
  removed" sweep, not touched here.

## Representative `EmptyState` adoptions this phase (O2 audits)

1. **`pages/dashboard/StudentDashboard.tsx`** — "No applications yet" → `EmptyState
   variant="empty" size="sm"`. Condition audit: `DashboardPage.tsx` gates on
   `dashboardQuery.isLoading` (skeleton) before this component ever renders, but previously had
   **no** `isError` branch — a failed fetch fell through to `dashboardData=null` and every card
   (including this one) silently rendered its "empty" copy for the wrong reason. Fixed: added an
   `EmptyState variant="error"` branch with a retry action in `DashboardPage.tsx` itself, so by the
   time `StudentDashboard` renders, `empty` is only ever shown once loading/error are ruled out.
2. **`pages/notifications/NotificationsPage.tsx`** — same bug class: `isLoading` was handled,
   `isError` was not (a failed list fetch defaults `items` to `[]`, previously indistinguishable
   from a genuinely empty inbox). Added the `error` branch with retry; `window.confirm('Clear
   all...')` replaced with `ConfirmDialog`.
3. **`pages/student/MeetingsPage.tsx`** — "upcoming" tab. This page is still on raw
   `useEffect`/`useState` (query migration is 9A.6 scope), but `fetchMeetings()`'s catch block
   only toasted and left `meetings=[]` — same empty/error conflation. Added a `meetingsError` flag,
   consulted before the empty-vs-error branch. The "past" tab's `MeetingEmptyState` instance is
   left as legacy (same underlying data, lower priority — full page migration in 9A.6 will unify
   both tabs at once).

`window.confirm` app-wide: 2 sites found (`StudentDashboard.tsx`, `NotificationsPage.tsx`), both
migrated. `grep -rn "window.confirm" apps/web/src` now returns only this doc's own prose mention.
