# ColabHub visual design refresh — master plan

**Status tracking (canonical execution trace):** [DESIGN_REFRESH_STATUS.md](DESIGN_REFRESH_STATUS.md)
— before executing phase N, verify phase N−1 is `DONE` there and spot-check its evidence bullets.
**Design system (canonical tokens/patterns):** [../design/SIGNAL_DESIGN_SYSTEM.md](../design/SIGNAL_DESIGN_SYSTEM.md).

This is a **separate track from the backend production refactor** in `MASTER_PLAN.md`/
`PHASE_STATUS.md` (P0–P10). That refactor is functionally complete (P10 DONE; only P9B.2 and the
QA gate remain). This plan does not touch backend logic, schema, or the API's business rules —
it restyles the frontend. Do not conflate the two phase-numbering schemes (`P*` = backend
refactor, `D*` = this design refresh).

## Protocol (same as MASTER_PLAN.md)

1. Read this file's locked decisions and the target phase's scope.
2. Read `SIGNAL_DESIGN_SYSTEM.md` for the tokens/patterns to apply.
3. Check `DESIGN_REFRESH_STATUS.md` — confirm the prior phase is `DONE`, spot-check its evidence.
4. Execute the phase.
5. Verify: `pnpm --filter web build:check` (tsc) must stay green. For any visually-touched route,
   run the dev server and **actually look at it** (dev-login method below) — this is a UI project,
   code-reading/tsc-only verification is not sufficient, unlike some backend-refactor phases.
6. Append an evidence entry to `DESIGN_REFRESH_STATUS.md`, mark the phase `DONE`, before starting
   the next phase or ending the session.

## Locked decisions (do not re-ask the user these)

- **R1** — Direction is **Signal** (final; Charter/Vector/Hybrid explored and dropped).
- **R2** — This is a restyle, not a rebuild: every page's real features, sub-tabs, forms, filters,
  and content stay exactly as they are. Only typography/color/spacing/motion/chrome change.
- **R3** — Web is primary, but mobile must reach full parity in the same pass per page — no
  separate later mobile phase, no responsive glitches.
- **R4** — Landing/login imagery: reuse existing assets, repaletted — do not regenerate new
  illustrations (see design-system doc's "Landing & login imagery" section). Mobile login needs a
  new illustration solution (currently has none).
- **R5** — Legal pages (`apps/web/src/pages/legal/**`) are in scope for the restyle.
- **R6** — Five roles: `admin`, `view-only`, `student`, `faculty`, `coordinator`. `coordinator` is
  `faculty` + `isCoordinator` flag (not a stored base role, per `authService.ts`) — its page set is
  faculty's set **plus** Control Panel, not a separate design.
- **R7** — Every role has a shared Profile + Settings page (accessed via sidebar bottom profile
  tab) and a sign-out action — one implementation, not per-role variants.
- **R8** — Feedback floating button (bottom-right) and notification icon (top-right) are in scope;
  notification icon is explicitly open to redesign (appearance, actions, animation).
- **R9** — The loading-flicker bug is in scope. Prime suspect per `P9A1_FLICKER_NOTES.md` Class 5:
  `App.tsx`'s `isCheckingAuth` full-tree unmount, possibly re-triggering on background token
  refresh during navigation post-refresh (not just initial load) — that note's fix work was
  verified by code-reading/tsc only, **never a live browser click-through**. This needs real
  verification, not another code-only pass.
- **R10** — `framer-motion` (`^12.23.24`) is already a core, load-bearing dependency — 50 files
  import it directly, including `AppLayout`, `Sidebar`, `NotificationBell`, `FeedbackWidget`, and
  most page components (confirmed D0). `theme.css`'s comment claiming animations were "moved off
  framer-motion to CSS utilities" is aspirational and was never actually completed — both systems
  coexist. The task is **consistency of use** against the Signal motion spec and checking for
  redundant/fighting animations between the two systems, not deciding whether to adopt it. The
  21st.dev component registry may still help for net-new pieces (glass sidebar effect, custom
  calendar/date-time pickers) — use where it's a genuine net simplification. Performance for
  3k–10k concurrent users is still a hard constraint on any new addition.
- **R11** — Verification uses a local dev-login (JWT minted locally against `apps/api/.env`'s
  existing `MONGODB_URI`/`JWT_SECRET`, live shared Mongo with test data, injected into
  `apps/web`'s `localStorage['srm_portal_session']`) — never real Google OAuth, never production.
- **R12** — "Marketplace" sub-tab label (inside Application Phase) needs renaming — exact
  replacement not yet decided, resolve during D3.
- **R13** — The app had no light/dark theme toggle UI (dark mode was in fact deliberately
  disabled in code — see D0 evidence). Restored real dark mode + added a toggle; placement and
  visual treatment were left to implementer judgment, done in D0 (sidebar header, both
  desktop/mobile).
- **R14** — D1 fixed dark mode at the infrastructure level (`tailwind.config.js`'s `darkMode`
  config was `['class', 'class']`, a pre-existing bug that silently no-op'd **every**
  `dark:`-prefixed utility class app-wide — see D1 evidence). That fix makes existing `dark:`
  classes on any page start working retroactively, but does **not** mean every page is now
  dark-mode-correct: many pages likely have literal hardcoded light-only colors (`bg-white`,
  `text-slate-900`, hex values) that were never given a `dark:` counterpart at all, D1's
  `darkMode` fix can't help those. Every D3–D6 page phase must include an active dark-mode check
  (toggle it on, look, don't assume) alongside the restyle — it's cheap now that the
  infrastructure is fixed, but it's still a per-page pass, not automatic.
- **R15** — The user flagged (testing D1) that every page currently uses its own ad-hoc layout
  conventions — title placement, card padding, alignment, custom one-off icon/text colors that
  don't reference the token system. This is real and expected (D0/D1 only touch shell + tokens,
  never page content) but is called out explicitly here so it isn't lost: D3–D6 should establish
  one shared page-header/page-container layout primitive (title placement, padding, section
  spacing) the first time it's needed and reuse it across that role's pages, rather than
  restyling each page's existing bespoke structure in place. Flag layout changes when made, per
  the standing instruction below.
- **R16** — Shared components can hide widespread bugs behind one file — this pattern repeated
  three more times after D1's initial pass: `Button.tsx` (57 files consume it) had a mismatched
  legacy-amber hover on `primary`, and its `outline`/`ghost`/`default` variants were fully
  hardcoded light-only, making "Request meeting"/"Restart application"/every Cancel button look
  washed-out/disabled in dark mode — fixed. Before touching any page's buttons/cards/badges
  directly in D3–D6, check whether the issue actually lives in a shared `components/ui/*`
  primitive first (`Input`, `select`, `Textarea`, `tabs`, `dropdown-menu` etc. have **not** been
  individually audited yet — only `GlassCard`, `Badge`, `QuickActionCard`, and `Button` have).
- **R17** — `GlassCard`'s `variant="subtle"` (grey `bg-surfaceAlt`) vs the default variant (white
  `bg-surface`) reads as an inconsistent "why is this card grey" when placed next to a default
  card in the same layout — happened on the Home page (`DomDistribution`'s "Mark Distribution"
  vs `GroupCard`'s "Team Python", fixed). Three more `variant="subtle"` usages exist and have
  **not** been checked for the same problem: `RubricsViewer.tsx`, `SubmissionDetail.tsx`,
  `AssessmentDetail.tsx` — check each in context during D3/D4 (Assessment/Submission pages).
- **R18** — One-off hardcoded brand colors unrelated to the token system keep turning up
  page-by-page (the "Schedule Meeting" button was `bg-terracotta`, its own form's submit button
  was `bg-cyan-600` — both fixed to `bg-primary`). These aren't part of the tracked
  `srm`/`terracotta` legacy-token migration (R below) — they're just ad-hoc one-off colors picked
  per-component. D3–D6 must grep each page being touched for arbitrary Tailwind palette colors
  (`bg-cyan-`, `bg-emerald-`, `bg-amber-`, etc., anything that isn't a design-system token) and
  replace with the token system, not just fix the specific instances already reported.
- **R19** — Legacy `srm`/`terracotta` Tailwind tokens (D0/D1 evidence) are still live in the
  Marketplace project-card "selected" state and elsewhere — still deferred to D3 (student
  Application Phase) when that page gets its full restyle, not fixed piecemeal.
- **R20** — Mobile-viewport verification remains blocked by an environment/tool limitation
  (`mcp__claude-in-chrome__resize_window` does not resize the automated tab) since D1. The
  mobile drawer backdrop, `AppLayout`'s mobile main-content opacity, and the Home page's
  responsive header (D1 follow-up rounds 3–4) were all fixed by code/logic review only, never
  seen on an actual narrow viewport. Before D2 is considered done, get a real mobile check —
  physical device, browser devtools device emulation done by the user, or a working resize tool.
- **R22** — Empty-state cards must center in the page's remaining empty vertical space (not sit
  flush under whatever's above them), app-wide, via a shared convention — not a per-page fix.
- **R23** — Per-page chrome (title font/size/weight/color, breadcrumb, container padding, border
  width) must come from one shared layout primitive, never page-local values. Title color in
  particular must always be a token (`text-text`), never a per-page accent override.
- **R24** — The theme-toggle's custom View Transitions animation (D1 rounds 1–9, ultimately
  accepted as a Chrome-specific limitation) is removed outright and replaced with a confirm-then-
  reload pattern: predictable, motion-safe by construction, no browser-specific edge cases.
- **R25** — Notification popover is a lightweight redesign (caret/anchor, elevation, header/footer
  simplification, timestamp/truncation polish), not a rebuild — same `NotificationBell.tsx` file,
  same underlying data.
- **R26** — There is no defined type-scale hierarchy across pages today: page titles, section/card
  sub-headings, and body text each use whatever size the page's author picked ad hoc, to the point
  that some pages render a content sub-heading (e.g. a card/section title) **larger** than the page
  title itself — the opposite of correct hierarchy. `PageHeader` (D7.0) fixes the page-title level,
  but that alone doesn't fix the levels beneath it. D7.0 must define an explicit type scale (page
  title > section/card heading > sub-heading > body, each a fixed Tailwind size/weight pair) as
  part of `SIGNAL_DESIGN_SYSTEM.md`, and D7.1–D7.4 must apply it consistently to every card/section/
  sub-tab heading, not just the page-level `<h1>`.
- **R27** — D9 mobile compact-card rule: a list row in its collapsed/mobile-card state shows
  **identity fields only, two max** (e.g. Users: avatar + name + email — no role badge, no
  verified badge, no date; Projects: title + department; Audit Logs: action + timestamp;
  Applications: applicant + project; Groups: group name/code + leader name). Every other field
  (status, dates, badges, secondary metadata, nested lists) moves to the tap-opened
  `MobileDetailSheet` — never a middle ground of "a few extra fields on the card." Row is a full
  `<button>` (not a `<div>` with a nested affordance) so the whole row is tappable, with a
  trailing chevron as the only visible affordance. Applies to every data table/list on every role,
  not just Master Control.
- **R28** — D9 mobile carousel nav (`CarouselTabsList` pattern, `MasterControlPage.tsx`): iOS-
  Camera-app-style centered horizontal carousel — CSS scroll-snap (`snap-x snap-mandatory`,
  `snap-center`), `overflow-x-auto scrollbar-hide` (no visible scrollbar), rAF-throttled scroll
  listener fades/scales items by distance from the container's horizontal center, 120ms-idle-
  debounced auto-select-nearest-on-settle, tap-to-select scrolls the tapped item to center. Active
  pill: **neutral grey** (`bg-surfaceAlt`, `border-border`), never primary-blue, and **no drop
  shadow** — a shadowed pill reads as a floating "ribbon," which was explicitly rejected. Inactive
  pills: `bg-surface/50 border-border/60 backdrop-blur-md`, `text-textSecondary`. Desktop keeps
  the existing plain `TabsList` pill row (`hidden md:flex`); the carousel is mobile-only
  (`md:hidden`) — same `Tabs`/`TabsContent` state, two different nav presentations.
- **R29** — D9 mobile filter drawer (`MobileFilterSheet.tsx`): two-column split-view bottom
  sheet, not a stack of desktop dropdowns crammed into a sheet. Left sidebar (~35–40% width)
  lists filter categories; right pane (~60–65%) shows that category's options (`radio` for
  single-select, `pill` for multi-select, `custom` for free-form like a date range). Sheet height
  is a **fixed `h-[70vh]`** (not content-dependent/`max-h`) with internal scroll, `rounded-t-3xl`,
  a drag handle, and a dedicated header (title + X, via `SheetContent`'s `hideClose` prop —
  suppresses the default floating corner close button). Sticky footer: `Clear Filters` (ghost,
  left) + `Apply Filters` (primary, right). Every module's own filter controls (selects, date
  inputs) are `hidden sm:flex` on desktop, replaced by a Filter icon button opening this sheet on
  mobile — free-text search inputs stay inline, they don't move into the sheet.
