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

## Verification note (contrast with the backend refactor's phases)

Every `P9A.*`/`P9A.6`/`P9A.7` evidence entry in the backend `PHASE_STATUS.md` states verification
was code-reading + `tsc` only, explicitly for lack of a browser tool. That constraint doesn't
apply here — Chrome browser automation tools are available this session. Every `D*` phase that
touches a visible surface must include an actual dev-server look, not just a compile check.