- **R30** — D9 global search pattern (`PageHeader`'s `mobileAction` prop): on mobile the full
  search input collapses to a single icon button rendered inline with the title row
  (`mobileAction`, distinct from `actions` which stacks below the title). Tapping it expands to a
  full search input in place and **must autofocus on the same tap** — `autoFocus` alone doesn't
  refire on a state-driven re-render, so this needs an explicit `useEffect` calling `.focus()` on
  a ref when the expanded state becomes true. While mobile search is expanded, the stat-card grid
  hides (`hidden md:grid`) to give the input room — this is the one place stat cards are
  deliberately hidden outright rather than scrolled away (contrast R32).
- **R31** — D9 count badges (e.g. audit log event count) are a **small circular/pill notification-
  style badge** (`min-w-[22px] h-[22px]`, `bg-primary/10 text-primary`, `text-[11px] font-bold`)
  next to a compacted heading — never a wide labeled `Badge` like "442 Events". Section
  title+count rows must fit without wrapping at 360px.
- **R32** — D9 sticky-scroll layering (Master Control reference; applies to every role's
  equivalent list/dashboard page). **Locked, twice-corrected spec** — two implementation attempts
  before this one got it wrong and were reverted live by the user; this entry documents only the
  final, shipped version. (Attempt 1: collapsed header+nav+toolbar into one page-level sticky box,
  which reordered the page — stat cards rendered *below* the nav, and each module's toolbar
  detached from its own card into the page header. Attempt 2 fixed the reordering but kept the nav
  bar sticky and left the module card's own top border/corner scrolling away independently of its
  sticky title/toolbar, so the sticky bar looked disconnected from any card once scrolled — the
  user caught this too: "the sub tab card itself moves when scroll... instead that should stay.")
  - **Page order is unchanged from before D9**: header → stat cards → nav → module card (title +
    toolbar + list/table).
  - **Only two things are sticky, not three.** The nav bar is **not** sticky — it scrolls away with
    the stat cards, same as pre-D9. Once scrolled past, there is nothing between the (sticky)
    header and the module card's own (sticky) top:
    1. `PageHeader` — sticky at `top: 0`. Forwards its ref (`React.forwardRef`) to its own root
       sticky `<div>` so a caller can measure its rendered height directly — **never wrap
       `PageHeader` in a new parent `<div>` to get a ref on it**: a sticky element's parent must be
       taller than the element for it to have "room to stick" in, and a snug just-added wrapper has
       exactly zero extra height, which silently breaks stickiness the instant the parent's top
       edge scrolls past `top: 0` (this exact bug shipped once this session and was caught live —
       the header appeared to just scroll away normally). `forwardRef` avoids the wrapper entirely.
    2. Each module's own title+toolbar row (`StickyModuleHeader`,
       `components/admin/master-control/StickyModuleHeader.tsx`) — sticky at
       `top: <live-measured PageHeader height>` (not header+nav; the nav no longer contributes to
       this offset since it isn't sticky). This element **is also the card's own top edge**, not a
       bar floating inside it: it uses the same cancel-and-reapply margin trick `PageHeader` uses
       for `AppLayout`'s gutter (`-mx-4 md:-mx-8 -mt-4 md:-mt-8` cancels the parent `GlassCard`'s
       own padding, reapplied as this element's own padding) plus its own `rounded-t-xl border` —
       so it bleeds to the card's true edges and visually *is* the top of the card. The parent
       `GlassCard` is given `rounded-t-none border-t-0` so there is exactly one top edge (owned by
       `StickyModuleHeader`), never two overlapping ones. The module's title+count and its
       search/filter controls are one merged row inside it (see the layout note below).
  - **Height measurement**: `useElementHeight()` (`hooks/useElementHeight.ts`) — a
    `ResizeObserver`-backed callback-ref hook, `[ref, height]`. `MasterControlPage` calls it once
    (`headerRef`/`headerHeight`) and passes `headerHeight` down to every module as a
    `stickyOffset` prop. Reuse both `useElementHeight` and `StickyModuleHeader` as-is for any
    future role's page doing the same 2-tier stack — only `PageHeader`'s forwarded ref changes.
  - Stat cards, the nav bar, and the module's title/toolbar-adjacent content are **not** wrapped in
    anything sticky themselves — normal flow, scrolling and disappearing behind whichever sticky
    element is currently pinned above them. Applies identically on mobile and desktop.
  - **Single-line module toolbar layout**: every module's title+count and its search/filter
    controls render as one `flex flex-col sm:flex-row sm:items-center justify-between gap-4` row
    (title/count left, search+filters right). All six Master Control modules share this identical
    structure — replicate it for every future module/page rather than hand-rolling a new layout.
  - **Toolbar-control breakpoint is `xl:` (1280px), not `sm:` (640px)** — a single-line row alone
    doesn't prevent overflow once real dropdown/date-range controls are involved: at tablet and
    small-laptop widths (roughly 640–1279px) even one line of title+search+2-3 dropdowns doesn't
    fit and bled outside the card. Rather than hand-tuning a different breakpoint per module (each
    has a different control count), every module now collapses its *inline* dropdowns/date-range
    controls into the existing mobile "filter icon → `MobileFilterSheet`" pattern uniformly below
    `xl:`, not just below `sm:` — consistency over precision, per explicit user preference ("club
    them into filter button like we did for mobile view... for consistency"). Only the free-text
    search input and the filter-icon button stay visible below `xl:`; those two alone always fit.
  - **Export CSV → icon-only** (Audit Logs): a labeled `Export CSV` button was one more control
    competing for the same tight toolbar row and the label was redundant next to a download icon;
    now always `size="icon"` with an `aria-label`, never a text label at any breakpoint.
  - **`<table>` cell gotcha (real bug)**: never apply `line-clamp-*` directly to a
    `<TableCell>`/`<td>` — `line-clamp` sets `display: -webkit-box`, which overrides the cell's
    default `display: table-cell` and breaks the table's column layout (content visually
    "escapes" into the wrong column, rows render far taller than normal, and the row's own
    `hover:bg-*` background stops covering the full row width because its computed box is now
    wrong). Always wrap the text in an inner `<span className="block line-clamp-1">` instead and
    leave the `<TableCell>` itself unstyled for display purposes. Found in `MeetingsModule.tsx`
    (reported as "columns don't align, rows too tall, hover stops partway across the row" — all
    three symptoms were this one bug) and one latent instance in `ApplicationsModule.tsx`
    (shorter content happened not to visibly break it, fixed anyway since it's the same bug
    class); audit any future table module for the same mistake before shipping it.
  - **Unified nav bar, one implementation for every viewport** (see R35) and **carousel first-tab
    affordance** (see R35) — both folded into the nav component itself, not page-level concerns.
  - **`actions` growing instead of wrapping** (see R36) — `PageHeader`'s title/actions row could
    still wrap the actions block to its own line below the title at in-between widths if the
    caller's actions content doesn't itself flex-shrink; fixed via a new opt-in prop.
  - **Budget check**: at 360×800 the combined visible chrome (header + module card's sticky top)
    should stay well under the viewport — if a page's header content pushes it over, shrink the
    header for that page (drop the description line, smaller icon) before shrinking touch targets.
    Master Control's own header did not need this. **Bottom-margin symmetry**: `GlassCard`'s own
    `p-4 md:p-8` is inherently uniform on all four sides by construction (a single Tailwind utility
    sets all sides equally) — a previously-reported "bottom has more space than the other three
    sides" turned out to be a stray extra `mb-4` on the old (pre-R35) `StickyModuleHeader`, not an
    asymmetric `GlassCard` padding; removed in the redesign above. Verified live at 375px: 16px
    gap on all four sides, matching computed padding exactly.
- **R35** — Nav bar is **one implementation for every viewport**, not a mobile-carousel/desktop-
  static-pill-row split (`TabNav` in `MasterControlPage.tsx`, renamed from the D9-round-1
  `CarouselTabsList`). The split itself was the root cause of two bugs: desktop's active pill
  stayed primary-blue+shadowed while mobile was flat grey (now both use the single grey
  `bg-surfaceAlt border-border` treatment, no shadow, everywhere); and tablet/small-laptop widths
  where 6 pills don't fit had **no scroll affordance at all** since the desktop `TabsList` was
  never wrapped in a scroll container — pills just got clipped/hidden with no way to reach them.
  `TabNav`'s center-fade/scale-falloff physics (previously mobile-only) now run at every viewport
  but are **gated on actual overflow** (`container.scrollWidth > container.clientWidth`) — on a
  wide desktop where all 6 tabs fit, nothing fades/scales, it reads as a plain flat left-aligned
  pill row (matching the pre-D9 desktop look), and only kicks in the scroll+fade+snap-center
  treatment once the viewport is narrow enough that tabs genuinely don't fit. The container's own
  padding (which creates the mobile centering illusion) is responsive rather than a flat
  `px-[32%]` at every breakpoint (which would waste huge amounts of horizontal space at desktop
  widths): `px-[32%] sm:px-16 md:px-8 lg:px-2 xl:px-0`. The first-tab left-bias-on-initial-load
  affordance (D9 round 1) is unchanged and still applies at every viewport, though it's a no-op
  when nothing overflows.
- **R36** — `PageHeader` gained an opt-in `actionsGrow?: boolean` prop (default `false`, so every
  existing caller is unaffected). Without it, a `flex-1`/growing class on the caller's own
  `actions` content is inert: `PageHeader` wraps whatever is passed to `actions` in its *own*
  `flex items-center gap-2 flex-shrink-0` div, which has no `flex-grow` of its own — so an inner
  `flex-1` div has nothing to grow into and just sizes to its own content, defeating the purpose.
  `actionsGrow` adds `md:flex-1 md:min-w-0` to PageHeader's own wrapper so a caller's actions block
  (e.g. Master Control's global search input, now `md:w-auto md:flex-1 md:min-w-[180px]
  md:max-w-sm`) can actually flex-shrink down to a minimum width instead of triggering the row's
  `md:flex-wrap` fallback (dropping the whole actions block to its own line below the title) the
  moment title+actions don't both fit at a fixed width — which is exactly what was happening
  before this fix at tablet/small-laptop widths ("the global search bar... wraps to next line
  below the title"). **Round-2 addendum (still needed a follow-up fix, R36 corrected below):**
  `actionsGrow`'s `md:flex-1` alone made the *wrapper* grow, but a capped-width child inside it
  (e.g. `max-w-sm`) just sat at the start of that now-larger wrapper — reading as "next to the
  title" rather than "right-aligned to the row." Fixed by also adding `md:justify-end` to the
  wrapper when `actionsGrow` is set, so a child that doesn't consume all the grown space still
  sits flush against the row's true right edge.
- **R37** — D9 sticky-cap corner/border seam (real rendering bug, not cosmetic): the sticky
  title/toolbar cap (`StickyModuleHeader`) must have **no border of its own** — only `GlassCard`'s
  own left/right/bottom border provides the frame (the cap supplies `rounded-t-xl` + background
  only). An earlier version gave the cap its own `border` too; since it sits exactly 1px inside
  `GlassCard`'s border by construction (correct — that's the border's own inner edge under
  border-box sizing), having *two independent* 1px strokes meet right at the rounded corner (the
  cap's own top+left+right border, and `GlassCard`'s left border resuming just below it) produced
  a visible seam/diagonal line through the curve, only obvious when zoomed in. A background-only
  rounded shape needs no stroke to read as a rounded corner, and with one border source there is no
  seam to produce. Also trimmed the cap's own vertical padding (`pt-4 md:pt-8 pb-4 md:pb-6` →
  `pt-3 md:pt-5 pb-3 md:pb-4`) — it was taller than the title/toolbar content needed.
- **R38** — D9 nav-selection bug (real bug, not cosmetic — found after the R35 nav unification
  shipped): the idle-debounced "auto-select whichever tab is nearest the container's center" was
  designed for mobile single-tab-at-a-time viewing, where "nearest center" and "what the user is
  looking at" are the same thing. Once `TabNav` started running at every viewport (R35), this same
  logic ran at tablet/small-laptop widths too, where *several* tabs are simultaneously visible —
  there "nearest center" is geometrically arbitrary and has nothing to do with user intent. Symptom
  (reported live): tapping Meetings or Audit Logs would revert to whatever tab (e.g. Groups)
  happened to sit nearest center a moment later; manually scrolling toward the first tab got
  fought back before reaching it. Fixed by scoping both the idle-auto-select AND the
  force-recenter-on-select (`scrollIntoView({inline:'center'})`) to genuinely mobile-width
  containers only (`container.clientWidth < 640`, matching the same threshold the responsive
  centering padding uses) — above that width, selection is tap-only and `scrollIntoView({inline:
  'nearest'})` only nudges the tab into view if it isn't already, never re-centering something
  already visible. Verified live at a forced ~750px container width (via a temporary
  `element.style.maxWidth` override, since `resize_window` would not reliably land on that exact
  range this session): tapping Meetings/Audit Logs now holds after 1–1.5s, and a manual
  `scrollLeft = 0` settles (via native CSS scroll-snap) and stays put instead of drifting back.
- **R39** — Date pickers: the audit-log date-range filter now reuses `DateRangePickerField`
  (`CompactDateRangePicker.tsx`, the same picker used by window/term creation) instead of two
  independent native `<input type="date">` elements — via a new opt-in `showTime?: boolean` prop
  (default `true`, so window/term creation is unaffected) that hides the Start/End time-of-day row
  and formats the emitted value as plain `yyyy-MM-dd` instead of a full ISO datetime, for filters
  that mean "these calendar days," not a specific moment. `CustomCalendar.tsx` (used by
  `MeetingDateTimePicker`, the meeting-scheduling modal's date+time field — a different, single-date
  component from the window-creation range picker, sharing only the `Popover` primitive) previously
  had **no month/year navigation UI at all** — the displayed month was hard-locked to the selected
  date, making it impossible to pick a date in a different month. Fixed with local `viewMonth`
  state (independent of the selected date) plus prev/next chevrons matching `RangeCalendarUI`'s
  existing pattern for visual consistency; `viewMonth` re-syncs to the selected date's month only
  when they differ (e.g. a typed date), never fighting in-progress navigation. Verified live via a
  dev-login session (`pnpm --filter @srm-portal/api dev-login <email>`, minted for a real student
  with an actual group) — Next-month navigation moved the calendar forward and a day picked in the
  new month committed correctly to the input.
- **R40** — Confirm dialogs (`ConfirmDialog.tsx`, the shared `window.confirm` replacement, used by
  the theme toggle among others) now build on the plain `Dialog` primitive (`dialog.tsx`), not
  `AlertDialog` (`alert-dialog.tsx`). Radix's `AlertDialog` is modal-by-design and does **not**
  close on an outside click by default, confirmed live (not just inferred from docs) — and it
  exposes no `onPointerDownOutside` override to add the behavior (TypeScript itself rejects the
  prop; it's not part of the exported Content API). The plain `Dialog` primitive supports outside-
  click and Escape dismissal out of the box, which is exactly "Cancel" for every caller of this
  component — never "Confirm" — so it's a safe, standard default rather than a special case.
  `DialogContent` already carries unconditional `rounded-2xl` (soft corners at every breakpoint,
  not just `sm:` and up) from an earlier round, so this swap gets that for free too. Verified live:
  clicking outside the theme-toggle's "Apply new appearance?" dialog now closes it (previously
  confirmed staying open); rounded corners visible in the screenshot.
- **R41** — `AppLayout.tsx`'s mobile content padding (`isMobile ? 'px-4 py-6 pb-24' : 'p-8'`)
  trimmed from `pb-24` (96px) to `pb-20` (80px). The floating `FeedbackWidget` button occupies a
  72px zone from the true screen edge (`bottom-6` = 24px inset + `p-3`/`w-6` icon = 48px), so
  `pb-20` still clears it with an 8px margin instead of the ~16px-larger-than-needed original. This
  is a global, every-mobile-page value — most visible on pages whose card content is naturally
  short (Master Control drops the desktop `md:min-h-[600px]` on mobile), where the safe-area
  padding read as disproportionate next to the 16px left/right gutters; the trim doesn't eliminate
  that page's shorter natural content height (expected D9 behavior, not a bug) but does remove the
  padding value's own excess. Verified via `window.innerWidth` override + synthetic `resize` event
  (forces `AppLayout`'s own `isMobile` React state without needing `resize_window` to cooperate) —
  computed `padding-bottom` confirmed 80px post-fix.
  reload) on every surface touched, using semantic tokens only (`bg-surface`, `text-text`,
  `text-textSecondary`, `border-border`, `bg-surfaceAlt`, `bg-primary/10`, etc.) — never a
  raw/light-only color that only happens to look right in light mode. This is the same rule as
  R14 restated for D9 specifically because dark mode is easy to skip when iterating fast on
  mobile layout.
- **R34** — D9 backend touches are in scope when a tab's real data isn't reachable yet through any
  existing endpoint, but stay minimal/additive (new read-only list route + populate/query fix), a
  design-track exception on the same footing as R2's Add-User-removal override (see the R2
  override note under D9 below) — not a general license to redesign the API. Two precedents so
  far: `applicationService.ts`'s `getAllApplications()` was populating a non-existent schema field
  (`projectPreferences` instead of the real `projectId`) — fixed, since without it project titles
  could never render; and Master Control's Applications/Groups tabs needed genuinely wiring up to
  already-existing backend endpoints (`GET /applications`, `GET /groups?trackId=`) rather than
  being left as polished-looking empty states — confirmed live in the database, not a hypothetical
  gap. The Meetings tab follows the same rule: no admin-wide list route existed at all, so a
  minimal one was added (see D9 entry below for the exact route).
- **R21** — Public/unauthenticated surfaces (landing, login, onboarding stepper, legal pages —
  the full D2 scope) are **strict light-mode only**, unconditionally: no dark variant, no
  toggle, no reaction to system `prefers-color-scheme`, no reaction to a signed-in user's saved
  theme preference. This holds regardless of auth state (a dark-mode user who logs out and lands
  on the login page still sees light mode) and regardless of the app's own dark-mode
  infrastructure (D1's `darkMode: 'class'` fix, the `.dark` class, `ThemeContext` persistence) —
  those keep working for the authenticated app; these routes simply never apply the `.dark`
  class or any `dark:` utility. D2 must implement this by forcing light mode specifically on
  these routes (not by removing `dark:` classes from shared components those routes might still
  use) — e.g. scope it at the route/layout level so a shared component like `Button` or
  `GlassCard` doesn't need route-aware branching. `ThemeToggle` must not render on these pages.

## Full page inventory (per role — each may have sub-pages/sub-tabs to discover while reading code)

- **Admin:** Home, Eligibility Upload (flagged by the user as *completely* inconsistent with
  everything else — treat as a priority item, not routine), Term Plan, Feedback, Control Panel,
  Notifications, Master Control.
- **View-only:** Home only (flagged as currently very plain — needs a proper, non-afterthought UI).
- **Student:** Home, Application, Submission, Assessment, Meetings.
- **Faculty:** Home, Projects, Applications, Assessment, Meetings, Panel Duties.
- **Coordinator:** Faculty's set + Control Panel (per R6).
- **Shared (all roles):** Profile, Settings, sign-out, notification icon, feedback button.

Standing instruction for every page/sub-page/sub-tab: read the actual code to understand what
content it loads before restyling it — graphs, charts, animated counters, custom calendar, custom
date picker, custom date-time picker, and others not enumerated here will turn up. Streamline all
of them to the same system, including layout conventions (title placement, card padding, section
spacing — see R15) not just color/type. If a page's current layout is genuinely inconvenient for
users (not just unstyled), fixing the layout is in scope — flag the change when it happens, don't
silently redesign without noting why. Toggle dark mode on and actually look at the page before
calling it done (see R14) — don't assume it's fine because the shell is.

## Phases

- **D0 — Token foundation & investigation.** Wire Signal's tokens into
  `apps/web/tailwind.config.js` / CSS vars (alongside, then replacing, current tokens), load
  fonts. Investigate current `framer-motion` footprint (theme.css claims animations were moved
  *off* framer-motion to CSS utilities, but `AppLayout` still uses `AnimatePresence` — reconcile
  before deciding R10's scope). No visual change to any page yet. Build must stay green.
- **D1 — Shell rebuild.** The shared `AppLayout`/`Sidebar` (`apps/web/src/components/layout/`)
  used by all roles: glass nav, seamless backdrop, spring-morph indicator (real routes only),
  floating content card, per-page nav accent mapping finalized, institution tag + section labels
  styled, notification icon redesign, feedback button restyle, profile footer + sign-out. Also:
  investigate and fix R9 (flicker) here, since it's shell/auth-gate level — with real dev-server
  verification, not code-reading. Highest-leverage phase: fixes chrome for every page at once.
- **D2 — Public/auth surfaces.** Landing (existing imagery, repaletted per R4), Login web + mobile
  (existing illustration web, new creative solution mobile), onboarding stepper, legal pages (R5).
  Strict light-mode-only per R21 — no toggle, no dark variant, regardless of auth/system/saved
  theme state.
- **D3 — Student surfaces.** Home, Application (incl. R12's "Marketplace" sub-tab rename),
  Submission, Assessment, Meetings, and their sub-pages.
- **D4 — Faculty surfaces.** Home, Projects, Applications, Assessment, Meetings, Panel Duties.
- **D5 — Coordinator surfaces.** Faculty pages inherited from D4 (verify, don't redo) + Control
  Panel and all its sub-pages (windows, wizards, grading, extensions, panels, exports, analytics).
- **D6 — Admin surfaces.** Home, Eligibility Upload (priority per inventory note), Term Plan
  wizard, Feedback, Notifications, Master Control. Plus **View-only** (Home) — give it a real,
  non-plain UI, not a stripped-down afterthought.
- **D7 — Consistency & bug-fix pass.** Inserted ahead of the QA sweep after the user's live
  testing of D0–D6 surfaced a second layer of problems D3–D6 didn't touch: page-by-page layout
  inconsistency (R15, deferred until now) plus nine concrete bugs/UX gaps found through actual use.
  Root causes for all nine were investigated and confirmed live before this phase was written up —
  see `DESIGN_REFRESH_STATUS.md`'s D7.0 evidence for citations once executed.
  - **D7.0 — Foundational fixes & shared primitives (do first).** Bug fixes, each independently
    scoped: (1) landing-page font-preload fix so first-load/hard-refresh doesn't render a fallback
    font instead of Manrope; (2) notification popover redesign — caret/anchor, header/footer
    simplification, elevation, timestamp/truncation polish (R25); (3) admin "Notifications" →
    "Notification Rules" rename + fix the save-then-revert glitch (missing query-cache
    invalidation); (4) fix the shell-level route-transition bug causing breadcrumb/content to
    render stacked twice (`AppLayout.tsx`'s `AnimatePresence mode="popLayout"` missing a `layout`
    prop) — re-verify live carefully, this file has a history of regressions; (5) dark-mode fix for
    the four composed skeleton-loader shapes still hardcoded light-only; (6) admin Feedback page's
    empty-state double-border/off-center box; (7) sidebar sphere backdrop — replace its hardcoded
    fixed-slot positions with real measured nav-item DOM positions so a sphere always tracks its
    own page's actual row, not a canned sequence; (8) remove the theme-toggle's custom View
    Transitions animation entirely (closes out the D1 rounds 1–9 saga, R24) and replace with a
    confirm-dialog-then-reload pattern via the existing `ConfirmDialog.tsx`. Also builds the new
    shared primitives every later sub-phase depends on: a sticky `PageHeader` component (title +
    breadcrumb pinned while content scrolls beneath, inside `AppLayout`'s existing scroll
    container), the R26 type-scale definition in `SIGNAL_DESIGN_SYSTEM.md`, the convention that
    pages stop wrapping their own redundant `min-h-screen p-* max-w-* mx-auto` container (since
    `AppLayout` already owns padding/width/scroll — this redundant per-page wrapping, with
    different one-off values per author, is the actual source of R15's inconsistency), and the R22
    empty-state centering convention.
  - **D7.1 — Student pages streamlining.** Adopt `PageHeader` + type scale, drop redundant
    per-page container wrappers, fix one-off title colors, verify empty-state placement, re-check
    dark mode after the layout change.
  - **D7.2 — Faculty pages streamlining.** Same treatment as D7.1.
  - **D7.3 — Coordinator pages streamlining.** Faculty's set (verify only) + Control Panel and all
    its sub-pages, same treatment, plus specific live re-verification of the D7.0 duplicate-
    stacking fix on `ControlPanel/index.tsx` and `admin/TermPlan/index.tsx` (the two pages with
    their own nested `<Breadcrumb>` + `<Routes>`, where the bug was clearest).
  - **D7.4 — Admin + View-only pages streamlining.** Home, Eligibility Upload (priority per
    inventory note), Term Plan wizard, Feedback (apply the D7.0 empty-state fix here first),
    Notification Rules, Master Control, View-only Home — same treatment.
- **D8 — Cross-cutting QA & performance pass.** Full responsive sweep (all roles × 360/768/1024/
  1440), dark mode verification, contrast check on glass/blur elements (accessibility — text over
  translucent backdrops), bundle-size check against the 3k–10k user performance constraint (R10),
  full flicker re-verification (R9) with live navigation, final build green.
- **D9 — Mobile-first responsive overhaul.** D8's "responsive sweep" only verified that desktop
  layouts stayed visible/non-overflowing at smaller widths (shrink/wrap); the user rejected this
  as insufficient against R3's mobile-parity bar and specified what real responsiveness requires:
  layout, typography, touch targets, and interaction model must each adapt to screen size/context,
  not just fluidly resize. **Reference implementation:** `UserOnboardingModal.tsx` already does
  this correctly in this codebase (structurally distinct desktop-vs-mobile component trees via
  `lg:` splits, not a shared shrunk layout; literal per-breakpoint type sizing; full-width 52px
  touch targets; sticky header/scrollable-body/pinned-footer skeleton with safe-area-inset
  padding; mobile-only progress affordance instead of the desktop illustration panel) — use it as
  the bar, not a from-scratch design exercise.
  - **Seven categories in scope, all roles:** (1) typography/header spacing rescale on mobile
    (not just wrap); (2) grid/card re-stacking with per-breakpoint density, not just column-count
    change; (3) internal nav tabs become horizontally scrollable or a select on narrow viewports;
    (4) touch targets meet the existing `TOUCH_TARGET_CLASS` (44×44px) convention
    (`components/ui/responsive.tsx`) everywhere, audited not assumed; (5) search/filter/sort
    controls collapse into a bottom-sheet drawer pattern on mobile; (6) data tables either
    transform to stacked cards or use the existing `WideTableWrapper` horizontal-scroll fallback,
    a deliberate per-table choice; (7) modals/popovers go full-screen or bottom-sheet on mobile
    instead of a clipped/cramped desktop popover.
  - **Build on existing primitives, do not fork them** — this codebase already has `Sheet.tsx`
    (Radix dialog with a `side="bottom"` cva variant, just needs `rounded-t-2xl` + a sticky-footer
    convention layered on top), `tabs.tsx` (Radix tabs, needs an overflow-scroll wrapper for narrow
    viewports), `TOUCH_TARGET_CLASS` and `WideTableWrapper` (`components/ui/responsive.tsx`).
    Check for an existing shared component before adding a parallel one — a hand-rolled duplicate
    next to a working shared primitive is exactly the bug class D8/Phase-2 kept finding.
  - **Sequencing:** foundation primitives first (mobile type scale on `PageHeader`, touch-target
    audit, bottom-sheet wrapper, mobile tab pattern, table-to-card convention, mobile
    popover/modal pattern) — each used by every role, get each one right once. Then per-role
    rollout, Admin + Master Control first as the proof page (get explicit user sign-off on a real
    360px screenshot before replicating the pattern across the remaining four roles).
  - **Sub-phases (session-independent — same protocol as D7.0–D7.4: read this file's D9 locked
    decisions + `SIGNAL_DESIGN_SYSTEM.md` first, confirm the prior sub-phase is `DONE` in
    `DESIGN_REFRESH_STATUS.md` and spot-check its evidence, execute, verify live, append evidence,
    flip status, before starting the next one or ending the session). Split out once D9.1 alone had
    run four live-feedback rounds — a flat single-phase `D9` row stopped being useful as a resume
    point for a fresh session, since "D9 in progress" no longer said which role or which round.
    - **D9.1 — Admin role (all pages), Master Control first as foundation/reference
      implementation.** Full D6 admin inventory: Home, Eligibility Upload (priority per inventory
      note), Term Plan wizard, Feedback, Notifications, Master Control. The seven categories above
      were built for the first time against Master Control as the proof page — get each shared
      primitive (mobile type scale, bottom-sheet wrapper, mobile tab pattern, table-to-card, mobile
      popover/modal, touch-target audit) right once there before touching the rest of the role's
      pages or any other role. **Locked spec: R27–R48** — read all of them before touching Admin's
      remaining pages or D9.2+, they are the bar every later page/sub-phase's rollout must match,
      not just Master Control's.
      - **Master Control portion — DONE, four live-feedback rounds** (round 1 = R27–R34 initial
        build; correction round = sticky architecture rebuild per user correction, R32; round 2 =
        R35–R38, nav unification + toolbar breakpoint; round 3 = R37 corrections + R39–R41,
        pickers/dialog/sticky-seam/nav-selection; round 4 = R42–R46, picker responsiveness app-wide
        + sticky-cap border + nav scroll/focus bugs + padding symmetry) — see
        `DESIGN_REFRESH_STATUS.md` for the full evidence trail of each round.
      - **Remaining Admin pages — DONE (2026-08-04):** Home, Eligibility Upload, Term Plan (list/
        detail/wizard/archive), Feedback, Notifications, plus the shared Profile/Settings surfaces
        (reachable from every role, fixed here since they're not admin-specific). Found and fixed a
        **systemic pre-D9 bug pattern**, not isolated one-offs: summary/list cards built as
        `flex items-center justify-between` with no shrink/wrap protection on either side, recurring
        across 6+ files (`WindowsTimeline`, `TermListPage`, `TermDetailPage`, `ArchiveBrowserPage`,
        `ArchiveTermDetailPage`, `CalendarConnectCard`) — overflows or squeezes once title/badge
        content is long enough. Check for this shape specifically on every remaining D9.2–D9.5 page,
        it is not Admin-specific. Also found and fixed a real missing-scroll-wrapper bug on
        `NotificationChannelsPage`'s event-channel table (unlike `FeedbackPage`'s table right next to
        it, which already had one) — full evidence trail in `DESIGN_REFRESH_STATUS.md`.
    - **D9.2 — Student surfaces — DONE (2026-08-05).** Home, Application, Submission, Assessment,
      Meetings. Most pages already matched R27–R50's protections (`min-w-0`/`shrink-0`/`truncate`,
      `flex-wrap` headers) going in; real fixes were `Marketplace.tsx`'s R47 search+filter collapse
      (rebuilt on `UserManagementModule.tsx`'s exact pattern), `TimelineStatus.tsx`'s mobile
      circle/label overflow, `ApplicationPhasePage.tsx`'s unwrapped header actions, two more
      unguarded list rows, plus a user-requested (not in R27–R50) Assessment-tab restructure: a new
      `GradingReferenceTrigger.tsx` compact button (Modal at `lg:`+, `MobileDetailSheet` drawer
      below it) replacing the always-expanded `RubricsViewer` block, so `TimelineStatus` is now
      first/centered. Full evidence in `DESIGN_REFRESH_STATUS.md`'s `### D9.2` entry, including a
      same-origin `<iframe>` technique that works around the `resize_window` viewport limitation
      recorded since D1 — reuse it for D9.3/D9.5 instead of re-hitting that wall.
    - **D9.3 — Faculty surfaces.** Home, Projects, Applications, Assessment, Meetings, Panel Duties.
      Same replicate-not-redesign treatment as D9.2.
    - **D9.4 — Coordinator surfaces.** Faculty's set (verify only, inherited from D9.3) + Control
      Panel and all its sub-pages (windows, wizards, grading, extensions, panels, exports,
      analytics) — these are the most complex tables/forms in the app, budget more time here than
      D9.2/D9.3.
    - **D9.5 — View-only surfaces.** Home only, but per the inventory note it currently reads as a
      plain afterthought — give it a real mobile treatment, not a stripped-down minimum.
  - **Verification:** the D8 multi-tab device-toolbar method (R20) is read-only-friendly but
    unreliable for interaction testing (drawer open, tab-strip tap, table scroll) due to
    visibility-throttled CDP timeouts on backgrounded tabs — this phase needs a single pinned tab
    for live interaction checks, not the 4-tab layout.
  - **R2 override (Master Control proof pass):** the user asked to remove the "Add User" button
    and its flow from `UserManagementModule.tsx` (`AddUserDrawer.tsx` deleted) — this is a real
    feature removal, not a restyle, and overrides R2 ("every page's real features... stay exactly
    as they are") for this specific case by explicit user instruction. Frontend-only: the backend
    route it called (`POST /admin/users/add`, `apps/api/src/routes/admin.ts`) was left in place —
    grep confirms no other frontend caller and no backend seed/test reference at time of removal,
    but deleting an API route is outside the design track's remit and needs explicit confirmation
    before doing it. Flag if a future session considers R2 violated elsewhere in D9 — it isn't;
    this is the one deliberate, user-directed exception.
  - **Detailed mobile UX spec (R27–R48), locked via four live-feedback rounds on the Master
    Control proof pass (D9.1) — read these before touching any other role's page, they are the bar
    every later sub-phase's D9 rollout must match, not just Master Control's:**
    - R27 — compact-card vs. detail-sheet content split (two identity fields max on the card).
    - R28 — carousel nav exact behavior/styling (grey shadowless active pill, center-snap physics)
      — superseded/subsumed by R35 (one nav implementation for every viewport, not mobile-only).
    - R29 — two-column filter-sheet exact spec (sidebar/pane split, fixed `h-[70vh]`, footer).
    - R30 — global search collapse-to-icon pattern with the autofocus fix.
    - R31 — count-badge style (small circular badge, never a wide labeled pill).
    - R32 — sticky-scroll layering: only header + each module's own title/toolbar (which is also
      the card's own top edge) are sticky, nav is not. Includes the single-line module-toolbar
      layout fix, the `xl:` toolbar-collapse breakpoint, Export-CSV-to-icon, the `<td>`+
      `line-clamp` table bug fix, and the bottom-margin-symmetry fix — all found/fixed across three
      corrective rounds after earlier attempts got the architecture wrong (documented in R32 itself
      with what specifically was wrong and why, read it before replicating this pattern anywhere).
    - R33 — mandatory dark-mode pass on every D9 surface, semantic tokens only.
    - R34 — when a tab's backend data isn't reachable yet, wire it up for real (minimal additive
      route/query fix) rather than leaving a polished empty state — confirmed precedent:
      Applications/Groups/Meetings tabs all had real database data the user could see was missing.
    - R35 — unified nav bar (one implementation for every viewport, overflow-gated fade physics,
      responsive centering padding) + the carousel first-tab left-bias affordance.
    - R36 — `PageHeader`'s opt-in `actionsGrow` prop (+ `md:justify-end`) so `actions` content can
      flex-shrink and right-align instead of wrapping to its own line at in-between widths.
    - R37 — sticky-cap corner/border seam fix (no border of its own on `StickyModuleHeader`, only
      `GlassCard`'s frame) + trimmed cap padding.
    - R38 — nav idle-auto-select scoped to genuinely mobile-width containers only (`clientWidth <
      640`) — was fighting explicit tap-selection at tablet/small-laptop widths, a real selection
      bug introduced by R35's viewport unification, not a cosmetic issue.
    - R39 — date pickers: audit-log date range reuses `DateRangePickerField` via a new
      `showTime={false}` mode; `CustomCalendar.tsx` (meeting-scheduling modal) gained month/year
      navigation it previously had none of at all.
    - R40 — `ConfirmDialog` rebuilt on the plain `Dialog` primitive (was `AlertDialog`, which has no
      supported outside-click-dismiss override) for click-outside-to-cancel + unconditional
      `rounded-2xl`.
    - R41 — `AppLayout`'s mobile bottom padding trimmed from `pb-24` to `pb-20`, matching the
      floating feedback button's actual clearance need (superseded by R46 below, which removes the
      override entirely).
    - R42 — date/time picker responsiveness (all instances app-wide, not just Master Control):
      below 1024px (matching `AppLayout`'s own mobile-chrome breakpoint) any date, date-range, or
      date-time picker opens as a bottom `Sheet` (full device width, header + X close, safe-area
      bottom padding) instead of a `Popover` — a fixed-width popover routinely clipped or spilled
      outside the card at phone/tablet widths. At 1024px+ it stays a `Popover` with explicit
      `collisionPadding={16}` and a `max-w-[calc(100vw-2rem)]` cap. Range pickers additionally
      collapse from 2-month side-by-side to a single visible month below 1280px (`singleMonth`
      check in `RangeCalendarUI.tsx`) — a 2-up calendar cannot fit a phone or portrait-tablet width
      at all. `CustomCalendar.tsx` and `RangeCalendarUI.tsx` share the same prev/next chevron
      navigation pattern (established in R39) whether one or two months are showing.
    - R43 — `StickyModuleHeader` border restored as `border-t` **only** (not a full `border`): R37
      removed the cap's border entirely to fix a corner-seam artifact, which also removed the
      card's visible top edge in every scroll state (caught live — "the top border of the sub tab
      card is not visible... I am not talking about the table border, but the actual card"). A
      single top-only stroke, ending exactly where `GlassCard`'s straight side border resumes,
      restores the visible edge without reintroducing the two-strokes-at-one-corner seam R37 fixed.
    - R44 — two stacked, independently-real bugs were blocking all programmatic horizontal scroll
      of the unified nav (R35) at tablet/small-laptop widths, both found live via direct DOM
      diffing (a plain `nav.scrollLeft = X` property assignment silently no-op'd/reverted, not just
      `scrollIntoView`): (a) the shared `TabsList` base (`components/ui/tabs.tsx`) hardcodes
      `sm:justify-center`; tailwind-merge does not dedupe an unprefixed `justify-start` against a
      differently-scoped `sm:`-prefixed class, so both survived into the merged className and
      `sm:justify-center` won the cascade at 640px+ — fixed with an explicit `sm:justify-start` at
      the call site (`TabNav` in `MasterControlPage.tsx`), same variant scope as the class it needs
      to beat. (b) `snap-x snap-mandatory` was applied unconditionally; native CSS scroll-snap
      intercepts *any* scroll-position change and reverts it to the nearest snap-aligned pill
      regardless of the JS-requested target — correct for the mobile single-tab carousel, actively
      wrong once several tabs are visible at once and this component's own effect already owns
      centering. Fixed with `sm:snap-none` (snap only below 640px, matching the `mobileLike`
      threshold every other viewport-gated behavior in this file already uses).
    - R45 — the center-following opacity/scale "fade" physics (R28/R35) is a mobile single-tab-
      carousel affordance and must stay scoped to `mobileLike` (`container.clientWidth < 640`,
      already the threshold R38's idle-auto-select uses) — applying it at every width made whichever
      tab geometrically happened to sit nearest the row's center (usually a middle tab like
      Applications/Groups) read as visually "in focus" regardless of which tab was actually
      *selected*, since the real selection signal (the `motion.div` pill, keyed off
      `activeTab === tab.id`) is entirely independent of scroll position. Caught live: tapping
      User Management/Audit Logs did select and scroll correctly, but the dimmed/shrunk look stayed
      on a centered, unselected tab — two competing "focus" signals that disagreed. At `sm`+ every
      tab now renders full opacity/no scale; the pill alone communicates selection.
    - R46 — `AppLayout`'s mobile content padding simplified from `` `px-4 py-6 pb-20` `` (R41) to
      plain `` `px-4 py-6` ``: even the R41 trim still read as visibly asymmetric next to 16px
      sides / 24px top, flagged twice live. `py-6` alone now applies its 24px uniformly to every
      edge; the floating `FeedbackWidget` button may overlap the very last sliver of scrolled-to-
      bottom content, accepted deliberately as standard floating-action-button behavior (Material's
      FAB spec overlaps content by design) rather than compensated for with asymmetric padding.
    - R47 — **search/filter toolbar pattern, restated because it was nearly missed**: any page with
      a search box plus 2+ filter dropdowns must follow Master Control's exact shape
      (`UserManagementModule.tsx` etc.) — search stays inline/compact at every width; individual
      dropdowns are visible inline only at `xl:`+; below `xl:` they collapse into one `Filter`
      icon button (badge showing active-filter count) opening `MobileFilterSheet` (R29). Stacking
      every dropdown as its own full-width labeled row on mobile (`grid-cols-1 md:grid-cols-N`) is
      **not** this pattern and fails D9 even when it doesn't overflow — confirmed on `FeedbackPage`,
      which had exactly this shape and needed a full rebuild, not a tweak, once caught. A table
      belonging to this kind of page follows R32's category-6 table-to-card transform (`hidden
      md:block` table + `md:hidden` tappable card list), not the `overflow-x-auto` fallback —
      that fallback is for dense non-record matrices only (`NotificationChannelsPage`'s settings
      grid is the correct use of it; a feedback/user/record list is not). Caveat added by R49:
      if a page combining this fallback also needs a sticky element (a title cap, a sticky
      column-header row), that element must NOT be nested inside the `overflow-x-auto` div — see
      R49 for why.
    - R48 — **date/time pickers, closed scope correction**: R42 fixed
      `CompactDateRangePicker`/`MeetingDateTimePicker`/`RangeCalendarUI` but missed a *fourth*,
      structurally separate picker — `CompactDatePicker.tsx` (single date, no range/time) — which
      wrapped `@heroui/date-picker` directly: hardcoded light-only colors, no dark mode, popover-only
      (no mobile Sheet), and a visually distinct calendar from `CustomCalendar`. Before assuming
      "the pickers are done," grep for every component under `components/ui/` whose name contains
      `Picker`/`Calendar` and confirm each one is built on `CustomCalendar`/`RangeCalendarUI` +
      `Sheet`/`Popover` — not just the three R42 already named. Rebuilt on `CustomCalendar` (now
      generalized with optional `disablePast`/`minDate`/`maxDate` props so `CompactDatePicker` can
      allow backdating while `MeetingDateTimePicker`'s existing future-only behavior is untouched)
      + the same `Sheet`(<1024px)/`Popover`(≥1024px) split as the other three. Only consumer:
      `CreateTermModal.tsx`'s Start/End date fields (grepped, confirmed no others) — its
      `hideTime`/`disableMinValueDefault`/`color` props no longer exist on the simplified,
      date-only component and were removed at the call site.
    - R49 — **`position: sticky` must never be nested inside an `overflow-x-auto` (or any
      non-`visible`-overflow) ancestor.** First attempt on `NotificationChannelsPage` made each
      `<th>` sticky with `style={{top: headerHeight}}` directly inside the `overflow-x-auto`
      scroll div — it stuck to that div's own bounds instead of the page, landing mid-list on
      scroll. Root cause is a CSS Overflow spec rule, not a Tailwind bug: once one axis has a
      non-`visible` overflow value, the browser force-coerces the *other* axis's `visible` to
      `auto` too — an explicit `overflow-y-visible` utility class does **not** override this
      (confirmed live: computed `overflowY` still read `auto` with the class present), and
      `overflow-y-hidden` wouldn't help either, since `hidden` also establishes a scroll
      container per spec. There is no CSS-only fix — the only correct fix is structural: keep the
      sticky element as a sibling of the scrolling div, both children of a plain (no
      non-`visible`-overflow) ancestor, matching Master Control's `StickyModuleHeader` pattern
      (sticky cap + `GlassCard` are always siblings, never nested). Applied here: a sticky title
      cap ("Event Channel Matrix" + row count) sits above the table as a sibling of the
      `overflow-x-auto` div; the `<th>`s themselves are plain again. Border split follows R43:
      `border-t` only on the cap, body owns left/right/bottom, no seam. The horizontal-scroll hint
      chevron (added same round, for "how does the user know there's more to scroll right") was
      first placed `absolute inset-y-0` inside the *scrollable* table box — same class of bug in a
      different guise: `items-center` centered it against the table's full content height (2194px
      for 44 rows), not the visible viewport slice, so it only appeared once scrolled to roughly
      the middle third of all rows. Moved into the sticky cap instead (always on-screen once any
      part of the table is) — the right-edge gradient fade stayed in place since it has no
      equivalent centering dependency.
    - R50 — **`Breadcrumb.tsx` (shared, every `PageHeader`) needed its own `overflow-x-auto`.**
      Found on the Control Panel wizards (`SemesterPlanWizardPage`), whose breadcrumb runs 4 levels
      deep (`Dashboard > Coordinator Control > Manage Windows > Setup Semester Plan`) with two
      genuinely long multi-word labels — the first chain any page had that didn't fit 375px. The
      `<nav>` had no `flex-wrap`, `overflow-x-auto`, or `whitespace-nowrap`: each crumb's *text*
      still wrapped onto multiple lines individually, but the flex *row* itself never wrapped, so
      it stayed wider than the viewport and dragged the **entire page** into horizontal scroll —
      confirmed via `document.documentElement.scrollWidth` (552) vs `clientWidth` (322) before the
      fix. Since this is the one shared `Breadcrumb` component behind every `PageHeader`, the fix
      (`overflow-x-auto whitespace-nowrap` + `shrink-0` per crumb, scrollbar hidden) applies
      app-wide, not just to the two wizards that surfaced it — future sessions should not re-add a
      max-depth/label-length constraint to work around this, the component now just scrolls.
  - **R34 backend touches, full list (for a future session auditing what D9 changed in the API):**
    `applicationService.ts` `getAllApplications()` populate fix (`projectId`, not the nonexistent
    `projectPreferences`); `GET /applications` and `GET /groups?trackId=` wired into
    `ApplicationsModule.tsx`/`GroupsModule.tsx` (Groups fans out one request per active track from
    `GET /view-only/overview`'s `activeTerm.tracks` and merges client-side — no single global
    groups endpoint exists); a new minimal admin-authorized Meetings list route (see below) wired
    into `MeetingsModule.tsx`, added because `meetings.ts` previously only exposed `/faculty` and
    `/student` scoped routes, both rejecting an `admin` token.

## Verification note (contrast with the backend refactor's phases)

Every `P9A.*`/`P9A.6`/`P9A.7` evidence entry in the backend `PHASE_STATUS.md` states verification
was code-reading + `tsc` only, explicitly for lack of a browser tool. That constraint doesn't
apply here — Chrome browser automation tools are available this session. Every `D*` phase that
touches a visible surface must include an actual dev-server look, not just a compile check.
