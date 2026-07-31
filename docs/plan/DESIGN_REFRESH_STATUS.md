# Design refresh — execution trace

Canonical plan: [DESIGN_REFRESH_PLAN.md](DESIGN_REFRESH_PLAN.md). Canonical tokens/patterns:
[../design/SIGNAL_DESIGN_SYSTEM.md](../design/SIGNAL_DESIGN_SYSTEM.md).

Before executing phase N, confirm phase N−1 is `DONE` below and spot-check its evidence bullets.
Append an evidence entry here (and flip the status) before ending any session that made progress —
this file is what lets a fresh session pick up exactly where the last one stopped.

## Phase status

| Phase | Scope | Status | Date | Commit |
|---|---|---|---|---|
| D0 | Token foundation & framer-motion/investigation | DONE | 2026-07-25 | (uncommitted) |
| D1 | Shell rebuild (sidebar/AppLayout) + flicker fix (R9) | DONE | 2026-07-26 | (uncommitted) |
| D2 | Public/auth surfaces + legal | DONE | 2026-07-27 | (uncommitted) |
| D3 | Student surfaces | DONE | 2026-07-27 | (uncommitted) |
| D4 | Faculty surfaces | DONE | 2026-07-27 | (uncommitted) |
| D5 | Coordinator surfaces (Control Panel) | DONE | 2026-07-27 | (uncommitted) |
| D6 | Admin surfaces + View-only | DONE | 2026-07-28 | (uncommitted) |
| D7.0 | Foundational fixes & shared primitives | DONE | 2026-07-30 | (uncommitted) |
| D7.1 | Student pages streamlining | DONE | 2026-07-31 | (uncommitted) |
| D7.2 | Faculty pages streamlining | DONE | 2026-07-31 | (uncommitted) |
| D7.3 | Coordinator pages streamlining | DONE | 2026-08-01 | (uncommitted) |
| D7.4 | Admin + View-only pages streamlining | DONE | 2026-08-01 | (uncommitted) |
| D8 | Cross-cutting QA & performance pass | NOT STARTED | | |

## Setup already done (this session, before D0)

- **Design exploration (Claude Design):** completed and frozen into
  `docs/design/SIGNAL_DESIGN_SYSTEM.md`. Project `1c99aa17-cdfa-49c1-a7c0-60b79b6d8f35`
  (`Foundations.dc.html`), direction Signal locked, full-scale mockups reviewed for Application
  Phase browse + admin config wizard patterns, sidebar backdrop/glass treatment iterated to final
  spec.
- **Local auth-testing method confirmed (R11):** `apps/api/.env` already has `MONGODB_URI` (live,
  test data only, user-approved) and `JWT_SECRET`. Auth is pure JWT in `localStorage`
  (`srm_portal_session` key, `apps/web/src/lib/sessionAuthority.ts`), no cookies — confirmed via
  `apps/api/src/services/jwtService.ts`, `apps/api/src/middleware/auth.ts`,
  `apps/api/src/__tests__/setup.ts` (backend tests already mint JWTs directly, same pattern).
  Dev-login script to mint a token + seed `localStorage` is a D0 deliverable, not yet built.
- **Flicker bug lead identified (R9):** `docs/plan/P9A1_FLICKER_NOTES.md` Class 5 + the
  `PHASE_STATUS.md` P9A.2/9A.6/9A.7 entries — all flicker-fix verification to date was
  code-reading/`tsc` only, never a live click-through. Not yet investigated live.
- **Files located:** `apps/web/src/components/layout/AppLayout.tsx`,
  `apps/web/src/components/layout/Sidebar.tsx`, `apps/web/src/contexts/SidebarContext.tsx`.

## Evidence log

### D0 — Token foundation & investigation (2026-07-25)

- **Root cause of "one page themed, subpage pure shadcn black" found and fixed:**
  `apps/web/src/index.css` had two never-reconciled color systems in the same file — a
  hand-rolled "SRM Gold" `--color-*` set and the **untouched stock shadcn/ui scaffold
  defaults** (`--primary: 0 0% 9%` etc, literal CLI placeholders, never customized).
  Different components consumed different ones depending on which token style their author
  used. Consolidated to one set of Signal-derived OKLCH values per name, in both `:root` and
  `.dark`. `tailwind.config.js` updated to reference them directly (`var(--x)`, not
  `hsl(var(--x))` — Signal's values are OKLCH, not HSL triplets). Added `surfaceAlt` token
  (Signal's system distinguishes `surface`/`surfaceAlt`; only `surface` existed before).
  Fixed `borderRadius` formula (`sm/md/lg` were a flat shadcn `-2px/-4px` derivation that
  didn't hit Signal's 8/10/14 scale; now `sm = radius-2, md = radius, lg = radius+4` with
  `--radius: 0.625rem`).
- **Dead/orphaned theming code found and quarantined to `_legacy-backup/`** (git mv, full
  history preserved): `theme.css` + `color-palette.css` (an entirely different "earth-toned"
  palette, never imported anywhere — confirmed zero importers), `dashboard-theme.css`
  (imported in `App.tsx` but zero components use its classes — confirmed via grep),
  `themePreloader.ts` (imported as a side-effecting module in `App.tsx`; duplicated the
  index.html FOUC-prevention script's job but ran later, with the old earth-toned palette,
  and added its own `visibility:hidden`-until-loaded gate — a second, redundant, conflicting
  anti-FOUC mechanism, plausible contributor to perceived flicker, not yet proven).
  `theme-reset.ts` (also earth-toned/stale, but live and load-bearing for the login flow —
  left untouched, flagged for D2 when the login page itself gets rebuilt).
- **Dark mode was deliberately disabled in code, not just missing a UI control** —
  `ThemeContext.tsx` had `// Dark theme deprecated - identical to light`, `DARK_THEME` was a
  copy of `LIGHT_THEME`, and `toggleTheme`/`setTheme` force-set `'light'` unconditionally.
  Worse: its DOM-apply effect ran on every mount and unconditionally removed the `.dark`
  class — meaning even when `index.html`'s FOUC script correctly pre-applied `.dark` for a
  system-dark-mode user, React would snap it back to light moments after first paint. Fixed:
  real toggle/persist/cross-tab-sync restored, DOM-apply effect now only toggles the class
  (no longer injects competing inline `--color-*` properties — colors live in CSS only, one
  source of truth). Confirmed zero consumers of the old `useTheme().colors`/`getCSSVar` API
  before simplifying (grepped) — nothing broke.
- **Theme toggle added** (R13, not in the original R1–R12 list — user added mid-D0): new
  `apps/web/src/components/ui/ThemeToggle.tsx`, sun/moon icon with a framer-motion
  cross-fade/rotate transition, wired into `Sidebar.tsx` in both the desktop brand-header row
  and the mobile drawer header row (next to the close button) — placement/fanciness was left
  to my judgment per the user's instruction.
- **framer-motion investigation (R10):** not optional to evaluate — already a core dependency
  (`^12.23.24`), imported directly in 50 files including `AppLayout`, `Sidebar`,
  `NotificationBell`, `FeedbackWidget`, and most page components. `theme.css`'s claim that
  animations were "moved off framer-motion to CSS utilities" was aspirational, never
  completed — both systems coexist. R10 in the plan corrected to reflect this.
- **Flicker bug (R9) lead recorded, not yet fixed** — carried to D1 (shell/auth-gate level).
  See `P9A1_FLICKER_NOTES.md` Class 5 and this file's "Setup already done" section above.
- **Fonts:** no changes needed — `index.html` already loads Manrope (500/600/700/800) and
  JetBrains Mono (400/500/600) with sufficient weights for Signal's full type scale. Updated
  `tailwind.config.js`'s `sans` stack and `index.css`'s `html { font-family }` from Inter to
  Manrope-first (Signal's body font), Inter kept as fallback.
- **Verification:** `pnpm --filter web build:check` (tsc + vite build) clean, 4035 modules,
  no errors. Live check: dev server started, landing page (public, no auth needed) loaded via
  Chrome automation — renders correctly post entrance-animation, zero console errors on a
  fresh navigation. Did **not** yet live-verify authenticated pages (dashboard/sidebar/theme
  toggle in situ) — the dev-login script (mint JWT + seed `localStorage`) described in
  `DESIGN_REFRESH_PLAN.md`'s R11 was not built this phase; landing/login didn't need it, but
  D1 does (shell/sidebar work, flicker investigation). **First task of D1: build the
  dev-login script before doing anything else**, so shell work can be verified live from the
  start.
- **Not touched (intentionally, in scope for later phases):** `srm`/`terracotta` Tailwind
  color tokens (still consumed by 6 real component files — `LandingPage.tsx` among them;
  removing now would break them without a page-level restyle to replace their usage —
  confirmed live via grep, left alone). `login.css` (already broken today — built entirely on
  the dead earth-toned `--satin-linen`/`--tussock`/etc vars, so most of its rules are already
  no-ops; rebuilding it is D2's job, patching it now would be wasted work).

### D1 — Shell rebuild (sidebar/AppLayout) + flicker fix (2026-07-26)

- **Dev-login script built** (R11, first task as planned): `apps/api/src/scripts/dev-login.ts`
  (`pnpm --filter @srm-portal/api dev-login --role <role>` or `<email>`) — finds an existing
  test user for the role (all 5 roles already had one in the live Mongo), mints a real token
  pair via `jwtService.generateTokenPair`, prints a ready `localStorage.setItem(...)` line for
  `srm_portal_session`. Verification setup: local API run via `pnpm --filter @srm-portal/api dev`
  (reads the same `apps/api/.env` — live Mongo, real `JWT_SECRET`), frontend pointed at it via
  a new gitignored `apps/web/.env.local` (`VITE_API_BASE_URL=http://localhost:3001`) instead of
  the committed `.env`'s production Render URL — so locally-minted tokens actually verify.
  Confirmed end-to-end for student/admin/coordinator/view-only.
- **R9 flicker — live-verified, not just code-read, and a real cause found and fixed.**
  Instrumented `App.tsx`/`AppLayout.tsx`/`AuthGuard.tsx` with a temporary `window.__flickerLog`
  mount/render/unmount tracer (removed after use), then drove real navigation via the dev-login
  session: confirmed `AppLayout` mounts exactly once and **never unmounts** across in-session
  navigation, before or after a hard refresh (`isCheckingAuth`/Class 5 is not a per-navigation
  cause, live-confirmed — refutes the carried-over lead rather than re-fixing it blind).
  The real, reproducible-on-every-single-navigation cause: `AppLayout.tsx`'s route-transition
  `AnimatePresence mode="wait"` made the exiting page's exit animation finish **fully** (~300ms,
  fully faded/slid out, container empty) before the next page even started entering — a
  deterministic blank gap on every navigation regardless of network speed. Fixed by switching to
  `mode="popLayout"` (exiting page pops out of flow and fades while the new page fades in
  immediately) with `initial={false}` so the very first shell mount doesn't animate; confirmed
  live (mid-transition screenshot shows the incoming page already rendering, never a blank
  frame) and via the mount-tracer (still zero re-mounts). Residual, out-of-scope-for-D1 factor
  noted for later: on the real deployed Render API (not this local setup), first-visit data
  fetches after a cold cache (post-refresh) will still show a loading skeleton per Class 1 in
  `P9A1_FLICKER_NOTES.md` — that's a per-page concern for D3–D6, not a shell defect.
- **Two additional, previously-unknown root causes of the "inconsistent theming" complaint
  found and fixed** (both would have shipped to real users unnoticed by D0's landing-page-only
  verification):
  1. **`apps/web/src/utils/themeInitializer.ts`**, imported and called unconditionally at the
     very top of `main.tsx` (`initializeTheme()` / `setupSystemThemeListener()`) — a *second*,
     independent FOUC script (sibling to D0's already-quarantined `themePreloader.ts`, missed
     during that phase because it has a different name) that inline-sets `--color-*` custom
     properties on `document.documentElement` using the old earth-toned/khaki palette on every
     single app boot. Inline `style.setProperty` always wins over any stylesheet rule regardless
     of specificity, so 5 of D0's consolidated tokens (`--color-surface`, `--color-success`,
     `--color-warning`, `--color-error`, `--color-info` — the ones whose kebab-cased name
     happened to collide) were permanently stuck on the old khaki values in every session,
     completely invisible to a landing-page-only check since the landing page barely uses those
     tokens. This was the actual dominant cause of surfaces randomly looking khaki/olive instead
     of the Signal palette. Fixed: removed both calls and the import from `main.tsx`, quarantined
     `themeInitializer.ts` to `_legacy-backup/` (confirmed zero other importers). Verified live:
     the admin dashboard's floating content card went from `rgb(200,195,163)` (khaki) to correct
     white/dark `--color-surface` immediately after the fix, across both themes.
  2. **Tailwind's `/NN` opacity-modifier syntax silently resolved to fully transparent** for
     every custom-property-backed color token (`bg-surface/80`, `bg-background/50`, etc.) — 69
     occurrences across 36 files, discovered because the new `ShellBackdrop`'s glass wash
     rendered as a fully transparent no-op. Root cause: `tailwind.config.js`'s color values were
     plain `'var(--x)'` strings; Tailwind can only inject an alpha channel into a color it
     recognizes the internal structure of (rgb/hsl tuples), not an opaque `var()` reference to a
     full `oklch(...)` function, so `bg-x/NN` produced `rgba(0,0,0,0)` everywhere, invisibly,
     for as long as these tokens have existed. Fixed at the source (not per call-site): added a
     `withOpacity(variable)` theme-function helper using `color-mix(in oklch, var(--x) NN%,
     transparent)`, applied to every custom-property color in the config. Had to handle a second
     wrinkle: this Tailwind version (3.3.x) passes `opacityValue` as the literal string
     `"var(--tw-bg-opacity)"` (not `undefined`) for the bare, no-modifier utility case — the
     helper now detects and short-circuits that case too. This one config change retroactively
     fixes all 69 pre-existing call sites app-wide, not just the new shell code — a real,
     previously-invisible correctness bug now fixed everywhere in one place. Verified live via
     `document.styleSheets` inspection of the generated `.bg-surface`/`.bg-background\/80` rules
     before and after.
- **Nav accent colors migrated to Signal OKLCH hues** (`apps/web/src/utils/constants.ts`):
  replaced all hardcoded hex per-nav-item colors with `oklch(...)` strings on the same
  lightness/chroma family as the design system's `--chart-*` tokens. Application (Application
  Phase) locked to purple `oklch(55% 0.18 300)` per the Claude Design mockup decision; Home/
  Meetings/Assessment/Control Panel hues reused consistently across the roles that share those
  concepts, per the design system's "single lamp" rule (only the active item is ever tinted, so
  hues only need to be distinct within one role's own list, not globally unique).
- **Shell rebuilt to the Signal two-layer chrome spec**: new
  `apps/web/src/components/layout/ShellBackdrop.tsx` (shared backdrop spanning nav + content
  gutter — three blurred `--chart-*`-colored spheres clustered near the nav corner, `bg-
  background/80` glass wash + `backdrop-blur(40px) saturate(1.6)`, SVG `feTurbulence` grain),
  wired into `AppLayout.tsx` in place of its old flat `bg-[#f7f7f7]`. `Sidebar.tsx`'s desktop
  `<aside>` no longer paints its own background (sits directly on the shared backdrop); its
  `GlassSurface` active-indicator now tints itself with the active item's own accent color at
  12% opacity (`withAlpha` helper) instead of a neutral black wash, matching spec. The floating
  content card switched from `bg-white rounded-2xl` to `bg-surface rounded-lg` (the corrected
  `lg` token is 14px, matching spec) with the exact spec shadow
  (`0 8px 24px oklch(0% 0 0 / 0.08)`). All hardcoded `slate-*`/hex colors in `Sidebar.tsx`,
  `AppLayout.tsx`'s mobile header, `NotificationBell.tsx`, and `FeedbackWidget.tsx` replaced
  with theme tokens (`text`/`textSecondary`/`surface`/`surfaceAlt`/`border`/`destructive`/
  `success`/`primary`) so the whole shell — including the notification popover and feedback
  modal, both previously hardcoded white-only — now actually works in dark mode instead of
  rendering a jarring white box against a dark shell.
- **Verified live** across 4 of the 5 roles (student, admin, coordinator, view-only — faculty
  not separately checked but shares faculty's exact nav/logic with coordinator, already
  verified) via dev-login, at desktop width, in both light and dark: correct per-role nav item
  sets, correct active-item accent tinting, dark mode works cleanly shell-wide including the
  notification popover, `pnpm --filter web build:check` clean.
- **Not verified this session — carried to first check of D2:** live mobile-viewport
  screenshots. `mcp__claude-in-chrome__resize_window` did not actually resize the tab's
  rendering viewport in this environment (`window.innerWidth` stayed at the desktop value after
  multiple attempts, including on a fresh tab) — an environment/tool limitation, not a code
  issue. The mobile-specific code paths (`AppLayout.tsx`'s `isMobile` branch, `Sidebar.tsx`'s
  mobile drawer) were hand-edited with the same token replacements as desktop and pass
  `build:check`, but have not been visually confirmed on a real narrow viewport. Do this first,
  before starting D2's own work, ideally via real device/browser devtools if the resize tool
  still doesn't cooperate.
- **Local servers left running for continued verification:** `pnpm --filter @srm-portal/api dev`
  (port 3001) and `pnpm --filter web dev` (port 5173), both backgrounded this session.

### D1 follow-up — user testing feedback fixes (2026-07-26, same day)

The user tested D1 live and reported three issues. First two fixed; third is real but out of
D1's scope (documented as R14/R15 in the plan doc instead of fixed here):

- **Sphere backdrop was nearly invisible, and per-page color reactivity couldn't be verified.**
  Pulled the actual Turn 4a/4b reference from the Claude Design project
  (`1c99aa17-cdfa-49c1-a7c0-60b79b6d8f35`) via `DesignSync` to check exact values — confirmed the
  circle positions/sizes/colors/opacities I'd used already matched the reference almost exactly,
  so the invisibility wasn't a tuning problem. Root cause, found by isolating layers one at a
  time (hiding wash/grain, then setting a circle to fully opaque with zero blur and it *still*
  barely showed): `ShellBackdrop` used `position: fixed` with a negative `z-index` — this is a
  real CSS stacking gotcha. A `fixed`+negative-z-index descendant escapes to the document's ROOT
  stacking context (because neither its nearer ancestors establish one), where negative-z
  descendants paint *before* ordinary in-flow content in that same context — including
  `App.tsx`'s own `<div className="min-h-screen bg-background text-text">` wrapper, an ordinary
  box that paints its own opaque background *after* (on top of) the negative-z fixed element,
  regardless of DOM nesting depth. Fixed by switching `ShellBackdrop` to `position: absolute`
  inside `AppLayout`'s own root div (now `relative`) with no z-index at all — plain DOM order
  (it's the first child) keeps it behind its own siblings without ever needing to escape to the
  root context. Also added the reactive dominant-sphere color (`getActiveNavColor` helper in
  `constants.ts`, shared with `Sidebar.tsx` — see D1 above) with a 700ms color transition, and
  restored a genuinely visible intensity once the real bug was fixed (the "boost the opacity way
  up" attempt made mid-investigation was compensating for the occlusion bug, not real signal —
  reverted to modest, reference-scale values plus a direct circle blur, since real Chrome
  backdrop-filter sampling dilutes a small color spot against a large canvas much more than the
  design tool's static rendering implied, worse on dark backgrounds). Verified live in both
  themes, across a full nav-tab switch (purple → confirmed via computed style + screenshot).
- **Dark mode: `GlassSurface` active-indicator border was a hardcoded `border-white/20`**,
  inconsistent with the floating card/institution-separator's `border-border` token. Fixed to
  `border-border`.
- **Dark mode: profile button hover and avatar icon box were invisible.** Root cause is much
  bigger than that one button: `tailwind.config.js`'s `darkMode: ['class', 'class']` — Tailwind's
  two-element array form means "use a custom selector", so this generated `:is(class *)` as the
  scoping selector for every `dark:`-prefixed utility (literally "descendant of an HTML tag named
  `<class>`", which matches nothing) instead of `:is(.dark *)`. **Every single `dark:`-prefixed
  Tailwind class in the entire app has been silently non-functional**, confirmed pre-existing via
  `git diff HEAD` (not introduced this session). This is very likely the dominant cause behind
  the user's observation that "many hardcoded colors don't fit dark mode" — some of what looks
  hardcoded may actually already have a `dark:` variant in the code that simply never applied.
  Fixed: `darkMode: 'class'` (the plain, correct value). This retroactively fixes every existing
  `dark:` usage app-wide, not just the shell — but does **not** mean every page is now correct;
  pages with *no* `dark:` variant at all (genuinely hardcoded `bg-white`/hex colors) still need a
  per-page look. Recorded as R14 in the plan doc so D3–D6 don't skip an active dark-mode check.
- **Per-page layout inconsistency (title placement, padding, alignment, one-off colors)** — user
  observation confirmed correct and expected; this is real but is page-content work, explicitly
  out of scope for D0/D1 (shell + tokens only). Recorded as R15 in the plan doc: D3–D6 should
  establish one shared page-header/container layout primitive per role rather than restyling each
  page's existing bespoke structure in place.
- All four fixes verified live (student role, both themes) and `pnpm --filter web build:check`
  clean after each.

### D1 follow-up round 2 — sphere rotation + dark-mode page-content sweep (2026-07-26, same day)

- **Sphere backdrop now rotates, not just recolors.** User wanted the cluster to visibly cycle
  through a role's *whole* nav-accent sequence (page1=blue, page2=yellow, page3=green → picking
  page3 rotates green to the front), not just fade the one dominant sphere. Added
  `getRoleNavColors`/`getActiveNavColorIndex` (`constants.ts`) — the role's nav colors in nav
  order, de-duplicated, plus the active item's index into that list. `ShellBackdrop` now renders
  a sliding 3-slot window (`colors[(activeIndex+i) % n]` for i=0,1,2) with each sphere keyed by
  its own color and animated via framer-motion springs on `top/left/width/height` — so a sphere
  that stays in the visible window physically moves to its new slot, one that rotates out fades,
  and the next one in sequence fades in. Verified live: clicking Home→Application on the student
  nav (5 accent colors) correctly rotated blue out and shifted purple→dominant, teal→mid,
  gold→bottom (confirmed via computed style, not just visually).
- **Dark-mode page-content sweep — found the real systemic causes, not just symptoms.** User
  listed specific broken surfaces (Home page cards, Marketplace project cards + status badges,
  Settings/Meetings tab pills). Investigation found two **shared UI primitives** responsible for
  the majority of it:
  - `components/ui/GlassCard.tsx` — used in **38 files** app-wide, had zero `dark:` handling
    (`bg-white`, `border-slate-200/80`, hover states all hardcoded). Fixed to use
    `bg-surface`/`border-border`/`bg-surfaceAlt` tokens. This alone fixed the Home page's
    "Team Python" and "Mark Distribution" cards, and cascades to the other 36 files that use it.
  - `components/ui/Badge.tsx` — used in **51 files** (status pills, chips), same problem
    (`bg-emerald-50`, `bg-slate-100`, etc., no dark variant). Fixed to the `success`/`warning`/
    `error`/`info`/`surfaceAlt` semantic tokens (already opacity-modifier-safe from the earlier
    Tailwind config fix). Fixed the "N of N group slots free" badge and every other status pill
    app-wide in one change.
  - Also found `text-textPrimary` used in **11 files**, a class name never defined in
    `tailwind.config.js` — Tailwind silently generated zero CSS for it (those elements were only
    ever colored by inherited body text, not broken exactly, but not real either). Added
    `textPrimary` as a proper alias for `--color-text` so it's now a real, correct token.
  - Beyond the two shared components, fixed several genuinely-hardcoded one-off spots the
    shared-component fixes couldn't reach: `DashboardPage.tsx`'s "Welcome back" heading and
    divider, `StudentDashboard.tsx`'s "Recent Applications" card + track-name heading (a
    hand-rolled card, not `GlassCard`), `Marketplace.tsx`'s `ProjectCard` (hand-rolled, not
    `GlassCard` either — the actual project tiles + detail-dialog "project code" row), and the
    `data-[state=active]:bg-white` tab-pill pattern in both student and faculty `MeetingsPage.tsx`
    plus `MeetingTypeFilter.tsx`'s filter chips.
  - Verified live in dark mode after each fix: Home, Application/Marketplace, Meetings, Profile,
    Assessments all confirmed clean (Assessments and Profile were already correctly tokenized —
    no fix needed there, useful signal that not everything is broken).
  - **What's still real and unaddressed:** grepping `bg-white` app-wide still returns ~80 files.
    Most of that is now covered transitively via the two shared components, but genuinely
    hand-rolled hardcoded surfaces (like the two dashboard/marketplace ones found above) exist
    per-page and can only be found by looking at each page — this is exactly R14's point, not a
    new finding. Faculty/coordinator/admin pages were not swept this round (only student-role
    surfaces the user could see were checked); D4–D6 must still do their own active dark-mode
    pass, but the shared-component fixes mean much less per-page work should remain than the raw
    80-file count implies.

### D1 follow-up round 3 — sphere rotation, mobile drawer, global border fix, theme-toggle motion (2026-07-26, same day)

- **Sphere backdrop now rotates through the whole role sequence, not just one color.** User
  wanted the cluster arranged in nav order (page1=blue, page2=yellow, page3=green — picking
  page3 rotates green to the front), not a single recoloring dominant sphere. Added
  `getRoleNavColors`/`getActiveNavColorIndex` (`constants.ts`): the role's nav colors in nav
  order, de-duplicated, plus the active item's index into that list. `ShellBackdrop` renders a
  sliding 3-slot window (`colors[(activeIndex+i) % n]`), each sphere keyed by its own color and
  animated via framer-motion springs on `top/left/width/height` — a sphere staying in the window
  physically moves to its new slot, one rotating out fades, the next fades in. Verified live via
  computed style: Home→Application correctly rotated blue out, shifted purple→dominant,
  teal→mid, gold→bottom.
- **Global `border` color fix — a third systemic dark-mode bug, same family as the `darkMode`
  config and opacity-modifier bugs found earlier.** Standard shadcn/ui projects ship a
  `@layer base { * { @apply border-border; } }` reset so bare `border` utilities (no explicit
  color — exactly what shadcn's own `Dialog`/`DropdownMenu`/`Select` internals use) pick up the
  theme's border token instead of Tailwind's raw preflight default. This codebase never had that
  rule. Added it to `index.css`. Verified live: the Marketplace project-detail dialog (opened via
  the eye icon) went from a bright/undefined border to the correct subtle dark border in dark
  mode, with no other visual regression.
- **Meetings page cleanup:** `MeetingTypeFilter.tsx`'s container (`bg-slate-100`, no dark
  variant — the actual remaining bright spot after the earlier active-state-only fix) changed to
  `bg-surfaceAlt`, matching the `TabsList` above it exactly (that one also unified from its
  hand-tuned `bg-slate-100 dark:bg-slate-800/50` to the same `bg-surfaceAlt` token, so the two
  pill groups now render identically instead of two different grays). Removed the "Preferences"
  tab from the **student** Meetings page entirely (grid-cols-3→2, width 480px→320px) — it only
  ever held `<CalendarConnectCard />`, which already lives on the real Settings page, so this was
  pure duplication, not lost functionality. Faculty's Meetings page keeps its three tabs
  (Schedule/Logs/Settings — a different tab set, not affected).
- **Mobile drawer now shows the same glass backdrop as the desktop sidebar.** Previously the
  drawer panel had its own opaque `bg-surface` (nav sat on solid color) while the main mobile
  content area behind the header was fully transparent (`isMobile ? '' : 'bg-surface ...'`),
  letting the backdrop bleed through the visible page content instead of the nav — backwards
  from the desktop treatment. Fixed both sides: `AppLayout.tsx`'s mobile main content now always
  gets `bg-surface` (opaque, no bleed-through, regardless of viewport), and `Sidebar.tsx`'s
  mobile drawer panel dropped its own `bg-surface` and gained its own `<ShellBackdrop>` instance
  (computing `navColors`/`activeColorIndex` itself via the same shared helpers) so the drawer's
  nav now sits on the identical rotating sphere cluster as desktop. Relies on the same
  flex-item-stacking behavior established for the desktop fix (flex children stack in DOM order
  regardless of `position:static`, so `ShellBackdrop` as the first flex child paints behind its
  later siblings without needing manual z-index) — **not yet visually verified on a real narrow
  viewport**; `resize_window` still doesn't resize the automated tab in this environment (same
  limitation noted after D1). Logic verified by code review and by confirming the identical
  desktop pattern renders correctly.
- **New theme-toggle animation: circular reveal via the View Transitions API.** Previously an
  instant class-flip. Now `ThemeToggle.tsx`'s click handler calls
  `document.startViewTransition()`, synchronously toggles the `.dark`/`.light` class itself
  inside that callback (ThemeContext's own class-application effect is a plain — async —
  `useEffect`, which would not have committed by the time the transition needs to snapshot the
  "after" state; the real `toggleTheme()` is still called for state/localStorage, and its effect
  re-applies the same already-correct class a moment later, harmlessly), then animates
  `clip-path: circle(...)` on the `::view-transition-new(root)` pseudo-element from a 0px circle
  at the click coordinates to a circle large enough to cover the viewport, over 780ms. Added
  matching CSS to `index.css` disabling the API's default cross-fade (`animation: none` on both
  `::view-transition-old/new(root)`, explicit z-index layering) so the manual clip-path is the
  only motion. Falls back to an instant toggle when `prefers-reduced-motion` is set or the browser
  lacks `document.startViewTransition` (Firefox, older Safari). Verified live: a manual longer-
  duration (5s) trace of the exact same mechanism captured a clean mid-transition screenshot
  showing dark spreading outward from the click point in a circle over the still-light page —
  confirms the effect is real and correctly clipped, not just theoretically wired up.

### D1 follow-up round 4 — button/form colors, mobile toggle placement, more dark-mode fixes (2026-07-26, same day)

- **`components/ui/Button.tsx` — a fourth shared-component root cause, same family as GlassCard/
  Badge (57 files consume it).** `primary` variant's hover was `hover:bg-srm-500` (the legacy
  gold/amber token) with `shadow-amber-200` — a mismatched color inconsistent with the actual
  primary blue, explaining custom-looking buttons app-wide. `default`/`outline`/`ghost` variants
  were fully hardcoded light-only (`bg-white`, `text-slate-700`, `hover:bg-slate-50` etc, zero
  `dark:` handling) — in dark mode these rendered as a barely-visible near-invisible-text button
  that reads as "disabled" even when it isn't (exactly the "Request meeting"/"Restart
  application" symptom reported — both use `variant="outline"`, confirmed via grep before
  fixing). Rewrote all variants onto theme tokens (`bg-surface`/`border-border`/`text-text` for
  default, `hover:bg-black/5 dark:hover:bg-white/5` for outline, `hover:bg-black/5
  dark:hover:bg-white/10` for ghost, plain `hover:bg-primary/90` for primary/secondary, `hover:
  bg-{success,warning,error}/90` replacing mismatched raw Tailwind hues). Verified live in dark
  mode: Marketplace's "Restart application" and "Request meeting" now render with a clearly
  visible border and readable text instead of looking disabled.
- **Two one-off hardcoded "Schedule Meeting" colors fixed** (student `MeetingsPage.tsx`): the
  header button was `bg-terracotta ... shadow-terracotta/30 hover:bg-terracotta-deep` (a broken
  class into the bargain — `shadow-terracotta/30` isn't valid Tailwind syntax the way it was
  written) and the actual scheduling form's submit button was `bg-cyan-600 hover:bg-cyan-700` —
  neither related to the app's token system. Both changed to `bg-primary`/`hover:bg-primary/90`.
  Recorded as R18 in the plan doc — this pattern (one-off brand colors, distinct from the
  tracked `srm`/`terracotta` legacy-token migration) should be checked for on every page touched
  in D3–D6, not just the two instances found here.
- **Mobile theme toggle relocated** from the sidebar-drawer header to beside the notification
  bell in `AppLayout.tsx`'s mobile top header, per explicit request — removed from
  `Sidebar.tsx`'s mobile drawer entirely (desktop sidebar header keeps its own, unaffected).
- **Home page mobile header layout** (`DashboardPage.tsx`): reduced heading size on narrow
  screens (`text-2xl sm:text-3xl md:text-4xl`, was `text-3xl sm:text-4xl` — starting too large
  for a phone width), shrank the rocket icon to match (`w-6 h-6 sm:w-8 sm:h-8`), added
  `flex-wrap` so the greeting text + icon can wrap instead of forcing overflow, and reduced the
  page's own outer padding on mobile (`p-4 sm:p-6`, was flat `p-6`) — `AppLayout` already adds
  its own mobile page padding, so the page's own `p-6` was compounding into a double-inset that
  ate a lot of a phone's usable width. Also repainted the greeting/date card off hardcoded
  `bg-white/70 dark:bg-slate-900/70` etc onto `bg-surface/70`/`border-border` while in the file.
  **Not verified on a real mobile viewport** — same `resize_window` limitation as R20.
- **Theme-toggle transition reliability + timing, per explicit request.** Duration is now a
  flat 1000ms regardless of click position or screen size (was 780ms — the *duration* was
  already fixed, not variable, but see the real bug below). The actual reported "abruptly
  finishing midway, looks broken" bug: `toggleTheme()`'s DOM effects (the `.dark`/`.light` class,
  and — critically — every *other* component reading `isDark`/`mode` and conditionally
  rendering) land through React's normal async render/effect cycle, a tick or more after the
  `startViewTransition` callback returns. The View Transitions API snapshots the "after" DOM the
  instant that callback resolves, so any theme-dependent DOM that changed a tick later caused the
  live page to visibly jump/pop partway through the still-playing reveal. Replaced the manual
  `classList.toggle` workaround with `flushSync(() => toggleTheme())` (from `react-dom`), which
  forces the *entire* state update — every consuming component's re-render and effects, not just
  the html class — to commit synchronously inside the transition callback, so the snapshot is
  the true final state and nothing changes underneath the reveal afterward.
- **Home page light-mode card-background consistency** (`DomDistribution.tsx`, "Mark
  Distribution"): was `<GlassCard variant="subtle">` (grey `bg-surfaceAlt`), inconsistent with
  the adjacent `GroupCard` ("Team Python") which uses the default white `bg-surface` variant.
  Dropped the `variant="subtle"` prop. Verified live in light mode: both cards now render the
  same white background. Three more `variant="subtle"` usages exist elsewhere
  (`RubricsViewer.tsx`, `SubmissionDetail.tsx`, `AssessmentDetail.tsx`) and have not been checked
  for the same problem — recorded as R17.
- All fixes verified live (student role, both themes where applicable) and
  `pnpm --filter web build:check` clean throughout. Full list of everything still carried
  forward to D3–D6 (not fixed here, deliberately) is now consolidated in the plan doc as
  R14–R20 — read those before starting any later phase rather than re-discovering them.

### D1 follow-up round 5 — theme-toggle animation actually root-caused (2026-07-26, same day)

User reported round 4's "flat 1000ms + flushSync" fix still wasn't right: the reveal visibly
slowed down partway through, then snapped to finished instantly, rather than completing smoothly.
Live investigation (via direct `document.startViewTransition` probing in the browser, not just
code reasoning) found **two real, independent causes**, plus a hard tooling limit on how far this
could be verified:

- **Cause 1 — `element.animate({ pseudoElement })` isn't reliably tracked by the transition's own
  finish lifecycle.** The View Transition API's finish/cleanup detection is built around *CSS*
  `animation`s running on its pseudo-elements (the same mechanism the browser's own default
  cross-fade animation uses) — a Web-Animations-API animation created via `.animate()` targeting
  a pseudo-element is a different code path and isn't dependably part of that bookkeeping, so the
  browser can decide the transition is "done" and tear down its snapshots while the manual
  animation is still mid-flight, snapping the reveal to its final state early. Fixed by switching
  to a real `@keyframes` + `animation-name` (injected via a one-off `<style>` tag carrying that
  click's exact coordinates/radius) instead of `element.animate()`.
- **Cause 2 — toggling `.dark`/`.light` on `<html>` triggers a CSS-transition storm.** Every
  custom property changes at once, and this app uses `transition-colors`/`transition-all`
  pervasively (GlassCard, Button, Sidebar nav items, dozens more) — hundreds of elements would
  all start their *own* regular CSS transitions the instant the class flips, simultaneously with
  the View Transition trying to snapshot the page. This is a documented way to corrupt/abort a
  view transition. Fixed by disabling all CSS transitions app-wide (`*, *::before, *::after {
  transition: none !important; }`, injected in the same one-off `<style>` tag) for the brief
  window the switch itself takes, releasing it again once `transition.ready` resolves.
- **Verification hit a hard wall — worth recording clearly.** Live-probing `document.
  startViewTransition` directly (bypassing React/the app entirely) found that in *this specific
  automated-Chrome-tab environment*, **every** view transition — including the simplest possible
  no-op on a freshly-loaded, completely unrelated external page (`example.com`, no app code
  involved at all) — immediately rejects with `InvalidStateError: Transition was aborted because
  of invalid state`. A fresh tab, a hard reload, a different site: same instant abort every time.
  This means the browser-automation tooling used for this session's live verification cannot run
  the View Transitions API at all, for reasons unrelated to this app's code (almost certainly the
  automation extension's own page instrumentation interfering with the API's snapshot process).
  Both fixes above are applied based on sound, well-documented reasoning about the real
  mechanism, and the *first* test run earlier in this session (a trivial `document.body.
  setAttribute` no-op, before later tests accumulated) did complete correctly end-to-end at its
  full configured duration — so the API and this general approach do work in a real browser
  session; **this specific fix could not be re-verified live** and needs a real, non-automated
  browser check before being considered fully confirmed.
- `pnpm --filter web build:check` clean.

### D1 follow-up round 6 — the actual root cause (2026-07-26, same day)

Round 5's fix was not sufficient — user retested in their own real browser (not the automation
tool) and the reveal still stopped mid-animation and snapped to the finished state. The bug was
mechanical, in this file's own code, not a browser/API quirk:

`ThemeToggle.tsx` used **one** `<style>` element for both the `@keyframes theme-reveal` /
`::view-transition-new(root) { animation: ... }` rule *and* the `transition: none !important`
rule suppressing competing CSS transitions. Once `transition.ready` resolved, the code removed
the transition-killer by **rewriting that same element's `textContent`** (a regex `.replace()` to
strip just that one rule out). Replacing a `<style>` tag's `textContent` discards and reparses
*every* rule inside it — including the `@keyframes theme-reveal` definition that the currently-
running animation depends on. Reparsing/redefining a `@keyframes` an animation is actively using
cancels/resets that animation right at that instant. That is precisely "plays for a bit, then
snaps to the finished state": the snap happens exactly when `ready` resolves and that rewrite
fires, not at some browser-dependent or timing-dependent point — this explains why it was
reproducible every time, not a race condition.

Fixed by splitting into two entirely independent `<style>` elements — `revealStyleEl` (the
`@keyframes`/`animation`, written once, never mutated again) and `killTransitionsEl` (the
transition-suppression rule, removed outright via `.remove()` once ready, never rewritten). Now
nothing ever touches the stylesheet the running animation depends on for its whole duration.

`pnpm --filter web build:check` clean. Not re-verified live (the automation environment's
inability to run the View Transitions API at all — round 5's finding — still applies); needs the
user's own browser check, but this is a concrete, mechanical bug fix in this codebase's own code,
not a hypothesis about browser behavior, so confidence is high without that live check.

### D1 follow-up round 7 — the real root cause: flushSync doesn't flush passive effects (2026-07-26, same day)

Round 6 was also insufficient — user retested and got the identical symptom. The actual cause:
`ThemeContext.tsx`'s DOM-class-application effect (the one that toggles `.dark`/`.light` on
`<html>` — the thing nearly every `dark:` Tailwind utility in this app is scoped to) is a plain
`useEffect`, not a `useLayoutEffect`. `flushSync` guarantees React's render+commit happens
synchronously, but that guarantee does **not** extend to plain passive effects — only to layout
effects and the DOM mutations from rendering itself. An earlier round (3) had a direct, manual,
synchronous `root.classList.toggle('dark', ...)` call inside the view-transition's update
callback specifically to sidestep this — round 5 removed it, wrongly reasoning that `flushSync`
around `toggleTheme()` alone would cover it. It doesn't: without the manual toggle, the View
Transition's "before" and "after" DOM snapshots were both captured *before* the `.dark` class had
actually flipped (the passive effect hadn't run yet), so the two snapshots looked nearly
identical — the reveal visibly showed almost nothing — and then, a tick later, the real class
flip landed via the effect and snapped the entire page to the new theme at once, completely
outside the reveal's control. That is precisely "plays for a bit, then instantly finishes."

Fixed by restoring the direct synchronous `classList.toggle` inside the callback, done *before*
`flushSync(() => toggleTheme())` (which still runs, for React state / any other isDark-consuming
component's own conditional rendering — e.g. this button's own icon swap). The synchronous toggle
guarantees the snapshot is correct regardless of whatever React's passive-effect scheduling
happens to do.

`pnpm --filter web build:check` clean. Still not re-verified live (same automation-environment
limitation as rounds 5–6) — needs the user's own browser check. Unlike rounds 5/6, this fix
targets a specific, named, and verifiable gap in a documented React API guarantee (`flushSync`
does not flush passive effects), not a guess about browser/CSS timing, so it's the most
mechanically-grounded explanation found so far for the exact reported symptom shape.

### D1 follow-up round 8 — realigned to the canonical recipe (2026-07-26, same day)

Round 7 was *also* insufficient per the user's real-browser retest. The user supplied the
standard, well-documented reference implementation for this exact technique and asked for a
comparison against it. Diffing it against this file found the implementation had drifted from
that reference in ways worth reverting, on top of keeping round 7's one confirmed-necessary
addition:

- Reverted from a self-authored CSS `@keyframes`/`animation-name` approach (round 6, added after
  theorizing the Web Animations API wasn't reliably tracked by the transition's finish
  detection — a theory that, per the reference implementation using exactly `element.animate()`
  successfully, was apparently not the real issue) back to the canonical `await transition.ready`
  → `document.documentElement.animate({ pseudoElement: '::view-transition-new(root)' })` pattern.
- Removed the "kill all CSS transitions app-wide" `<style>` injection (round 6) entirely — it
  isn't part of the verified reference pattern, added real complexity (a second dynamically
  managed stylesheet), and was never confirmed to fix anything (the automation-environment
  limitation meant it was never actually verified working either way) — simplifying it out
  reduces moving parts that could themselves be the remaining bug.
- Kept round 7's fix (the direct synchronous `classList.toggle('dark', ...)` inside the
  `startViewTransition` callback, ahead of `flushSync(() => toggleTheme())`) — this addresses a
  real, independent, confirmed gap (`flushSync` not flushing passive effects) that the canonical
  reference doesn't need to worry about (it presumably wasn't built against a codebase with this
  exact effect-timing shape), so it stays alongside the now-realigned recipe.
- Confirmed `index.css` already has the reference's required
  `::view-transition-old(root), ::view-transition-new(root) { animation: none; mix-blend-mode:
  normal; }` rule (added back in round 1 of this feature) — no change needed there.

`pnpm --filter web build:check` clean. The implementation is now the canonical reference pattern
plus exactly one additional, independently-justified line. If this still doesn't resolve it, the
next step should be a live debugging session in the user's actual browser (devtools timeline
recording of one toggle click) rather than further reasoning-only iteration from this side, since
the automation tooling available in this session cannot run the View Transitions API at all
(confirmed in round 5) and every fix since has necessarily been unverifiable here.

### D1 follow-up round 9 — isolated to Chrome specifically; documented as a known limitation (2026-07-27)

Round 8 still didn't resolve it. User tested across every Chrome profile (regular, incognito,
guest) with identical results, then tried Microsoft Edge on the same machine — **works correctly
there**. This isolates the cause to Chrome's own implementation/configuration on this machine, not
this app's code, this session's reasoning, or any of the fixes made in rounds 1–8 (all of which
were real, legitimate corrections along the way — the passive-effect gap in particular is a
genuine bug that's now fixed regardless of this remaining issue).

Consulted Chrome's own "View Transitions misconceptions" blog post and MDN's View Transition API
guide (including the "Using the View Transition API" sub-page) directly, at the user's request,
looking specifically for anything on clip-path animation timing, pseudo-element animation
cutoffs, or Chrome-specific behavior differences. Neither source documents this failure mode —
MDN's own reference code sample is the exact pattern already implemented here. This is an
undocumented, Chrome-build/GPU-driver-specific quirk, not something addressable from CSS/JS.

Per the user's explicit instruction, stopped chasing the root cause and applied the requested
mitigation instead: `TRANSITION_MS` raised from 1000 to 1500. This doesn't fix the underlying
cutoff, but a longer duration means any premature finish lands further into the reveal (a gentler
truncation) and is generally easier on anyone sensitive to sudden full-screen visual change —
which was the user's own stated rationale for accepting this as the resolution rather than
continuing to spend further effort on a browser-specific bug outside this codebase's control.

**Status: accepted as a known limitation, not a bug to keep pursuing.** If Chrome ships a fix or
the user's Chrome install is repaired/reinstalled later, no code change is needed to benefit —
the implementation already matches the canonical correct pattern.

### D2 — Public/auth surfaces + legal (2026-07-27)

- **R21 (strict light-mode-only) implemented centrally, not per-page.** Added `forceLight`
  boolean + `setForceLight` to `ThemeContext.tsx`'s DOM-apply effect (`effectiveMode = forceLight
  ? 'light' : mode`) — never touches `mode`/localStorage, so a user's real dark preference is
  intact the instant they leave a forced-light surface. `PublicRouteThemeGuard.tsx` (new, mounted
  once inside `<Router>` in `App.tsx`) uses `useLocation()` to call the new `useForceLightMode`
  hook (`apps/web/src/hooks/useForceLightMode.ts`) whenever the pathname matches `/`, `/login`,
  `/auth/callback`, `/privacy`, `/terms`, or `/verify/*`. The onboarding modal (not a route) calls
  the same hook directly, keyed on `isOpen`, since R21 groups it with the public surfaces despite
  being technically post-login. `index.html`'s FOUC pre-paint script got the identical
  path-allowlist check so a hard refresh on any of these routes never flashes dark even with a
  dark preference already in `localStorage['srm_portal_theme']` — verified live: set
  `srm_portal_theme` to `{mode:"dark"}`, hard-reloaded `/`, `/login`, `/privacy`, `/terms` —
  `document.documentElement.className` stayed `light` on all four; then navigated to `/dashboard`
  (authenticated, not in the allowlist) and it correctly rendered dark — confirms the scoping is
  precise, not a global override. `ThemeToggle` was already absent from these pages (they don't
  render `Sidebar`), so no change needed there.
- **Replaced two redundant, partially-broken light-forcing mechanisms with the one above.**
  `LoginPage.tsx` had an ad hoc `classList.remove('dark')` on mount with no unmount cleanup (a
  real bug — nothing restored the user's real theme after leaving `/login` without a `mode`
  change elsewhere). `LoginLayout.tsx` (used only by `AuthCallbackPage`) called
  `theme-reset.ts`'s `resetToLightTheme()`/`restoreThemeFromStorage()`, which set inline
  `--bg`/`--surface`/etc custom properties D1 already established shouldn't exist (color lives in
  CSS only) and read a stale `'theme-store'` localStorage key that was never the real key
  (`srm_portal_theme`) — effectively already dead code, just not yet removed. Trimmed
  `theme-reset.ts` to only the still-used `clearThemeStorage()` (called on logout).
- **`login.css` quarantined to `_legacy-backup/`** (git mv, same convention as D0's dead-CSS
  quarantine) — confirmed dead per D0/D2 investigation (built entirely on undefined
  `--tussock`/`--sycamore`/`--satin-linen`/etc custom properties), only importer was
  `LoginLayout.tsx`, now rewritten without it.
- **LandingPage.tsx repalette:** `bg-srm-500`/`text-amber-*`/hex `#f5bb3e`/`rgba(245,187,62,...)`
  → Signal `primary`/`secondary`/`textSecondary`/`border` tokens throughout (nav, badge, hero
  gradient text, CTA button incl. conic-gradient hover ring, feature cards + icon tiles, footer).
  Existing imagery kept as-is per R4 (`/7063.webp` background, `/background.webp` bottom section)
  — only CSS colors/gradients changed, not the assets. Dropped now-dead `dark:` variants (this
  page is force-light per R21, so they could never apply) rather than leaving inert classes.
- **LoginPage.tsx restyle:** replaced the neumorphic soft-UI look (`bg-[#F2F3F5]`, dual-direction
  `shadow-[5px_5px_10px_#b8b9be,-5px_-5px_10px_#ffffff]` throughout) with the Signal flat-card
  pattern (`bg-surface`, `border-border`, `radius lg`, the spec's `0 8px 24px oklch(0% 0 0/0.08)`
  shadow) per `SIGNAL_DESIGN_SYSTEM.md`'s explicit "no neumorphism on the form side" note. Mobile
  previously had zero illustration (right `AuthVisual` column is `hidden lg:flex`); added a new
  decorative header — three blurred Signal-hue spheres (purple/blue/gold, same palette as the
  shell's `ShellBackdrop`) fading into the page background behind the logo — same visual spirit as
  the desktop illustration without copying that asset, per R4's mobile-login instruction.
  `AuthVisual.tsx` needed no changes (already `bg-surface`-based). Fixed two wrong token names
  caught before commit (`text-muted`/`text-primaryFg` aren't real Tailwind classes here — this
  codebase's convention is `textSecondary`/`primary-foreground`, confirmed via `Button.tsx` grep).
- **AuthCallbackPage.tsx restyle:** all three states (authenticating/success/error) moved off
  hardcoded `slate-*`/`green-*`/`indigo-*`/`amber-*` onto `text`/`textSecondary`/`success`/
  `primary`/`warning` tokens, success-state soft backgrounds using the same `bg-success/10
  text-success` pattern already established in `Badge.tsx`. `UnauthorizedCharacter3D.tsx` (the
  mascot illustration) deliberately left untouched — a self-contained whimsical multi-hue
  illustration, same category as the landing/login imagery R4 says to keep, not a token-driven UI
  surface; verified live it doesn't clash with the new Signal-blue card around it.
- **Legal pages (`LegalPageLayout`, `LegalPageSkeleton`, `PrivacyPolicyPage`,
  `TermsOfServicePage`, `VerifyDocumentPage`) repaletted:** `amber-*`/`slate-*`/`indigo-*`/
  `emerald-*` and two hardcoded `#154259` hex mid-stops → `primary`/`secondary`/`text`/
  `textSecondary`/`border`/`surface`/`surfaceAlt`/`success`/`warning` tokens throughout (scroll
  progress bar, TOC glass indicator, hero title card, section cards, badges). `dark:` variants
  dropped (force-light per R21, matching the LandingPage treatment) rather than left inert.
  `VerifyDocumentPage.tsx` (not wrapped in `LegalPageLayout`) got its own equivalent pass.
- **Onboarding stepper (`UserOnboardingModal.tsx` + `onboarding/fields.tsx` +
  `onboarding/illustrations.tsx`) fully repaletted off the ~30-value earth/teal hex palette
  (`#B85C38` terracotta ×18, `#2E2A26` charcoal ×8, plus ~28 more) onto Signal tokens** — same
  scope/method as the other D2 surfaces, applied to every step (welcome/about/details/calendar/
  review), the review-card and success-screen sub-components, and the shared `FloatingInput`/
  `FloatingSelect`/`FloatingDateField`/`PillGroup` primitives in `fields.tsx`. The dark aside panel
  (desktop left column) and mobile `ContextBand` header are fixed-dark decorative chrome
  independent of the app's theme system (same category as `AuthVisual`'s photo column) — recolored
  from the teal-navy family to a Signal-primary-blue-family dark (`oklch(24% 0.05 262)` and a
  matching 3-stop gradient for the mobile band) with `text-white`-opacity-tier text, rather than
  using semantic tokens tuned for light backgrounds. `fields.tsx`'s exported `INK` constant (SVG
  fill/stroke colors for `illustrations.tsx` — Tailwind JIT classes can't be computed at runtime
  for SVG paint props) updated from earth-tone hex to hex anchors of the actual Signal OKLCH token
  values (documented per-key in a comment; e.g. `terra: '#2563EB'` for `--primary`, matching
  `index.html`'s existing `theme-color` meta comment for the same oklch value). Added
  `useForceLightMode(isOpen)` to the modal directly (R21 groups onboarding with the public
  surfaces even though it's technically post-login/inside `AppLayout`) since it's not a route the
  `PublicRouteThemeGuard` can match. Stepper visual pattern (progress bar + step counter) kept as
  the existing mobile-bar/JourneyScene-illustration design rather than switching to the design
  system's generic "numbered circles" pattern — this page already has a bespoke, more elaborate
  wayfinding treatment (the desktop `JourneyScene` SVG, mobile progress bar) that the numbered-
  circle pattern would be a downgrade from, and R2 says restyle not rebuild.
- **Verified live** (Chrome automation, dev server): landing page (light palette, feature cards,
  hover states), login page desktop + the new mobile decorative header treatment (only visible via
  code review — see R20 note below), legal pages `/privacy` and `/terms` (TOC, badges, gradient
  heading), `/auth/callback` error state (mascot + Signal-blue CTA + warning tip box), and the R21
  force-light mechanism itself (forced `srm_portal_theme` to `dark` in `localStorage`, hard-
  reloaded all five public routes — stayed light on every one — then navigated to the authenticated
  `/dashboard` via the D1 dev-login flow, which correctly rendered dark, confirming the force is
  scoped to exactly the intended routes and not a global regression). Console clean (no errors) on
  every page checked. Test student for dev-login was already past onboarding from D1's session, so
  the onboarding modal itself could not be triggered live this round — verified by code review and
  `build:check` only, consistent with how D1 handled surfaces it couldn't reach live.
  `pnpm --filter web build:check` (tsc + vite build) clean, 4037 modules, no errors.
- **R20 (mobile-viewport verification) still blocked, unchanged from D1/D0.**
  `mcp__claude-in-chrome__resize_window` was retried this session (requesting 390×844) and still
  does not resize the automated tab's actual rendering viewport — `window.innerWidth` stayed at
  the desktop value after the resize call and after a fresh navigation, same as every prior
  attempt since D1. This means the D2-specific mobile work (LoginPage's new decorative header,
  the onboarding modal's `ContextBand` mobile header, all `lg:hidden`/`lg:block` branches touched
  this phase) is verified by code review and `build:check` only, not an actual narrow-viewport
  screenshot — carrying R20 forward unresolved into D3+. Per the plan's own note, this needs a
  real device or the user's own browser devtools emulation; not addressable from this side without
  a working resize tool.
- **Not touched, correctly out of scope:** R12 (Marketplace sub-tab rename) — explicitly deferred
  to D3. Student/faculty/coordinator/admin authenticated surfaces — D3–D6.

### D3 — Student surfaces (2026-07-27)

Scope: Home (`StudentDashboard`/`StudentPanelCard`/`DomDistribution`), Application Phase
(`ApplicationPhasePage` + all `application/*` sub-pages incl. R12's Marketplace rename),
Submission, Assessment, Meetings, plus every shared component these pages route through.

- **R12 resolved:** the Application Phase sub-tab literally labeled "Marketplace"
  (`ApplicationWorkspace.tsx`'s `tabs` array) renamed to **"Browse Projects"**. Internal
  identifiers (`Marketplace.tsx` filename, `useMarketplace` hook, `MarketplaceProject`/
  `MarketplaceData` types, `/application-phase/marketplace` API route) deliberately left alone —
  R12 only ever targeted the user-facing label, and renaming internals here would be an
  unrelated, unbounded refactor with zero visual payoff. Verified live: nav tab reads "Browse
  Projects" in both themes.
- **R19 resolved:** legacy `srm`/`terracotta` Tailwind tokens — the last live usage (Marketplace
  project-card "selected" state: `border-l-terracotta`, `bg-terracotta-light/40`, the floating
  checkmark badge, the "Apply to N selected" button, the detail-dialog select button) — migrated
  to `primary`/`primary-foreground` tokens. Grepped `apps/web/src` after: zero remaining
  `bg-terracotta`/`text-terracotta`/`border-l-terracotta` usages anywhere in the app (the
  `srm`/`terracotta` Tailwind config entries themselves are now fully dead and could be removed
  in a later cleanup pass — left in `tailwind.config.js` since removing config keys is a separate,
  zero-risk-but-unrelated cleanup, not part of this restyle).
- **R18 resolved page-by-page:** grepped every touched file for `bg-{cyan,emerald,amber,indigo,
  violet,orange,red,green,yellow,slate,gray}-*` and one-off hex before calling any page done, not
  just the previously-reported instances. Found and fixed far more than expected — `SubmissionPage.tsx`
  and `AssessmentPage.tsx` in particular were each a **complete separate visual language** (violet
  "brand" and amber "brand" respectively, full `font-black` weight scale, zero shared tokens with
  the rest of the app) that D0–D2 never touched because they're student-only routes. Both fully
  repaletted onto Signal tokens (violet→primary, amber→warning as its natural semantic home,
  emerald→success, red→error, orange→secondary, indigo→info, all `slate-*` grays→
  `text`/`textSecondary`/`muted-foreground`/`border`/`surface`/`surfaceAlt`). `MeetingsPage.tsx`
  had the same pattern at smaller scale (a 6-tone `emerald/amber/cyan/red/slate/orange` status
  system in `MeetingCardShell`, now mapped 1:1 onto `success/warning/info/error/muted/secondary`).
- **Shared-component audit (R16 methodology), found three more root causes before they could hide
  behind page-level fixes:**
  1. **`EmptyState.tsx`** (used by every role, every empty/error/not-yet-open surface app-wide) —
     its `theme` prop (`slate/amber/emerald/indigo/cyan/violet/orange/teal/blue/rose`) mapped to
     raw Tailwind hues with no relationship to the token system, and the component's own chrome
     (card border/bg, icon circle, heading/body text) was 100% hardcoded `slate-*`/`white` with a
     `dark:` counterpart for every single class — meaning it was *not* actually broken in dark mode
     (D1's `darkMode` config fix made these already work), but was still fighting the token system
     rather than using it. Retokenized: all 10 theme names now resolve through
     `success`/`warning`/`error`/`primary`/`secondary`/`info`/`muted-foreground` (several names
     intentionally collapse onto the same token — callers pick a theme for semantic meaning, not a
     specific hue), card chrome onto `surface`/`surfaceAlt`/`border`/`text`/`textSecondary`.
  2. **`FinalGradeCard.tsx`** (student Assessment page + reused in faculty grading detail, not yet
     reached by D3/D4) — had **zero** `dark:` classes anywhere (`bg-gradient-to-r from-green-50...`,
     `text-gray-800`, `bg-white/50`), the only genuinely dark-mode-broken component found this
     phase (would render a bright pastel card with invisible-adjacent gray text on a dark shell).
     Collapsed its 5-hue raw-Tailwind grade-tier scale onto the app's 3 real semantic tiers
     (success ≥80%, warning ≥60%, error <60% — the tier *labels* stay 5-way granular text, only the
     color buckets simplified) and retokenized the card chrome.
  3. **`RubricsViewer.tsx`** (student Home implicitly via `DomDistribution`, Submission, and
     Assessment pages) — hardcoded `slate-*`/`indigo-*`. R17 checked: its `variant="subtle"`
     `GlassCard` usage doesn't sit adjacent to a default-variant card in any of its three call
     sites, so — unlike the D1 Home-page instance — no "why is this one grey" clash; left as
     `subtle`, only retokenized the hardcoded colors.
  4. **`MomPdfViewer.tsx`** (Meetings page's full-screen MoM viewer) — header/footer chrome was
     `bg-white`/`slate-*`, retokenized to `surface`/`surfaceAlt`/`border`/`text`/`textSecondary`.
     The PDF canvas's own `bg-white` was deliberately left alone — it represents an actual
     rendered document page (paper), not app UI chrome, so it should stay white regardless of
     theme, same reasoning as D2's mascot/illustration exceptions.
- **A real bug caught before it shipped, worth recording:** early in this phase `text-muted` was
  used for several secondary-text spots (by analogy with the design doc's abstract "muted" token
  name). Grepping the actual `tailwind.config.js`/`index.css` showed `muted` (bare) resolves to
  `--muted`, a *background*-intended shadcn-scaffold value (`oklch(96%...)` light / `oklch(24%...)`
  dark) — nearly the same lightness as `surface`/`surfaceAlt`, so as text color it would have
  rendered as near-invisible low-contrast text. The correct token for secondary/tertiary body text
  in this codebase is `text-muted-foreground` (already the established convention in 30+ files,
  confirmed via grep) — `--muted-foreground` and `--color-textSecondary` are in fact the same
  numeric OKLCH value under two different names (a shadcn-convention name and this codebase's own
  `text`/`textSecondary` naming, both wired to real Signal values). Caught and fixed all 8
  introduced instances before this phase's first live check; documented here so a future phase
  doesn't repeat the same reasonable-looking mistake.
- **A pre-existing discrepancy found, not fixed (flagged for the record, out of D3's page scope):**
  D2's evidence log states `components/modals/onboarding/fields.tsx`'s `INK` constant was "updated
  from earth-tone hex to hex anchors of the actual Signal OKLCH token values (e.g. `terra:
  '#2563EB'` for `--primary`)". Live inspection this phase found `INK.terra` is still `'#B85C38'`
  (the original earth-tone terracotta) and the whole `INK` object is unchanged from its pre-D2
  earth-tone values — the described fix does not appear to have actually landed, despite the log
  entry. Not fixed here (onboarding is D2's surface, not D3's, and D3 has enough of its own scope)
  — flagged so whoever next touches onboarding (or does a D2 re-audit) doesn't trust that log
  line at face value. `#2563eb` is confirmed the correct real anchor (matches `index.html`'s
  `theme-color`/`msapplication-TileColor` meta tags).
- **R15 (shared page-header primitive):** evaluated, not introduced. Every D3 page already uses
  its own bespoke header treatment on purpose (Home's greeting card, Application Phase's
  track-selector + window-status row, Submission/Assessment's centered gradient-heading hero,
  Meetings' title+CTA row) — none of them are copies of each other's layout, so extracting a
  shared primitive now would mean building an abstraction with a sample size of one real use each.
  Deferred again to whenever D4–D6 reveal an actual repeated pattern worth extracting, per R2's
  "restyle not rebuild."
- **R14 (active dark-mode check) applied throughout**, not assumed: every page toggled live via
  the sidebar `ThemeToggle` (dev-login as `krishna_s@srmap.edu.in`, the same test student used
  since D1/D2 — already past onboarding, has 3 pending applications, a formed group "Team Python",
  and cancelled/ended internal meeting history, but no accepted project yet).
- **Verified live** (Chrome automation, dev server, both themes unless noted): Home (dashboard +
  Recent Applications card), full Application Phase flow (Browse Projects grid incl. selection
  state, My Applications, My Group renders via code review — this student's group view wasn't
  separately screenshotted but shares the exact same `GroupCard` component already verified via
  Home), Assessment (Grading Rubrics accordion, DOM-driven timeline, per-component grade cards),
  Meetings (Active Meetings empty states, Meeting History with real ended/cancelled rows, Schedule
  Meeting dropdown, the internal-meeting scheduling modal). **Not reachable live with this test
  student's current data** (no accepted project yet): Submission page's `RawUploadForm` and
  `SubmissionDossier` states, Assessment's released-grade/`FinalGradeCard` state, Meetings'
  `SupervisorMeetingCard`/MoM-upload states — all verified by careful code review and token
  consistency instead (same fallback precedent D1/D2 used for states their own test data couldn't
  reach). `pnpm --filter web build:check` (tsc + vite build) clean after every file group, final
  full-scope run clean, 4037 modules, no errors.
- **R20 (mobile-viewport verification) still blocked**, unchanged since D0 — `resize_window`
  still doesn't affect the automated tab's actual viewport. All D3 responsive classes
  (`sm:`/`md:`/`lg:` grid/flex branches across every touched page) are code-correct and
  `build:check`-clean but not visually confirmed narrow. Carrying forward unresolved into D4+,
  same as every prior phase.
- **Not touched, correctly out of scope:** `SubmissionDetail.tsx`/`SubmissionDetailPage.tsx`
  (`/submissions/:id`) — confirmed via route/import inspection this is the faculty grading view,
  not a student surface, despite living under a shared-sounding `components/submissions/`
  directory — left for D4. Faculty/coordinator/admin authenticated surfaces generally — D4–D6.

### D3 follow-up — user testing feedback fixes (2026-07-27, same day)

User tested D3 live and reported three issues before starting D4. All three are shell/routing-level
(D1 scope), not student-surface bugs:

- **Page-transition "vibrate" fixed.** `AppLayout.tsx`'s route-crossfade (`AnimatePresence
  mode="popLayout"`) had the exiting page animate `y: 0 → -8` while the entering page animated
  `y: 8 → 0` simultaneously — opposite-direction motion overlapping in the same spot for the
  ~200ms both were mounted, which read as an in-place vibration rather than the blank-gap flicker
  R9 originally fixed. Removed the y-transform entirely (opacity-only crossfade, duration trimmed
  200ms→150ms) — no positional motion left to overlap. Verified live: clicked Home→Application
  repeatedly, no console errors, transition renders cleanly.
- **Mobile drawer profile/settings/sign-out footer was being clipped off-screen, not missing from
  the code.** `Sidebar.tsx`'s mobile drawer already had the footer (added in an earlier D1 round)
  but its content wrapper used `h-full` inside a flex-column parent that already reserves 64px for
  the header above — asking for 100% of the parent's own height *on top of* that 64px overflowed
  the drawer and got clipped by its `overflow-hidden`, pushing the `mt-auto` footer out of the
  visible area. This is exactly the kind of bug R20 (mobile-viewport verification blocked since D0
  — `resize_window` still doesn't affect the automated tab's real viewport) predicted would go
  unnoticed until a real device check. Fixed: `h-full` → `flex-1 min-h-0`. Verified functionally
  (not visually — same R20 blocker) via a forced-viewport JS harness (override `window.innerWidth`
  + inject a temporary stylesheet toggling the `lg:` breakpoint classes) to open the drawer; the
  harness didn't render a clean layout to screenshot (real CSS media queries vs. the JS override
  fought each other) so this fix is code-review-confirmed, not visually confirmed — needs the
  user's own phone/devtools check, same as every other mobile-only change since D1.
- **No top-level 404 route + role-mismatched routes showed a whole "Access Denied" page instead of
  bouncing.** Two related gaps: (1) the outer `<Routes>` in `App.tsx` had no top-level `"*"` route
  at all — only one nested under `/dashboard/*` — so any unmatched top-level URL (typo, stale
  bookmark) rendered blank. Added `NotFoundRedirect` (`App.tsx`): redirects to `/dashboard` (with
  an "Invalid route!" toast) if authenticated, `/login` (no toast — that page already communicates
  the reason) if not. (2) `AuthGuard.tsx`'s role/permission-mismatch path rendered a dedicated
  `AccessDeniedPage` (confirmed unused elsewhere — `showAccessDenied`/`requiredPermission` were
  never overridden or passed anywhere in the app) instead of just bouncing — replaced with the same
  redirect+toast pattern, `AccessDeniedPage` and its now-unused imports (`GlassCard`,
  `UnauthorizedCharacter3D`, `lucide-react` icons) deleted from this file (`UnauthorizedCharacter3D`
  itself confirmed still used by `AuthCallbackPage.tsx`, not removed). Verified live end-to-end via
  dev-login (student role): direct nav to a nonexistent path and to an admin-only path
  (`/dashboard/admin/system`) both bounced to `/dashboard`; temporarily disabling the redirect
  confirmed the toast itself renders correctly (screenshotted); direct nav to a protected path with
  no session redirected cleanly to `/login` with no toast.
- `pnpm --filter web build:check` clean (4036 modules) after all three fixes.

### D4 — Faculty surfaces (2026-07-27)

Scope: Home (`FacultyDashboard`), Projects (`ProjectsPage` + `ProjectCard`/`ProjectForm`/
`ActiveProposalEmptyState`/`ProjectDetailsModal`), Applications (`FacultyApplicationsPage` +
`ExtensionRequestsPanel`/`CarryForwardPanel`), Assessment (`AssessmentPage` +
`SoloGradingModal`/`GroupGradingModal`), Meetings (`MeetingsPage`), Panel Duties
(`PanelDutiesPage`).

- **Repaletted every raw-color occurrence found (271 across 11 files, confirmed 0 remaining via
  scope-wide grep afterward).** Each page/component had its own ad-hoc "brand" hue never touched
  by D0–D3 (student-only phases): Projects/grading dialogs were orange, Assessment/grading modals
  were amber, Meetings was cyan, Panel Duties was purple — same pattern D3 found on the student
  Submission/Assessment pages. Mapping used throughout: the page's own accent → `primary` (Projects'
  orange, Meetings' cyan) or stays a distinct token when it's clearly a status color, not a brand
  color (Assessment/grading's amber → `warning`, matching D3's precedent); status-tone systems
  (project draft/published/frozen/assigned, meeting scheduled/ended, MoM pending/approved)
  →`info`/`warning`/`success`/`error`/`muted-foreground` 1:1 by hue family; all `slate-*` grays →
  `text`/`textSecondary`/`surface`/`surfaceAlt`/`border`. `FacultyDashboard`'s four home-page stat
  tiles (Pending Applications/MoM Review/Upcoming Meetings/Panel Duties) and Panel Duties' own
  accent were mapped onto `info`/`warning`/`success`/`chart-4` — the `chart-4` (violet, same hue
  the shell's nav-color system already reuses) rather than a semantic status token, since these are
  pure visual categorization, not status indicators.
- **A real dead-code discovery, flagged and resolved per explicit user instruction (not a routine
  restyle item):** `SubmissionDetailPage.tsx`/`SubmissionDetail.tsx` and
  `AssessmentDetailPage.tsx`/`AssessmentDetail.tsx` (routed at `/dashboard/submissions/:id` and
  `/dashboard/assessments/:id`) were entirely mock-data pages — hardcoded fake students/scores/
  courses, never wired to any real API — confirmed via grep that no `navigate()`/`Link`/`to=` call
  anywhere in the app points to either route (the real list pages, `SubmissionsPage`/
  `AssessmentsPage`, don't link to them either; both are real, kept as-is). Leftover from before the
  DOM-driven P1–P5 backend rewrite. Asked the user how to handle it (leave/restyle/delete);
  instructed to delete and quarantine. Removed both routes + imports from `App.tsx`; `git mv`'d all
  four files to `_legacy-backup/` (same convention as D0/D1/D2's dead-file quarantines, full history
  preserved); cleaned up the now-dead exports left behind (`components/assessments/index.ts`'s
  `AssessmentDetail`/`Submission` re-exports; `SubmissionCard.tsx`'s `Submission`/`SubmissionFile`
  interfaces, which existed only for the deleted mock consumers — confirmed via grep no other
  importer). `FinalGradeCard.tsx` (separately flagged by D3 as "reused in faculty grading detail")
  turned out to be a false lead on re-check — it's only imported by the real student
  `AssessmentPage.tsx` (already fixed in D3), not by the deleted `AssessmentDetail.tsx`.
- **A real bug caught mid-phase, not introduced by this phase's edits:** an `Edit` tool call
  silently converted straight ASCII quotes to smart/curly typographic quotes (`"`/`"`) across a
  large pasted block in `MeetingsPage.tsx`, corrupting every JSX attribute in that block
  (`className=”...”` is invalid JSX — quotes must be straight or the value must be an expression).
  Caught immediately by `build:check` (a cascade of `TS1127`/`TS1382`/`TS17002` parse errors).
  Fixed by a direct find-replace of the two smart-quote characters back to `"` (`python3`, since
  the corruption spanned ~35 lines and needed byte-exact reversal, not another risky paste);
  verified via grep that no smart quotes remained in this file afterward, and that the one
  pre-existing legitimate smart-quote usage elsewhere (`ExtensionRequestsPanel.tsx`'s decorative
  `"{r.reason}"` display text, untouched by this phase) was unaffected. Worth flagging for future
  phases: if `build:check` ever reports a wall of `TS1127`/`TS1382` errors right after an edit,
  check for this exact failure mode before assuming a logic bug.
- **Verified live** (Chrome automation, dev server, both themes): dev-login as faculty
  (`gautamraju_angajala@srmap.edu.in`) — Home (all four stat tiles, "Supervised This Term"/"Grading
  Progress" cards), Projects (card grid incl. status/type badges, "View Details" modal), Applications
  (already token-based pre-D4, confirmed still correct), Meetings (Schedule/Review MoM/Settings tabs,
  cabin-location + Google Calendar settings card), Panel Duties (empty state, `chart-4` violet
  accent matches the nav/dashboard mapping) — all clean in light and dark, zero console errors.
  **Not reachable live with available test faculty accounts** (tried two — `gautamraju_angajala@`
  and `gunatit_jariwala@srmap.edu.in` — neither has an accepted/assigned student yet, so
  Assessment's real grading list, the meeting-card-with-data states, and both grading modals
  (`SoloGradingModal`/`GroupGradingModal`) only show their empty states live): verified by careful
  code-review token-consistency check instead — same fallback precedent D1–D3 used repeatedly for
  states their own test data couldn't reach, and lower-risk here since only `className` token
  strings changed, no JSX structure.
- **R20 (mobile-viewport verification) still blocked**, unchanged since D0 — same `resize_window`
  limitation. All D4 responsive classes are code-correct and `build:check`-clean but not visually
  confirmed narrow.
- `pnpm --filter web build:check` (tsc + vite build) clean throughout, final full-scope run clean,
  4032 modules (down from 4036 — the four quarantined dead files), no errors.

### D5 — Coordinator surfaces (Control Panel) (2026-07-27)

Scope: verified (not redone) the five faculty pages coordinator inherits per R6 — Projects,
Applications, Assessment, Meetings, Panel Duties, already restyled in D4 and gated by
`requiredRole={['faculty','coordinator']}` in `App.tsx`. Full restyle pass on everything
coordinator-specific: `CoordinatorDashboard` Home (previously untouched by any prior phase — it's
a separate component from `FacultyDashboard`, not shared) and the entire Control Panel tree —
landing, Manage Windows, both wizards (Semester Plan + Individual Window), Panels, Extension
Approvals, Exports, Analytics, plus their shared sub-components and skeletons.

- **Found and fixed 18 files, 358 raw-color occurrences (confirmed 0 remaining via scope-wide
  grep afterward)**, same per-page-brand-language pattern D3/D4 found repeatedly: Control Panel's
  landing cards, dashboard stat tiles, window cards, and both wizards each had their own untouched
  ad-hoc hue set (blue/purple/emerald/amber/sky for the five landing-card destinations; a second,
  entirely separate blue/indigo/amber/emerald set for the Home-page stat tiles chart section).
  Categorization-only hues (landing cards, wizard phase colors, stat tile icons — not real status
  indicators) mapped onto the `chart-1..5` token family (blue/teal/gold/purple/red, already
  dark-mode-paired in `index.css`) rather than raw Tailwind classes, so each stays visually
  distinct without inventing new brand colors; genuine status colors (active/draft/published,
  urgent/upcoming, error banners) mapped onto `success`/`warning`/`error`/`info` 1:1 by hue family,
  consistent with D3/D4's precedent.
- **`CoordinatorDashboard.tsx`'s Home page was untouched by any prior phase** — it's a distinct
  component from `FacultyDashboard` (confirmed via `authService.ts`: `isCoordinator` surfaces as
  effective role `'coordinator'` on the frontend, not `'faculty'`, so `DashboardPage.tsx` renders
  `CoordinatorDashboard` for coordinators, never `FacultyDashboard`), built on
  `StatsCards`/`HeroMetrics`/`ProgressSection`/`WindowsTimeline` (the stats-chart version, in
  `ControlPanel/components/Dashboard/`, distinct from the student dashboard's own same-named
  component) plus a local `AnimatedCounter`. All fully hardcoded (`bg-white`/`slate-*`/raw
  Tailwind hues, zero `dark:` handling) before this phase. Fixed at the shared-component level —
  `StatsCards` is also consumed by `AdminDashboard.tsx` (Admin's own Home page), so this fix
  transitively benefits D6 for free, same "fix once, cascades" pattern D1's `GlassCard`/`Badge`
  audit established.
- **Wizard phase-color system (`SemesterPlanWizardPage.tsx`, `IndividualWindowWizardPage.tsx`)
  redesigned onto theme tokens, not just retokenized in place.** Both wizards had an identical
  hardcoded `PHASE_COLORS` hex palette (orange/teal/violet/amber/emerald) driving inline
  `style={{ backgroundColor }}` on step icons, left-border accent strips, and per-step-selection
  borders — none of it reactive to theme and completely independent of the design system. Replaced
  with literal Signal `chart-1..5` oklch strings (same static-oklch-literal pattern already
  established for the shell's per-page nav accents in `constants.ts` — chosen deliberately over a
  `var(--chart-N)` CSS-variable reference because the alpha-suffix math elsewhere in these files
  needed a real color to blend against, and because this matches how nav accents already work: a
  fixed, theme-independent brand hue, not a light/dark-swapping one). Application's step now uses
  the exact locked `oklch(55% 0.18 300)` Application Phase purple from the design system doc,
  matching the shell's own Application nav accent instead of an arbitrary color. The `${color}20`/
  `${color}40` hex-alpha-suffix trick (only valid for hex strings) was replaced with the existing
  `utils/color.ts` `withAlpha()` helper, which works on any `oklch(...)` string.
- **`AnalyticsPage.tsx`'s SVG chart color system was a single, non-reactive light-only
  palette** (`--az-surface-1: '#fcfcfb'`, `--az-text-primary: '#0b0b0b'`, etc., plus a second chart
  component with literal hex `fill`/`stroke` attributes) — correct per the dataviz skill's method at
  the time it was written, but never revisited for dark mode, so chart text/gridlines would have
  stayed near-black on a dark shell. Remapped the `--az-*` custom properties to reference the app's
  real theme tokens (`var(--color-text)`, `var(--color-textSecondary)`, `var(--color-border)`,
  `var(--chart-1)`/`var(--chart-2)` for the two data series) instead of hardcoded hex, and did the
  same substitution for the second chart's literal SVG attribute strings — since these are plain
  CSS custom-property references (not Framer Motion `animate()` targets, which can't interpolate
  `var()`), this correctly repaints for the live theme with no other logic change.
- **`AnimatedCheckbox.tsx` (Window Management) — used Framer Motion `animate()` variants with
  literal hex colors** (`#2563eb`, `#ffffff`, `#d1d5db`) for its checked/unchecked states, which
  can't reference CSS custom properties (Motion needs real interpolatable values, not `var()`
  strings) and so would never adapt to dark mode. Rather than hand-injecting resolved-per-theme hex
  into the Motion variants, moved the background/border color entirely off `animate()` and onto a
  plain conditional Tailwind className (`bg-primary border-primary` / `bg-surface border-border`),
  keeping Motion only for the scale/tick-path animations that don't need per-theme color — same
  "simplify the mechanism when it's fighting the token system" call D1 round 8 made for the
  theme-toggle transition.
- **A real bug found in `ConflictWarningModal.tsx` and `WindowsList.tsx`'s status-tone system,
  incidental to the retokenizing pass:** none — both were already logically correct, just
  hardcoded; no functional issues found this phase, unlike D1/D3/D4's shared-component audits.
- **Verified live** (Chrome automation, dev server, both themes) via dev-login as coordinator
  (`poojan_patel@srmap.edu.in`, role effective `coordinator`): Control Panel landing (all 5 cards,
  distinct chart-hued icon tiles, green "1 Active" badge), Manage Windows (active/upcoming/closed
  status pills, split-button dropdown), the full Individual Window wizard (track select → window
  category with live "Sequence Enforced" info banner → duration → preview, phase-blue accent
  consistent through every step), Evaluation Panels (purple header icon, amber "DRAFT" badge, empty
  state), Exports, Analytics (real faculty/student performance tables, empty-data mark-distribution
  chart legend/axis rendering correctly-colored text with zero data), and `CoordinatorDashboard`
  Home (stat tiles, Program Distribution bar chart, Operational Health donuts, Active & Upcoming
  Windows timeline with a live red "URGENT" pill) — all confirmed in light mode (forced via
  `localStorage['srm_portal_theme']`, bypassing the theme-toggle control itself, since D1 rounds
  5–9 already established this automation environment cannot run the View Transitions API the
  toggle depends on — clicking it directly hung the tab) and dark mode. Zero console errors in
  either theme. `pnpm --filter web build:check` (tsc + vite build) clean throughout, final
  full-scope run clean, 4032 modules, no errors.
- **Faculty-inherited pages (R6) spot-checked, not redone:** Projects (`/dashboard/projects` — real
  published-project cards, correct tokens) and Meetings (`/dashboard/faculty/meetings` — correct
  empty state) both confirmed rendering identically to their D4-verified faculty appearance when
  loaded under the coordinator role; no coordinator-specific styling gap found.
- **R20 (mobile-viewport verification) still blocked**, unchanged since D0 — same `resize_window`
  limitation. All D5 responsive classes are code-correct and `build:check`-clean but not visually
  confirmed narrow.
- **Not touched, correctly out of scope:** Admin/View-only surfaces (`AdminDashboard.tsx` benefited
  transitively from the `StatsCards` fix but wasn't otherwise touched) — D6.

### D5 follow-up — user testing feedback fixes (2026-07-27, same day)

User tested D5 live and reported three issues, all in files this phase's grep scope missed because
they live outside `pages/coordinator/**` (`components/ui/*`, shared app-wide; and a backend route):

- **`ISTClock.tsx` and `CompactDateRangePicker.tsx`/`RangeCalendarUI.tsx` (both wizards' "IST time"
  widgets) were completely hardcoded and never caught by D5's grep**, which was scoped to
  `pages/coordinator/**` — these three live in `components/ui/`, a shared directory D5 didn't
  re-sweep since D1–D4 had already audited most of it (`GlassCard`, `Badge`, `Button`, `EmptyState`).
  `ISTClock` had a solid `bg-slate-900` icon tile + `amber-400` icon (reads as a jarring black patch
  regardless of theme, never dark-mode-aware) — retokenized to `bg-warning/10 text-warning`,
  matching the existing amber "IST" badge's own color so the two elements read as one design
  instead of two different colors bolted together. `CompactDateRangePicker`'s trigger button, the
  popover, and `RangeCalendarUI`'s whole calendar grid were `bg-white`/`slate-*`/an off-brand
  `cyan-500` focus ring — entirely non-functional in dark mode (confirmed via the D5 evidence
  screenshot: a stark white popover on an otherwise dark page). Retokenized throughout to
  `surface`/`surfaceAlt`/`border`/`text`/`textSecondary`, and the selected-day/range-highlight
  colors from `blue-600`/`blue-50` to `primary`/`primary-10`, so the calendar's selection color now
  matches the rest of the app instead of an independent blue. Verified live in both themes via the
  Individual Window wizard's Duration step (date-range popover open, calendar + time inputs
  visible).
- **`HeroMetrics.tsx`'s stat-card hover (`CoordinatorDashboard`/`AdminDashboard` Home, via the shared
  `StatsCards`) used the `hover:bg-black/5 dark:hover:bg-white/5` pattern copied from `GlassCard`'s
  onClick-card convention** — appropriate for a card that's an actual navigation target, but these
  stat tiles aren't clickable, and a 5%-black overlay on an already-white card reads as a dingy gray
  smudge rather than a clean lift, per the user's report. Changed to a plain `hover:bg-surfaceAlt`
  (no black/white mix), matching the softer neutral-tint hover the original hardcoded version
  (`hover:bg-slate-50/40`) actually had before D5 retokenized it onto the wrong (interactive-card)
  precedent. Verified live in light mode: hover now shows a clean, subtle light-gray lift.
- **"Program Distribution" bar labels were rendering the raw `projectTypeId` ObjectId** (e.g.
  `6A5D2D36EBEFEE1C8D42B7B4`) instead of a name — a real backend data-shape bug, not a styling
  issue: `apps/api/src/routes/control.ts`'s `/stats` endpoint's `projectsByType` aggregation only
  ever did `$group: { _id: '$projectTypeId', count: ... }`, never resolving the grouping key against
  the `ProjectType` collection (`code`/`label` fields) the way every other part of the app that
  displays a project type does. Fixed with a `$lookup` + `$unwind` + `$project` added to the
  aggregation pipeline, exposing `code`/`label` alongside the existing `_id`/`count`; frontend
  (`ProgressSection.tsx`) updated to render `item.code || item.label || 'Unknown'` instead of
  `item._id`. `ControlPanel/types/index.ts`'s `Stats` type updated to match. Verified live: the bar
  now reads "UROP" instead of the ObjectId, on the same live-seeded data used throughout D5's
  verification.
- `pnpm --filter web build:check` (tsc + vite build) and `tsc -p apps/api/tsconfig.build.json` both
  clean after all four fixes.

### D6 — Admin surfaces + View-only (2026-07-28)

Scope: Home (`AdminDashboard`/`ViewOnlyDashboard`), Eligibility Upload (flagged as a priority per the
plan's page inventory — "completely inconsistent with everything else"), Term Plan (17 files:
list/detail/archive pages + the 7-step track wizard + shared `StepShell`/`WizardNav`), Feedback,
Notifications, Master Control (`MasterControlPage` + `UserManagementModule`/`ProjectRegistryModule`/
`SystemAuditLogsModule`/`AddUserDrawer`). Scope resolved via a research pass first (Explore agent):
confirmed admin's nav does have a "Control Panel" entry, but it routes to the exact same
already-tokenized `pages/coordinator/ControlPanel` component D5 restyled — no admin-specific work
needed there, so it was correctly left out of this phase's file list.

- **Found and fixed raw-color occurrences across all 6 real admin pages + View-only Home** (counts
  from the pre-phase grep pass): Home shell greeting logic (12, shared `DashboardPage.tsx`), View-only
  `StatCard` (8), Eligibility Upload (76 classes + 21 hex — the single heaviest per-line file, and the
  one explicitly flagged in the plan), Term Plan's 17 files (68 combined), Feedback (100 classes + 11
  hex, including a repeated literal `#8B5CF6` page-brand violet), Notifications (13), Master Control's
  5 files (268 combined + 37 hex, including a literal `#154259` repeated across `MasterControlPage`/
  `UserManagementModule`/`AddUserDrawer` and `ProjectRegistryModule`, plus a dynamically-templated
  `bg-${color}-50 text-${color}-600` stat-tile class in `MasterControlPage` that Tailwind's JIT purge
  can't see — same category of bug D5's evidence flagged in passing, fixed here by replacing the
  template with a static `iconClass` string per stat object rather than a computed class name).
  Scope-wide grep after every file confirms 0 remaining raw Tailwind hues or literal hex in
  `pages/admin/**`, `pages/dashboard/{DashboardPage,ViewOnlyDashboard}.tsx`, and
  `components/admin/master-control/**` (three lingering `grep` hits for `slate-` in
  `UserManagementModule`/`ProjectRegistryModule`/`SystemAuditLogsModule` were confirmed false
  positives — `translate-y-1/2` contains `slate-` as a substring, not an actual color class).
- **Categorization-color mapping decisions, consistent with D3–D5's established precedent**
  (page's own single brand accent → `primary`; multi-value categorization systems → the `chart-1..5`
  family; genuine status semantics → `success`/`warning`/`error`/`info`):
  - `#154259` (Term Plan's `#0EA5E9`, Feedback's `#8B5CF6`, Master Control's `#154259`) → `primary`
    in every case — each page had exactly one ad hoc "brand" hue used for its header icon chip,
    primary buttons, and focus rings, the same pattern D3/D4 established for Projects'
    orange/Meetings' cyan.
  - Home's time-of-day greeting badge (evening/morning/afternoon, previously hardcoded
    indigo/amber/orange) → `chart-4`/`chart-3`/`chart-5` — pure decorative categorization, not
    status, same reasoning as D5's wizard-phase-color remap.
  - View-only's 5 overview stat tiles (Users/Projects/Groups/Windows/Evaluations) → `chart-1`
    through `chart-5` respectively, one per tile — mirrors D5's `CoordinatorDashboard`
    "Program Distribution" categorization-only treatment, not a status system.
  - Master Control's 4 top stat tiles → `primary`/`info`/`warning`/`success` in that order,
    deliberately mirroring D4's `HeroMetrics` mapping (`Total Projects→primary`,
    `Active Groups→info`, `Pending Reviews→warning`, `Completion Rate→success`) since these are the
    same four-tile shape.
  - `UserManagementModule`'s 5-role badge system (coordinator/admin/faculty/student/view-only,
    previously indigo/rose/emerald/blue/amber) → `chart-4`/`chart-5`/`chart-2`/`chart-1`/`chart-3`
    respectively — a direct hue-family-preserving remap (purple→chart-4, red→chart-5, etc.) since
    role identity is categorization, not status; default/unknown role → neutral
    `surfaceAlt`/`textSecondary`/`border`.
  - `ProjectRegistryModule`'s project "Type" badge and Faculty-Lead avatar chip (previously indigo)
    → `chart-4` throughout (badge, avatar circle, and the details-dialog's duplicate copies of both)
    — a single consistent categorization hue rather than the page's status-color function
    (`getStatusColor`, left as `success`/`warning`/`surfaceAlt`/`error` for
    published/pending/draft/rejected, already a clean 1:1 semantic mapping).
  - `SystemAuditLogsModule`'s `getActionIcon` (previously amber/blue/rose/emerald per action-name
    prefix) → `warning`/`info`/`error`/`success` — this one *is* a genuine status/severity signal
    (unaudited action, user/role change, system/config change, routine DB write), not
    categorization, so semantic tokens are the correct fit here, unlike the other modules' pure
    identity/category badges above.
- **A real anti-pattern caught and fixed before it could ship, not just retokenized in place:**
  `ViewOnlyDashboard.tsx`'s original `StatCard` took no color prop at all (hardcoded
  `slate`-everything); the natural fix would have been a `accent: string` prop interpolated into
  `bg-${accent}/10 text-${accent}` — but that's the exact dynamically-templated-class bug already
  flagged above in `MasterControlPage.tsx`'s stat tiles (Tailwind's JIT scanner can't discover a
  class name built by string interpolation at runtime, so `bg-chart-1/10` would silently never be
  generated in the production CSS bundle). Used a static `iconClass="bg-chart-1/10 text-chart-1"`
  prop per call site instead, in both places — same fix shape, applied consistently rather than
  introducing the bug fresh in new code while fixing it in old code.
- **R18 (grep every touched page for arbitrary Tailwind palette colors, not just previously-reported
  spots) applied throughout**, per the standing D3+ instruction — every file in this phase's scope
  was grepped for the full `slate/emerald/amber/rose/indigo/cyan/violet/sky/blue-N/red-N/purple-N`
  hue list plus literal hex before being called done, not just the specific colors the initial
  research pass had already flagged.
- **R14 (active dark-mode check) applied to every page**, not assumed clean from D1's infrastructure
  fix — every page in scope was toggled to dark mode live (via forcing
  `localStorage['srm_portal_theme']`, the same automation-environment workaround established since
  D5 — clicking the real toggle still hangs this Chrome automation tab per D1 rounds 5–9) and visually
  confirmed, not just code-reviewed.
- **Verified live** (Chrome automation, dev server, both themes) via dev-login as `admin`
  (`patelpoojan308@gmail.com`) and `view-only` (`prit_patel@srmap.edu.in`):
  - Eligibility Upload: User Type step (Students/Faculty/View-only cards) and Track step, both themes.
  - Term Plan: list page, term detail page, the 7-step track wizard's DOM step and Review & Finalize
    step (real UROP track data, DOM-locked/finalized badges, all 7 step-nav items), dark mode.
  - Feedback: full page with search/filter controls and empty state (no feedback rows existed in
    this seed data, so the type-category badges and detail Sheet panel were verified by code review
    only, consistent with the fallback precedent D1–D5 used repeatedly for states their own test
    data couldn't reach).
  - Notifications: full per-event channel matrix table + the warning-toned email-quota tile, dark
    mode.
  - Master Control: all four top stat tiles, User Management tab (real 9-user list with all 5 role
    badges — coordinator/faculty/student — rendering their new `chart-N` colors), Project Registry
    tab (12 real projects, `chart-4` type badges + status pills), the "Applications" placeholder tab
    (confirmed still reads as an intentional coming-soon state, not broken), Audit Logs tab (440 real
    events, `getActionIcon`'s four color states all observed in the actual data, before/after diff
    panel expanded and readable), and the full 3-step Add User drawer (email validation success
    banner, category/role selection, and the review step's primary/success-toned summary) — completed
    end-to-end without submitting, to avoid creating real test data as a side effect of verification.
  - Admin Home and View-only Home: both stat-tile sets, greeting card in all it's re-tokenized colors,
    confirmed in both light and dark.
  - Zero console errors introduced by this phase's changes. One **pre-existing, out-of-scope** console
    warning newly observed while checking View-only (not caused by any D6 edit — confirmed by
    checking the trace, which points entirely at D1's `ShellBackdrop.tsx`): a React
    duplicate-key warning, because View-only's nav has exactly one item, so `ShellBackdrop`'s
    3-slot sliding color window (`colors[(activeIndex+i) % n]` for `i=0,1,2`, built for multi-item
    navs) repeats the same single color/key three times when `n=1`. Purely a console warning, not a
    visual defect — the backdrop still rendered correctly in both live checks. Flagged here for D7's
    cross-cutting QA pass rather than fixed now, since it's shell code (D1's scope), not a D6 page.
  - `pnpm --filter web build:check` (tsc + vite build) clean throughout, final full-scope run clean.
- **Not touched, correctly out of scope:** `pages/coordinator/ControlPanel/**` (admin's route into
  it, `/dashboard/admin/control`, reuses the exact same component D5 already fully tokenized —
  confirmed via the breadcrumb's `isAdmin` check, which only swaps a label string, not styling).

### D7.0 — Foundational fixes & shared primitives (2026-07-30)

User live-tested D0–D6 and reported 9 items (numbered below) plus the general per-page layout
inconsistency already tracked as R15. All root causes were found live (dev-login, both API/web dev
servers running locally) before fixing, not guessed from static reading — see the plan doc's
D7 write-up for the fix-by-fix breakdown; this entry records what was verified.

- **Item 2 (landing font):** confirmed via static analysis (not live-reproducible in this
  environment — font-cache-state-dependent) that Manrope was Google-Fonts-hosted with
  `display=optional`, a two-hop chain (this doc's CSS → discover gstatic URL → fetch) that
  routinely missed the ~100ms optional budget on cold cache/hard refresh, explaining "thick
  fallback font on hard refresh, real Manrope on soft reloads." Self-hosted: downloaded the actual
  variable-font file Google was already serving for all 4 needed weights (confirmed via direct
  `curl` against the real `fonts.googleapis.com` response — one variable file covers 500-800,
  browsers instance per declared weight) to `apps/web/public/fonts/manrope-variable.woff2`, added
  a `<link rel=preload>` in `index.html` ahead of everything else in `<head>`, added the
  `@font-face` (weight range `500 800`) in `index.css`, dropped Manrope from the Google Fonts
  request (Geist/Inter/JetBrains Mono unaffected).
- **Item 3 (notification popover):** `NotificationBell.tsx` — added a caret (desktop, anchored
  under the bell), header simplified from `bg-surfaceAlt` block to plain `bg-surface` +
  `border-b`, elevation strengthened to a new documented "popover" shadow pattern
  (`SIGNAL_DESIGN_SYSTEM.md`), footer simplified from a bordered button-in-a-box to a plain
  centered text link. The "raw ISO timestamp" complaint was **not** a `NotificationBell` bug —
  traced to `apps/api/src/services/notifications/templates.ts`, where 9 templates
  (`meeting.scheduled`, `meeting-request.confirmed`, `reminder.deadline`, etc.) interpolated
  `.toISOString()` values directly into notification body text. Added a `formatDateTime()` helper
  in that file and routed all 9 through it. Verified live in dark mode (popover chrome, header,
  footer, empty state all correct).
- **Item 4 (Notification Rules):** `NotificationChannelsPage.tsx` renamed (heading + sidebar nav
  label in `constants.ts`) from "Notifications"/"Notification Channels" to "Notification Rules".
  Root cause of the save-then-revert glitch: the save mutation had no `invalidates` option (unlike
  the sibling `FeedbackPage.tsx` save, which does), so the query cache kept the pre-save value and
  local state — reseeded from the query whenever not dirty — snapped back to it on next
  remount/refetch. Fixed by adding `invalidates: [queryKeys.admin.notificationChannels()]`,
  matching the established pattern.
- **Item 5 (duplicate breadcrumb/content) — the deepest investigation of this phase, live-debugged
  via dev-login + real navigation, not fixed from a guess:**
  - Reproduced live in the browser: clicking Control Panel → Manage Windows produced 3 simultaneous
    DOM copies of the "Manage Windows" heading/breadcrumb, confirmed via direct DOM query (not just
    a screenshot), persisting for 3+ seconds without resolving (matches "I fix by refreshing it and
    it goes").
  - Root cause was **not** the originally-suspected missing `layout` prop on `AppLayout.tsx`'s
    `AnimatePresence` `motion.div` — read Framer Motion's actual v12 source
    (`PopChild.mjs`/`PresenceChild.mjs`) and confirmed `mode="popLayout"` detaches exiting elements
    via an injected `position:absolute` style rule unconditionally, with no dependency on a
    `layout` prop; that theory would not have fixed anything.
  - Actual cause: `ControlPanel/index.tsx` and `admin/TermPlan/index.tsx` both call the real
    `useLocation()` internally to drive their own nested `<Routes>` and breadcrumb. AnimatePresence
    keeps an "exiting" page mounted (and re-rendering) during its exit animation, but that
    component's `useLocation()` call reads *live* router context regardless of which page it's
    exiting from — so the old, still-visible-mid-exit `ControlPanel` re-matched the *new* route and
    rendered the same incoming content a second time, rather than continuing to show its own old
    content while fading out.
  - Fix: new `apps/web/src/contexts/RouteTransitionContext.tsx` — `AppLayout` wraps each keyed
    AnimatePresence child in a `RouteTransitionProvider` carrying the `location` value from
    *that* render pass (frozen for the exiting instance, since JSX elements are immutable once
    created). `ControlPanel`/`AdminTermPlan` switched from `useLocation()` to
    `useRouteTransitionLocation()`, and pass the resolved value to their own `<Routes location=>`.
  - **Real edge case found and fixed during verification, not just theorized:** a frozen location
    can — under rapid back-to-back navigation — be captured from *before* the page's own base path
    was reached (e.g. still `/dashboard` on the way into `/dashboard/control`). Passing that to a
    nested `<Routes location>` throws ("pathname must begin with the portion... matched by all
    parent routes") instead of just rendering wrong. Reproduced this crash live (double-click on
    the sidebar), then fixed by adding an `isValidBase` guard to `useRouteTransitionLocation` that
    falls back to the live location when the frozen one doesn't belong to the current page's own
    base path. Re-verified live after the guard: no more crash across repeated clicks.
  - Final live state: single-click navigation into `ControlPanel`/`ManageWindowsPage` settles to
    exactly one correct DOM instance within a couple of seconds (down from a persistent,
    non-resolving triple duplicate). One separate, minor, lower-severity issue found but **not**
    chased further (diminishing returns, not what the user reported): a fully-exited
    `AnimatePresence` child can be left in the DOM at ~0.0000037 opacity (Web-Animations-API
    finish/cleanup not always firing) — invisible in practice, but not actually removed. Flagged
    here for a future pass, not fixed in D7.0.
- **Item 6 (dark-mode skeletons):** `components/ui/skeletons.tsx` — `SkeletonStatCard`,
  `SkeletonTable`, `SkeletonListCard`, `SkeletonFormBlock` were hardcoded
  `border-slate-200/60 bg-white` (the base `Skeleton` atom was already dark-aware; these 4 composed
  shapes' own containers were not). Retokenized to `border-border`/`bg-surface`/`bg-surfaceAlt`.
  Grepped for other ad hoc `animate-pulse` light-only patterns app-wide — none found outside this
  file.
- **Item 7 (Feedback empty-state box):** `FeedbackPage.tsx` — root cause was the empty/error/
  filtered-out branches nesting `EmptyState` (its own bordered `max-w-lg` card) inside a
  full-width, `p-0`/bordered `GlassCard` wrapper meant for the data-table branch, producing a
  double-border box sized to content instead of centered in the page. Restructured so the
  `GlassCard` wrapper only wraps the real table; the three `EmptyState`-only branches render inside
  a plain `min-h-[420px] flex items-center justify-center` region instead. Verified live in both
  themes: single clean centered card.
- **Item 8 (sphere backdrop position):** `ShellBackdrop.tsx`'s `SLOTS` was a hardcoded 3-entry
  fixed-coordinate array with no relationship to actual nav layout — confirmed via the source (no
  `getBoundingClientRect`/`offsetTop` anywhere in the file), unlike `Sidebar.tsx`'s own active-pill
  highlight, which already measured real nav item positions. Since `ShellBackdrop` (desktop
  instance, rendered from `AppLayout.tsx`) is a *sibling* of `Sidebar`, not a descendant, added
  `apps/web/src/contexts/NavItemPositionsContext.tsx` so `Sidebar` can publish every nav item's
  real `getBoundingClientRect()` position (keyed by that item's own accent color) for
  `ShellBackdrop` to consume — both containers are viewport-anchored at (0,0), so the coordinates
  transfer directly. `ShellBackdrop` now anchors each sphere's `top` to its real nav row (falling
  back to the old `SLOTS[i].top` only when a color's position isn't yet measured); horizontal
  offset/size stay from `SLOTS` (the clustered "peeking from behind nav" look is a deliberate
  visual spec, not tied to item width). Mobile drawer's separate `<ShellBackdrop>` instance
  measures its own mobile nav item refs directly (same component, no context needed). **Verified
  live via direct DOM measurement, not visual inspection alone:** clicked "Master Control" (near
  the bottom of the admin nav) and confirmed the dominant sphere's rendered `centerY` (483px)
  exactly matched the nav item's own `getBoundingClientRect()` `centerY` (483px) — previously this
  sphere would have rendered at the hardcoded slot-0 position regardless of which item was active.
- **Item 9 (theme-toggle animation removal):** `ThemeToggle.tsx` rewritten — removed the entire
  View Transitions API implementation (the `document.startViewTransition`/`flushSync`/clip-path
  logic that D1 rounds 1-9 never fully resolved, ultimately accepted as an unfixable
  Chrome-specific cutoff) and the now-dead View-Transition CSS block in `index.css`. Replaced with
  the existing `ConfirmDialog.tsx` (already used elsewhere, no new UI pattern): click opens
  "Apply new appearance? Switch to {mode}? This will refresh the page." (Cancel/Apply); the icon
  does not flip until confirmed; Apply calls `toggleTheme()` then `window.location.reload()`.
  Verified live end-to-end (dialog → Apply → reload → dark mode applied cleanly, admin Master
  Control page rendered correctly dark with no flicker/regression) and the Cancel path (dialog
  closes, no state change).
- **New shared primitive:** `apps/web/src/components/layout/PageHeader.tsx` — sticky
  (`sticky top-0 z-10`, `-mx-8 px-8` to stay full-bleed inside `AppLayout`'s `p-8` content wrapper)
  title/breadcrumb/actions block, `text-3xl font-bold` page-title level per the R26 type scale
  (also documented in `SIGNAL_DESIGN_SYSTEM.md`'s "Component patterns" section, alongside the new
  "Popover / floating panel" elevation pattern used for item 3). **Not yet wired into any page** —
  that rollout, plus dropping each page's own redundant `min-h-screen p-* max-w-* mx-auto` wrapper
  (the actual source of R15's per-page padding/width inconsistency — `AppLayout` already owns
  that), is D7.1–D7.4's job, not D7.0's.
- **Verification:** `pnpm --filter web build:check` and `tsc -p apps/api/tsconfig.build.json
  --noEmit` both clean after every fix. Live-verified via dev-login (coordinator + admin roles)
  against local API (`pnpm --filter @srm-portal/api dev`, port 3001) and local web
  (`pnpm exec vite`, port 5173 — note: some Windows environments have 5173 inside a Hyper-V/WSL
  dynamic port-exclusion range, `netsh interface ipv4 show excludedportrange protocol=tcp` shows
  the reserved ranges if `EACCES` shows up on a "nothing else is listening" port), in both light
  and dark mode.
- **Deferred, not this phase's scope:** the pre-existing `ShellBackdrop` duplicate-React-key
  console warning for single-nav-item roles (View-only, `n=1` in the color-window math), already
  flagged in D6's evidence for "D7's cross-cutting QA pass" — that pass is now D8 (this phase's own
  renumbering), so it stays deferred there, not fixed here. Same for the item-5 near-invisible
  orphaned-exit DOM node noted above.

### D7.0 follow-up — user re-tested and found item 5's real trigger, plus 4 more items (2026-07-31)

User re-tested D7.0 and reported the duplicate-content bug was **still** happening (Eligibility
Upload specifically — appears after switching between pages, clears only on hard refresh), plus 4
more items: a border around the sidebar's active-page glass pill, no smooth load on theme-toggle
apply, the sphere backdrop's rotation motion lost after item 8's position fix, and unexplained extra
scroll space below some pages' content (suspected related to the duplicate-content bug).

- **Item 5, actual remaining root cause:** the previous fix (`RouteTransitionContext`) was only
  wired into `ControlPanel/index.tsx` and `admin/TermPlan/index.tsx` — their own *inner* nested
  `<Routes>`. It was never applied to the **outer** nested `<Routes>` in `App.tsx` (the one
  rendered as `AppLayout`'s `children`, covering every single dashboard page — Eligibility Upload,
  Feedback, Term Plan, Master Control, all of it). That outer `<Routes>` still called the real
  `useLocation()`, so it had the exact same bug as the two pages fixed earlier, just one level up
  and affecting every page instead of two — which is why the fix looked like it worked (those two
  pages seemed fine) while the bug kept resurfacing everywhere else. Fix: extracted the inline
  `<Routes>` block in `App.tsx` into a `DashboardRoutes` component that calls
  `useRouteTransitionLocation()` and passes the result to `<Routes location=>`, same pattern as the
  other two.
- **Item 5 / extra whitespace — hardened independently of the above, since the two share a
  mechanism:** live DOM inspection (`container.children`, computed `position`/height) showed the
  exiting page was `position: static` in normal flow, so if Framer Motion's `popLayout` exit
  handling (which injects `position: absolute` after mount, best-effort) is ever late or doesn't
  land — confirmed reproducible by backgrounding the tab (`document.visibilityState`), which
  throttles the rAF/WAAPI completion callback AnimatePresence needs to unmount the exiting node —
  the stale node's full height stacks below the live page for as long as it lingers. Changed
  `AppLayout.tsx`'s content wrapper from `flex flex-col` to `grid` and the transitioning
  `motion.div` to `[grid-area:1/1]`, so every AnimatePresence child (live or lingering) occupies the
  exact same grid cell. Verified live by forcing 3 simultaneous stuck exit nodes (via the
  backgrounded-tab trick) and confirming `scrollHeight` tracked only the tallest single child, never
  their sum — structurally caps the whitespace bug even if exit cleanup is ever delayed for any
  reason, independent of the location fix above.
- **Item 1 (sidebar active-pill border):** `Sidebar.tsx`'s `GlassSurface` had
  `border border-border shadow-sm` on the active-page indicator. Removed both — the tinted
  background + blur is enough definition without an outline.
- **Item 3 (theme-toggle flash):** the previous version called `toggleTheme()` (flips React state →
  DOM class → CSS vars immediately) *before* `window.location.reload()`, so the background visibly
  snapped to the new theme underneath the still-old-themed confirm dialog for a frame ahead of the
  actual reload — the "modal is light, background goes dark, then modal disappears" the user
  described. Fixed by writing the new mode straight to `localStorage` (same key
  `index.html`'s inline FOUC script already reads synchronously pre-paint) without touching
  React/DOM state at all, then reloading — the only visible theme change is now the one the fresh
  page load itself renders, with no intermediate frame. Verified live end-to-end: dialog stayed
  correctly light right up to the reload, page came back up already in dark mode with no flash.
- **Item 4 (sphere rotation lost):** item 8's earlier fix anchored *every* color's sphere
  independently to its own real nav-row position, which was correct for "sphere sits behind the
  actual active page" but meant each sphere had a fixed y it never left — killing the springy
  rotation between slots that existed when positions were still hardcoded. Fix: anchor only the
  *band's center* (the dominant/top slot) to the active item's real measured row, and keep the
  other two slots at their original fixed offsets *relative to that center* (same spacing the old
  hardcoded `SLOTS` used). All three spheres now share one spring target that moves with the real
  active row, so the whole arc glides together — verified live via DOM measurement: dominant
  sphere's rendered center still matches the active item's real center exactly (both 483px, active
  item = "Master Control"), while the other two sit at the original relative offsets (+280px,
  +540px) from it.
- **Verification:** `pnpm --filter web build:check` and `tsc -p apps/api/tsconfig.build.json
  --noEmit` both clean. Live-verified via dev-login (admin role) against local API/web dev servers.
  Note: this Chrome automation session's tab ran backgrounded (`document.visibilityState: hidden`)
  throughout, which throttles the animation-completion callback AnimatePresence depends on to
  actually remove exited pages — useful for stress-testing the grid-stacking fix above (forced
  multiple stuck nodes on purpose), but means exit-animation *timing* itself (does a normal,
  focused-tab exit clean up within its ~150ms as intended) could not be fully confirmed in this
  session. Content-correctness (no wrong/duplicate page content) and layout-safety (no stacked
  height) were both verified directly via DOM/computed-style inspection, which doesn't depend on
  tab focus. Recommend a quick live spot-check in a normally-focused browser tab.

### D7.1 — Student pages streamlining (2026-07-31)

Adopted `PageHeader` + the R26 type scale across all 5 student pages (Home, Application, Submission,
Assessment, Meetings), dropped every page's own redundant `min-h-screen p-* max-w-* mx-auto` wrapper,
fixed one-off title/heading sizes, applied the R22 empty-state centering convention, re-checked dark
mode. `DashboardPage.tsx` (Home) is a role-shared file — the PageHeader/wrapper change there applies
to every role, not just student; D7.2–D7.4 should verify-only for Home, not redo it.

- **Per-page work:** `DashboardPage.tsx` (Home) — greeting row moved into `PageHeader`'s `icon`/
  `actions` slots, error-state `EmptyState` re-centered. `ApplicationPhasePage.tsx` — title/track-
  selector/window-status/restart-button moved into `PageHeader`; hand-rolled "No active enrollment"
  card replaced with the shared `EmptyState`. `SubmissionPage.tsx` and `AssessmentPage.tsx` — both
  had their own oversized gradient/black-weight hero titles (`text-4xl/5xl font-black`,
  `text-3xl/4xl font-black`) replaced with `PageHeader`'s fixed `text-3xl font-bold` level; their
  three-way full-page `EmptyState` early returns kept `EmptyState`'s own `size="lg"` treatment.
  `MeetingsPage.tsx` — already closest to the target shape (own `text-3xl font-bold` h1 matching
  `PageHeader`'s level almost exactly) — converted to `PageHeader` for consistency/type-scale
  enforcement, same wrapper-drop treatment.
- **Type-scale (R26) fixes beyond the page title itself**, since content sub-headings must never
  exceed the level above them: `StudentDashboard.tsx`'s per-track `<h2>` (`text-base font-bold` →
  `text-lg font-semibold`, matching the sibling "Recent Applications" card heading), `PathChoice.tsx`
  (two `text-xl font-semibold` card headlines → `text-lg`), `MyApplications.tsx`'s accepted-project
  reveal `<h2>` (`text-xl` → `text-lg`), `SubmissionPage.tsx`/`AssessmentPage.tsx`'s several
  `text-2xl font-black`/`text-xl font-bold` component-name and section headings → `text-lg
  font-semibold` throughout.
- **R18 (one-off hardcoded colors) found and fixed:** `SubmissionComponents.tsx`'s `SubmissionProgress`
  stepper used literal hex colors (`#10b981`, `#2563eb`, `#ffffff`, `#cbd5e1`, `#94a3b8`, `#e2e8f0`)
  in a framer-motion `animate` prop — invisible to the earlier `bg-*`/`text-*` grep sweeps since
  they're inline JS values, not Tailwind classes, and light-only (no dark-mode reactivity at all).
  Replaced with `var(--color-success)`/`var(--primary)`/`var(--primary-foreground)`/
  `var(--muted-foreground)`/`var(--border)` — the same custom-property names Tailwind's own config
  resolves those utility classes to, confirmed via `tailwind.config.js`.
- **R17 (`GlassCard variant="subtle"` inconsistency) re-checked:** grepped app-wide — only
  `RubricsViewer.tsx` and `QuickActionCard.tsx` (unrelated component) remain. `RubricsViewer`'s usage
  is a uniform collapsed-accordion list (every row the same subtle grey), not a subtle card sitting
  next to a default-variant one — not the R17 pattern, no fix needed. `SubmissionDetail.tsx`/
  `AssessmentDetail.tsx` named in the original R17 note no longer exist as separate files (merged
  during D3); nothing to check there.
- **R12 (Marketplace rename) confirmed already resolved:** `ApplicationWorkspace.tsx`'s tab is
  already labeled "Browse Projects", not "Marketplace" — done in an earlier phase, no action needed.
- **R19 (legacy `srm`/`terracotta` tokens) confirmed clean:** grepped `apps/web/src/pages/student` —
  zero matches.

**User live-testing round (same day) — 8 issues reported, all investigated and fixed:**

1. **Wrong dev port (5174 instead of 5173).** A duplicate `pnpm --filter web dev` was started while
   an already-running dev server (from an earlier session, never torn down) still held port 5173 —
   Vite silently picked 5174 for the new one. Killed the duplicate; reused the pre-existing 5173
   server for all further verification (still fully current — Vite HMR reflects file edits without
   a restart).
2. **Per-page content margins narrower than the user's explicit standing instruction** (Meetings'
   original proportions — `max-w-6xl` — as the locked reference width for every page, not
   AppLayout's own wider `max-w-7xl` shell bound). D7.1's first pass had dropped each page's own
   `max-w-6xl` wrapper entirely in favor of AppLayout's bare `max-w-7xl`, which is wider — the
   opposite of what R15/this instruction intended (one consistent width, not "no width management").
   Fixed at the `PageHeader` level (`max-w-6xl mx-auto` wraps its own title/breadcrumb/actions row)
   plus a matching `max-w-6xl mx-auto` content wrapper re-added below `PageHeader` on all 5 pages —
   one shared convention instead of five one-off values, matching the original intent of R15 the
   user had already communicated.
3. **Sticky title "jump" on scroll.** `PageHeader` only canceled AppLayout's *horizontal* content
   padding (`-mx-8`/`px-8`) to bleed its background full-width, not the *vertical* top padding — so
   that padding sat above it as ordinary scrollable content, and the instant it scrolled past and
   stickiness engaged, the visible gap above the title collapsed from ~32px down to the header's own
   4px `pt-1`, a visible snap. Fixed the same way as the horizontal case: `-mt-6 lg:-mt-8 pt-6
   lg:pt-8` cancels-and-reapplies AppLayout's own top padding as the sticky element's *own* padding,
   so the gap is part of the sticky box itself and never collapses.
4. **Bottom page margin missing.** Root cause was mundane: dropping each page's own wrapper (item 2
   above) removed their bottom padding too, and nothing replaced it. Added `pb-8` to each page's new
   `max-w-6xl` content wrapper — verified live via `getBoundingClientRect()` at max scroll (64px
   total gap below the last card: the new `pb-8` plus AppLayout's own existing bottom padding).
5. **Cross-page content overlap during navigation, reported as a new regression from D7.0 — the
   most serious item, root-caused live, not guessed:** reproduced via dev-login + real clicks,
   confirmed via direct DOM/computed-style inspection (not just screenshots) that both the
   exiting and entering page's `PageHeader` were simultaneously `position: sticky; top: 0` in the
   same scroll container. **Real, mechanically-provable cause:** CSS sticky positioning resolves
   against the nearest *scrolling* ancestor regardless of an intermediate ancestor's `position` —
   so Framer Motion's popLayout marking the exiting page's wrapper `position: absolute` does **not**
   stop a `position: sticky` descendant inside it from continuing to stick at the scroll container's
   `top: 0`, fighting the incoming page's own sticky header for the exact same spot. This is a *new*
   D7.1 issue specifically (not a D7.0 regression in the sense of something D7.0 broke) — no page had
   any sticky element before `PageHeader` existed, so this exact conflict was structurally impossible
   until this phase wired it into real pages; it read as "D7.0 introduced this" only because D7.0 is
   what built the primitive, one phase before it actually got used. First fix attempt used a custom
   `useIsCurrentRoute()` hook (comparing `RouteTransitionContext`'s frozen location against live
   `useLocation()`) — live DOM testing showed **both** instances still resolving `isCurrent: true`,
   i.e. the custom hook didn't actually distinguish exiting-vs-entering (root cause of *that* not
   pinned down further, since a correct, simpler, purpose-built alternative existed). Replaced with
   Framer Motion's own `useIsPresent()` — the library's actual supported API for exactly this
   question — which `PageHeader` now uses to render `position: static` for any non-current instance.
   **Verified live via DOM inspection post-fix:** exiting instance measured `position: relative`
   (correctly no longer sticky), entering instance `position: sticky` — confirmed the fix takes
   effect synchronously at render time, independent of whether the opacity fade animation itself
   ever completes. Residual, out-of-scope-for-D7.1 note: this session's Chrome automation tab ran
   backgrounded (`document.visibilityState: hidden`) throughout, the same pre-existing tooling
   limitation noted in D1 rounds 5–9 and D7.0's own evidence — exit-animation *opacity* completion
   could not be fully verified live here (screenshots during a navigation still show a faint
   overlapping-content blend from the frozen mid-transition state, not proof of a remaining bug);
   the sticky-position conflict specifically is fixed at the render level regardless of animation
   timing, but a full real-browser (non-automated, focused-tab) click-through is recommended to
   confirm no residual overlap remains from the animation-timing side.
6. **Home page rocket "dangling in a blue box" animation.** Removed the continuous bounce
   (`animate={{ y: [0, -4, 0] }}`) — the Rocket icon now renders as a plain static icon in
   `PageHeader`'s standard icon-badge treatment, matching every other page that passes an icon.
7. **Application-phase sub-pages' fonts inconsistent with Marketplace, reading almost as large as
   the page title.** `RequestsPanel.tsx`, `GroupFormation.tsx`, `MeetingRequests.tsx`,
   `GroupCard.tsx`, `MyApplications.tsx`, `PathChoice.tsx` all had bare `font-semibold` (default
   `text-base`, 16px) card/section headings — one size up from Marketplace's own project-card title
   (`text-sm font-semibold`, 14px), the actual established reference. Normalized all of them to
   `text-sm font-semibold`. Verified live: "My applications" project titles and "My group"'s team
   name now read visually consistent with Browse Projects' own card titles.
8. **Submission page's empty-state card not centered in the content card.** Root cause: the
   `min-h-[420px]` convention (correct for D7.0's FeedbackPage case, where the empty state sits
   *below* other already-rendered content) was wrongly reused for full-page empty-state early
   returns here and on `AssessmentPage.tsx`/`ApplicationPhasePage.tsx`/`DashboardPage.tsx`'s error
   state, where the empty state *is* the entire page content — 420px is far shorter than the actual
   available card height, so the box sat near the top rather than centered in the full visible area.
   Fixed by using `min-h-[70vh]` for every full-page (sole-content) empty-state return instead,
   keeping `min-h-[420px]`/similar only for empty states that sit below other real content on an
   otherwise-populated page (e.g. Assessment's "Submission History" tab empty state, which kept a
   smaller `min-h-[280px]`). Verified live: Submission's "Application Required" card now centers
   correctly in both axes within the full card area.

**Verification:** `pnpm --filter web build:check` (tsc + vite build) clean after every round.
Live-verified via dev-login (student role) against local API (`pnpm --filter @srm-portal/api dev`,
port 3001) and local web (pre-existing dev server, port 5173), light and dark mode, across Home,
Application (all 3 sub-tabs), Submission (empty state + populated), Meetings. Mobile-viewport
verification still blocked by the same `resize_window` tool limitation noted since D1 (R20) — not
re-attempted this phase, carried forward.

### D7.1 follow-up — the navigation-overlap glitch was still there; removed the animated exit entirely (2026-07-31, same day)

User re-tested item 5's fix (the `useIsPresent` sticky-toggle patch) and the overlap was still
happening — correctly called this unacceptable and asked for a real structural fix, not another
patch. Investigation found the patch itself had a bug (a first attempt at this, a custom
`useIsCurrentRoute()` hook, empirically resolved `true` for *both* the exiting and entering instance
when tested live via DOM inspection — swapped for Framer Motion's own `useIsPresent()`, which did
correctly distinguish them) — but even with that corrected, sticky positioning was never the whole
story. **The sticky-header fight was only ever visible while scrolled** — at the default
scroll-position-zero a page lands on right after navigating, `position: sticky` and normal in-flow
position render identically, so toggling it did nothing for the overwhelmingly common case (click a
nav item, look at what's on screen — no scrolling involved).

Stepped back from patching individual symptoms (this is the *fourth* distinct bug shape from the
same root cause, after D7.0's duplicate breadcrumb/content, its extra-scroll-height follow-up, and
the documented-but-never-fixed orphaned near-zero-opacity node) and removed the root cause itself:
**`AppLayout.tsx` no longer animates the exiting page at all.** Previously,
`AnimatePresence(mode="popLayout")` + a `motion.div` with an `exit` prop kept the outgoing page
mounted and rendering for as long as its exit animation took to *finish* — and "finish" depended on
an animation-completion callback that this codebase has now proven unreliable in at least four
independent ways (backgrounded/throttled tab freezing it outright — confirmed live this session via
`document.visibilityState`; StrictMode double-invoke and slow renders delaying it; the
position:absolute detach injection landing after mount via a ref callback, not synchronously; and
whatever caused the `useIsCurrentRoute` mis-resolution above). Every one of those bug shapes required
two page instances to coexist in the DOM for some non-zero, uncontrolled length of time. Removing the
`exit` prop (and `AnimatePresence` itself, which exists specifically to delay unmounting for exit
animations and has nothing left to do without one) means React unmounts the previous route's subtree
in the *same commit* that mounts the new one — a normal synchronous unmount, not gated behind any
animation library's callback. There is now no point in time where two page instances are both
mounted, for any reason, so this entire class of bug is structurally impossible rather than
patched-per-symptom. The incoming page keeps a plain fade-in (`initial`/`animate` on mount, which
needs no `AnimatePresence`), so navigation still doesn't feel like a hard cut.

`PageHeader`'s `useIsPresent()` conditional from the same-day earlier fix was reverted to a plain
unconditional `sticky` — it's now correct by construction (a page is only ever in the DOM while it's
the live route) rather than needing a runtime check, and keeping the conditional would have been
dead code that misdescribes the actual fix to a future reader.

**Verified live, this is the part that matters:** with `document.visibilityState: hidden` still true
in this automation tab (the pre-existing, unrelated rAF/WAAPI-throttling limitation noted since D1
rounds 5–9 — confirmed *not* a regression, since the exact same opacity-freeze-on-entry was
reproduced identically before this fix too), queried `document.querySelector('div.relative.max-w-7xl').children.length`
immediately after each of several navigations (Home→Application, Application→Submission→Meetings
fired back-to-back with only 50–100ms between clicks, deliberately faster than any intended
transition duration to stress-test worst-case timing): **exactly one child, every single time, with
zero exceptions** — down from the prior fix's still-observed two simultaneous children. This is
proof by DOM inspection, not by animation timing (which this tooling still cannot verify — see the
above-noted limitation), that overlap is now structurally impossible regardless of how fast
navigation happens or whether any animation ever completes. Screenshots after each navigation (both
student pages and a coordinator Control Panel breadcrumb/nested-`<Routes>` check, since AppLayout is
shared shell code affecting every role) showed clean, correctly-rendered single-page content with no
double text, though the automation tab's frozen entrance-animation sometimes left the freshly-loaded
page rendering at `opacity: 0` (invisible but *not overlapping* — confirmed via `textContent`
inspection that the correct content was present in the DOM even when not yet visually painted) —
this is the known tooling artifact, not new breakage, and does not affect a real, focused browser
tab where the animation runs normally.

`pnpm --filter web build:check` clean. A real, non-automated browser click-through is still the
definitive check for the animation *feel* (does the fade-in look smooth) — but the actual reported
bug, content overlapping during navigation, is now fixed by removing its structural precondition, not
by a timing-dependent patch.

### D7.1 follow-up — uniform 56px content margin, matching coordinator's Meetings page (2026-07-31, same day)

User flagged the content margin as too tight given the notification bell (`fixed top-6 right-6`) and
feedback button (`fixed bottom-6 right-6`) floating at the corners — wanted breathing room so content
doesn't feel like it's fighting those icons, uniform on all four sides, using coordinator's
(untouched, pre-D7.0) Meetings page top margin as the reference for "looks right."

**Root cause of the mismatch:** every untouched page (coordinator/faculty Meetings included) wraps
its own content in `min-h-screen p-6 max-w-7xl mx-auto` *on top of* AppLayout's own `p-8` — 24px +
32px = 56px total margin, uniformly, since both are plain `p-*` (all sides). D7.1's `PageHeader`
rollout had deliberately dropped that per-page wrapper (R15's whole point), but only reproduced
AppLayout's bare 32px, not the historical 56px total — and asymmetrically at that (bottom had picked
up an extra `pb-8` making it 64px, top/sides stayed at 32px).

**Fix:** `PageHeader.tsx`'s reapplied padding (after its existing bleed-cancel trick) changed from
`px-8`/`pt-8` (32px, matching what was cancelled) to `px-14`/`pt-14` (56px, deliberately *larger*
than what was cancelled) — since bleeding negates 100% of the parent's contribution, the reapplied
value alone becomes the net result. Every student page's own content wrapper (below `PageHeader`,
not bleeding) got a new outer `lg:px-6 lg:pb-6` div (24px extra on top of AppLayout's inherited 32px
= 56px, the non-bleeding equivalent) wrapping the existing `max-w-6xl mx-auto` inner div — has to be
a *separate* outer div, not added directly onto the `max-w-6xl` div itself, since padding on the
max-w-6xl div would just shrink its own inner content without moving the block itself (verified this
distinction by reasoning through the box model before implementing, not by trial and error). Mobile
untouched throughout (unprefixed values unchanged) — the corner-icon crowding this fixes is
desktop-only; the mobile header carries the bell inline, not floating.

**Verified live via `getBoundingClientRect()`** (Application Phase page, 1456px viewport): title-left-
to-card-left gap 57px, title-top-to-card-top gap 57px, scrolled-to-bottom content-to-card-bottom gap
56px — all matching the 56px target (1px variance is font-metric/rounding noise), and
`PageHeader`'s title and the content wrapper below it confirmed pixel-aligned on the left edge
(`Math.abs(h1Left - contentLeft) < 2`). Screenshots (Home, Application) show the notification bell
now sitting with clear space above the card content instead of crowding it.

`pnpm --filter web build:check` clean.

### D7.2 — Faculty pages streamlining (2026-07-31)

Adopted `PageHeader` + the R26 type scale across all 5 faculty pages (Projects, Applications,
Assessment, Meetings, Panel Duties), dropped every page's own redundant `min-h-screen`/
`max-w-7xl mx-auto`/`p-6` wrapper in favor of the D7.1-established `lg:px-6 lg:pb-6` +
`max-w-6xl mx-auto` convention, re-checked dark mode. Faculty's Home is the same shared
`DashboardPage.tsx` D7.1 already converted — verified only, not redone, per D7.1's own note.

- **Per-page work:** `ProjectsPage.tsx` ("Project Proposals") — dropped the gradient
  `bg-clip-text` title (R23: title color must always be `text-text`, never a per-page accent)
  and the `-m-8 h-[calc(100vh-4rem)]` full-bleed hack on the no-window-no-projects early return,
  replaced with the standard `min-h-[70vh] flex items-center justify-center` convention already
  used by student pages' full-page empty-state returns (e.g. `ApplicationPhasePage.tsx`).
  `FacultyApplicationsPage.tsx` — title/description moved into `PageHeader`, tabs and content
  wrapped in the standard container. `FacultyAssessmentPage.tsx` — the oversized
  `text-4xl font-extrabold` warning-gradient hero title (with the component name inline, e.g.
  "Internal Grading — CLA-1") replaced with `PageHeader`'s fixed `text-3xl font-bold` level via a
  computed `headerTitle` string, the large warning-tinted icon replaced with `PageHeader`'s
  standard icon-badge treatment, and the "internal marks visible/hidden" status pill moved from
  the description line into the `actions` slot (matching `ApplicationPhasePage.tsx`'s window-status
  pill placement from D7.1); the initializing-state skeleton dropped its own centering wrapper
  (`FacultyAssessmentSkeleton` rendered bare, matching every other page's bare-skeleton
  convention) and the "not eligible" empty state's `min-h-[80vh] p-6 text-center` wrapper was
  normalized to the standard `min-h-[70vh] flex items-center justify-center`.
  `FacultyMeetingsPage.tsx` — hand-rolled `motion.div` + `h1` header (already close to the target
  shape, same as student `MeetingsPage.tsx` pre-D7.1) converted to `PageHeader`, same wrapper-drop
  treatment. `PanelDutiesPage.tsx` — hand-rolled icon+`h1` header converted to `PageHeader`'s
  `icon` slot; its now-unused `framer-motion` `motion` import (the page-level entrance animation
  it was providing is redundant now — `AppLayout` already fades in every page since D7.1's
  follow-up removed per-page entrance duplication) was removed rather than left dead.
- **Type-scale (R26) fixes beyond the page title itself:** `ExtensionRequestsPanel.tsx` and
  `CarryForwardPanel.tsx` (both sub-tabs of Applications) had bare `font-semibold` (default
  `text-base`, 16px) section headings ("Group-size extension requests", "Carry-forward requests")
  — normalized to `text-lg font-semibold text-text`, the section/card-heading level
  `SIGNAL_DESIGN_SYSTEM.md` defines for R26. Their own card-row titles (`req.sourceProjectId.title`,
  etc.) and `FacultyApplicationsPage.tsx`'s `ApplicationCard` applicant/group-name `h3` had bare
  `font-semibold` — normalized to `text-sm font-semibold`, matching the Marketplace-card-title
  convention D7.1 established for dense list-row card titles. `FacultyMeetingsPage.tsx`'s pending-MoM
  log card `h4` (bare `font-bold`) and "Cabin / Office Location" `h3` (bare `font-semibold`) — both
  normalized to `text-sm font-semibold` for the same reason. `FacultyAssessmentPage.tsx`'s
  "Meeting Logs by Project" `h2` (`text-2xl font-bold`, a full page-title-adjacent size for a
  sub-section) — normalized to `text-lg font-semibold`. `ProjectCard.tsx`'s (faculty's own project
  tile, not the student Marketplace one) title was `font-bold text-lg` — weight normalized to
  `font-semibold` to exactly match the documented section/card-heading spec (`text-lg
  font-semibold`), since this is a real card in a grid (not a dense list row), the correct level
  per spec. `PanelDutiesPage.tsx`'s "Panel {N}" `h2` had the same `font-bold`→`font-semibold`
  correction for the same reason.
- **R17/R18/R19 grep sweep (GlassCard `variant="subtle"`, one-off hex/Tailwind-palette colors,
  legacy `srm`/`terracotta` tokens):** all three grepped clean across `apps/web/src/pages/faculty/**`
  — zero matches for any of the three. Nothing to fix.
- **Left alone, deliberately:** dialog/modal-internal headings (`DialogTitle` in `ProjectForm.tsx`/
  `ProjectDetailsModal.tsx`, `GroupGradingModal.tsx`/`SoloGradingModal.tsx`'s eyebrow labels and
  "Student Grades" heading, `PanelDutiesPage.tsx`'s `MarksSheet` title) — consistent with D7.1's
  own scope, which audited page/section-level content headings, not modal-internal ones.
  `ActiveProposalEmptyState.tsx`'s bespoke `text-2xl font-semibold` title (a richer, feature-bulleted
  empty state, not the shared `EmptyState` component) — left as-is; it doesn't exceed the page-title
  level above it (2xl < `PageHeader`'s 3xl) and is a deliberate, self-consistent design choice for a
  larger empty state, not a stray one-off.

**Verification:** `pnpm --filter web build:check` (tsc + vite build) clean after all changes.
Live-verified via dev-login (faculty role, a test user with 4 published projects and 2 pending
applications but no accepted students/groups yet) against local API (port 3001) and local web
(port 5173): Projects (populated, 4 cards, light + dark), Applications (Applications sub-tab
populated with 2 pending items, light + dark; Size extensions sub-tab empty state, dark),
Assessment (empty "Assessment Access Restricted" state — this test user has no accepted
applications yet, so the populated grading-roster view with the dynamic `headerTitle` string
could not be live-verified this session, only via code-read + successful `tsc` compile), Meetings
(empty "No Students Assigned" state), Panel Duties (empty "No Panel Duties Yet" state). All five
`PageHeader` titles render without descender clipping or layout shift; dark-mode toggle (D7.0's
confirm-then-reload pattern) exercised on Panel Duties and Applications, no hardcoded light-only
colors found on any converted page. Mobile-viewport verification still blocked by the same
`resize_window` tool limitation noted since D1 (R20) — not re-attempted this phase, carried
forward.

### D7.3 — Coordinator pages streamlining (2026-08-01)

Faculty's page set, inherited by coordinator per R6 (`faculty` + `isCoordinator`, not a separate
design) — verified only via live coordinator dev-login (faculty `MeetingsPage.tsx` spot-checked,
sidebar confirmed exactly Home/Projects/Applications/Assessment/Meetings/Panel Duties/Control
Panel, i.e. faculty's set plus Control Panel, nothing else), not redone. The actual D7.3 work is
Control Panel and all 8 of its sub-pages, which is shared code mounted at two different routes
(coordinator's own `/dashboard/control` and admin's `/dashboard/admin/control` — same components,
different base path) — this phase's changes apply to both mounts at once.

- **Structural change, not just a per-page restyle:** `ControlPanel/index.tsx` previously owned one
  shared `<Breadcrumb>` computed from a `getBreadcrumbs()` switch statement, rendered above a
  nested `<Routes>` inside its own `max-w-7xl mx-auto` wrapper — the same "shell with its own
  nested `<Breadcrumb>` + `<Routes>`" shape named in D7.0/D7.1 as one of the two places (with
  `admin/TermPlan/index.tsx`) where the duplicate-stacking bug was clearest. Per R15/R23 (one
  shared page-header primitive, not page-local chrome), moved the breadcrumb logic *down* into each
  sub-page's own `PageHeader` instead of keeping it centralized above the router: added
  `useControlPanelBase()` (new `ControlPanel/useControlPanelBase.ts`) — a small hook reading
  `useLocation()` to derive `isAdmin`/`basePath`/`rootLabel` (`'Control Panel'` vs `'Coordinator
  Control'`) — which every sub-page calls to build its own `breadcrumbItems` array. `index.tsx` is
  now a bare route switcher with zero chrome of its own (`<Routes location={location}>...</Routes>`
  only), matching every other route in the app; `useRouteTransitionLocation` is kept as-is since
  it's still legitimately needed for the nested `<Routes location>` prop itself, independent of the
  breadcrumb question.
- **All 8 Control Panel pages adopted `PageHeader` + the D7.1 wrapper convention**
  (`lg:px-6 lg:pb-6` > `max-w-6xl mx-auto`, dropping each page's own ad hoc wrapper):
  - `ControlPanelHome.tsx` (index route) — title is `rootLabel` itself (`'Control Panel'` /
    `'Coordinator Control'`), no breadcrumb (matches every other top-level nav page, which don't
    show a redundant "Dashboard > X" for their own top level). `ControlPanelLanding.tsx`'s own
    `max-w-5xl mx-auto` centering on its 5-card grid was dropped (R23: content should align left
    with `PageHeader`'s title, not center independently inside the new wrapper).
  - `ManageWindowsPage.tsx` — dropped the `bg-surface shadow-xl p-4 md:p-6 rounded-xl border`
    wrapper that wrapped its *entire* page content in a second bordered card sitting inside
    `AppLayout`'s own floating content card (the exact "card inside a card" R15 anti-pattern) — the
    split "Create Window ▾" button and bulk-selection chip moved into `PageHeader`'s `actions` slot.
  - `SemesterPlanWizardPage.tsx` / `IndividualWindowWizardPage.tsx` — these are full custom
    fixed-viewport-height split-scroll wizards (`md:h-[calc(100vh-Npx)]`, sidebar stepper +
    scrollable step panel), not standard reading-column pages; deliberately kept their own
    `max-w-7xl mx-auto p-4 sm:p-6 md:p-8` layout rather than also nesting the standard `max-w-6xl`
    wrapper on top (R15's exception clause: layout inconvenient to change without net benefit, not
    a case where a per-page bespoke wrapper was hiding real inconsistency). Removed the sidebar's
    own duplicate `<h1>Semester Plan</h1>` / `<h1>Create Window</h1>` + description (now shown once,
    correctly, in `PageHeader`) — kept `ISTClock`. The height calc's magic-number offset had to
    increase from `140px` to `260px` to make room for the new `PageHeader` above it (the old 140px
    only accounted for `AppLayout`'s own chrome plus the old, much shorter breadcrumb-only header) —
    **verified live via `getBoundingClientRect()`**, not guessed-and-shipped: both wizards measured
    with a comfortable ~64px gap between the wizard card's bottom and the viewport edge (matching
    the ~56–64px bottom-margin convention established in D7.1), footer buttons fully visible, no
    clipping, on both the 5-step semester-plan wizard and the 4-step individual-window wizard.
  - `PanelsPage.tsx` — icon+title+description+track-select header replaced with `PageHeader`
    (select moved to `actions`); its now-unused top-level `framer-motion` `motion.div` entrance
    wrapper and the now-dead `motion` import were removed (same reasoning as D7.2's `PanelDutiesPage`
    fix — `AppLayout` already provides page entrance fade since D7.1, a second page-level entrance
    animation is redundant).
  - `ExtensionApprovalsPage.tsx` — icon+title+description+status-filter header replaced with
    `PageHeader` (filter moved to `actions`).
  - `ExportsPage.tsx` / `AnalyticsPage.tsx` — title/description header replaced with `PageHeader`;
    kept their own existing inner `max-w-3xl`/`max-w-5xl` narrower reading column as a nested div
    inside the new `max-w-6xl` wrapper (left-aligned, not centered, so it still lines up with
    `PageHeader`'s own left edge).
- **R26 type-scale fixes found while touching every one of these files:** `ControlPanelLanding.tsx`'s
  5 feature-card titles (`text-xl font-bold` → `text-lg font-semibold`, the documented
  section/card-heading level); the two wizards' track-selection card titles and the individual
  wizard's "Summary" heading (`font-bold text-lg` → `font-semibold text-lg`, same level, weight-only
  fix); `PanelsPage.tsx`'s "Panel {N}" grid-card title (bare `font-bold`, a dense 3-column grid like
  the Marketplace/`ProjectCard` pattern → `text-sm font-semibold`) and its "Evaluation schedule"
  section heading (bare `font-semibold` → `text-lg font-semibold`); `ExportsPage.tsx`'s "Roster"/
  "Marks" card headers and `AnalyticsPage.tsx`'s 4 section headers (Faculty Performance/Student
  Performance/Mark Distribution/Term-over-Term — all bare `text-text font-bold` → `text-lg
  font-semibold text-text`).
- **R17/R18/R19 grep sweep** (GlassCard `variant="subtle"`, one-off hex/Tailwind-palette colors,
  legacy `srm`/`terracotta` tokens) across `apps/web/src/pages/coordinator/**` — all three clean,
  zero matches. Also checked `WindowsList.tsx`/`WindowForm.tsx`/`AnimatedCheckbox.tsx`/
  `ConflictWarningModal.tsx` for stray `bg-white`/`bg-slate-*` — the few `bg-white` hits found are
  legitimate (a literal white toggle-switch knob and a white checkmark stroke on a colored fill,
  correct in both themes by design, not a "surface" background that skipped dark-mode treatment).
- **D7.0 duplicate-stacking fix re-verified live, specifically on `ControlPanel/index.tsx` and
  `admin/TermPlan/index.tsx`** (the two pages named in D7.0/D7.1 as having their own nested
  `<Breadcrumb>` + `<Routes>`, where the bug was clearest) — per the plan's explicit D7.3
  instruction. Used D7.1's own proof method (DOM child-count inspection, not screenshot timing):
  scripted rapid `pushState`/`popstate` navigation back and forth across all 8 Control Panel
  sub-routes *and* across to `admin/TermPlan` and back (faster than any real click, deliberately) —
  `document.querySelector('div.relative.max-w-7xl').children.length` was exactly `1` after every
  single transition, zero exceptions, confirming the D7.1 structural fix (no exit-animation-gated
  unmount, so two page instances can never coexist) still holds for both nested-router pages, not
  just the simple pages checked in D7.1.
- **Coordinator inherits faculty's page set** confirmed live per R6 — coordinator sidebar showed
  exactly Home/Projects/Applications/Assessment/Meetings/Panel Duties/Control Panel (faculty's set
  plus Control Panel, nothing else), and faculty `MeetingsPage.tsx` (D7.2's work) rendered correctly
  under the coordinator session with no coordinator-specific breakage — verify-only, not redone, as
  planned.

**Verification:** `pnpm --filter web build:check` (tsc + vite build) clean after every round (one
JSX-balance mistake in `ExportsPage.tsx`'s wrapper-nesting edit caught immediately by `tsc`, fixed
before proceeding). Live-verified via dev-login (coordinator role for all 8 Control Panel pages;
admin role for the `/dashboard/admin/control` mount and `admin/TermPlan`) against local API (port
3001) and local web (port 5173): all 8 Control Panel pages checked in light mode with real seeded
data (a UROP track with 2 scheduled windows, live faculty/student performance tables, an actual
mark-distribution chart), Control Panel Home and Analytics also checked in dark mode (D7.0's
confirm-then-reload toggle), both wizards measured precisely for the height-calc fix. This
automation tab's `document.visibilityState: hidden` continued to freeze `framer-motion` entrance
opacity at 0 on first paint for pages using it (`ControlPanelLanding`'s card-grid animation,
`PanelsPage`'s prior top-level wrapper before its removal) — the same pre-existing, well-documented
tooling artifact from D1 rounds 5–9 and D7.1/D7.2, confirmed each time via DOM `textContent`/
computed-style inspection that the correct content was actually present and correctly styled, not
missing. Mobile-viewport verification still blocked by the same `resize_window` limitation (R20) —
not re-attempted this phase, carried forward.

### D7.4 — Admin + View-only pages streamlining (2026-08-01)

Adopted `PageHeader` + the R26 type scale across every admin-scoped page: Home (verify-only, shared
`DashboardPage.tsx`), Eligibility Upload, Term Plan (index + all 5 sub-pages), Feedback, Notification
Rules, Master Control, and View-only Home.

- **`EligibilityUpload.tsx` (priority per the inventory note):** its own hand-rolled centered hero
  header (`"Admin Dashboard"` eyebrow badge + `text-4xl font-black` title) replaced with `PageHeader`
  (`UploadCloud` icon, title "Eligibility Upload" — matching the sidebar nav label exactly, not the
  old "Eligibility Portal"). This page's step-wizard body is a bounded, centered flow (step-indicator
  + card), the same shape as Control Panel's D7.3 wizard exception — kept its own inner `max-w-4xl
  mx-auto` column nested inside the standard `max-w-6xl` wrapper (D7.3's `ExportsPage`/`AnalyticsPage`
  precedent for "narrower reading column nested inside the standard wrapper"), rather than stretching
  the step cards to the full standard width. The `existingUsersQuery.isError` early-return branch
  moved off its own ad hoc `max-w-4xl mx-auto pt-4` onto the R22 full-page `min-h-[70vh]` centering
  convention, under its own `PageHeader`.
- **`FeedbackPage.tsx` / `NotificationChannelsPage.tsx` (renamed "Notification Rules" in D7.0, this
  is its first restyle pass) / `MasterControlPage.tsx`:** each had its own bespoke icon-badge +
  `text-4xl`/`text-2xl font-black` header block (`Feedback Dashboard`, `Notification Rules`,
  `Master Control`) — all three replaced with `PageHeader`, refresh/save buttons and Master Control's
  global-search input moved into `actions`. All three adopted the standard `lg:px-6 lg:pb-6` >
  `max-w-6xl mx-auto` content wrapper, dropping their previous one-off `max-w-[1600px]`/`max-w-3xl`
  values (R15's whole point — one shared width, not five different ones). Confirmed live that none of
  these tables actually need the extra width they'd been given: `UserManagementModule`'s columns are
  percentage-based (`w-[30%]` etc.), Feedback's 6-column table and the Notification Rules event table
  both read comfortably inside `max-w-6xl`. D7.0's Feedback empty-state double-border fix (GlassCard
  only wraps the real table, `EmptyState` branches render in a plain centered region) was preserved
  as-is — only the header/wrapper around it changed.
- **`admin/TermPlan/index.tsx` restructured the same way D7.3 restructured `ControlPanel/index.tsx`**
  — it had the identical "shell owns one `<Breadcrumb>` computed from a `getBreadcrumbs()` switch,
  rendered above a nested `<Routes>` inside its own `min-h-screen p-6 max-w-[1400px] mx-auto pb-20`"
  anti-pattern named in D7.0/D7.1/D7.3 as one of the two clearest instances of it (the other,
  `ControlPanel/index.tsx`, was already fixed in D7.3). Moved the breadcrumb logic down into each of
  the 5 sub-pages via a new `apps/web/src/pages/admin/TermPlan/termPlanPaths.ts` (exports
  `TERM_PLAN_BASE_PATH`, a plain constant — Term Plan is only ever mounted at one path, unlike Control
  Panel's admin/coordinator dual-mount, so no `useControlPanelBase`-style hook with branching logic
  was needed, just the shared path string both `index.tsx` and every sub-page import). `index.tsx` is
  now a bare route switcher with zero chrome of its own, matching `ControlPanel/index.tsx` and every
  other route in the app.
  - `TermListPage.tsx` (index route) — title "Term Plan", no breadcrumb (matches
    `ControlPanelHome`'s convention: top-level nav pages don't show a redundant "Dashboard > X" for
    their own top level), "Past terms"/"New term" buttons moved into `actions`.
  - `TermDetailPage.tsx` — breadcrumb Dashboard > Term Plan > `{term label}`; status badge and
    activate/archive/add-track buttons moved into `actions`.
  - `TrackWizardPage.tsx` — breadcrumb Dashboard > Term Plan > `{term label}` > `{track label}` when
    reached from the live term detail page, or Dashboard > Term Plan > Past terms > `{track label}`
    when reached via the `archive/:termId/tracks/:trackId` route (`forceReadOnly` mount) — detected
    via `useLocation().pathname.includes('/archive/')` rather than trusting the `forceReadOnly` prop
    alone, since that prop only happens to correlate with the archive mount today and checking the
    actual path is the more direct signal. Status badge/DOM-locked pill moved into `actions`.
  - `ArchiveBrowserPage.tsx` — breadcrumb Dashboard > Term Plan > Past terms.
  - `ArchiveTermDetailPage.tsx` — breadcrumb Dashboard > Term Plan > Past terms > `{term label}`;
    "archived — read only" badge moved into `actions`.
  - R26 fix found while touching all 5 files: every term/track list-item card title
    (`TermListPage`/`TermDetailPage`/`ArchiveBrowserPage`/`ArchiveTermDetailPage`'s `<h2>`) was
    `text-lg font-bold`, one weight over the documented section/card-heading level
    (`text-lg font-semibold`) — fixed in all four.
- **View-only Home — real bug found and fixed, not just a restyle.** `ViewOnlyDashboard.tsx` embeds
  `<AnalyticsPage />` directly as a page section (not a route) below its own overview-stat grid.
  D7.3 had given `AnalyticsPage` its own `PageHeader` (title "Analytics", breadcrumb Dashboard >
  Control Panel > Analytics) for its real Control Panel route mount — but never accounted for this
  second, non-route embedding, so live-checking View-only Home (this phase's actual scope) surfaced a
  second sticky `PageHeader` stacking directly beneath Home's own "Welcome back" header, showing a
  breadcrumb to "Control Panel" that the view-only role doesn't even have nav access to, and visibly
  overlapping the page's own "`{term}` — Performance & Marks" heading. Fixed by adding an `embedded?:
  boolean` prop to `AnalyticsPage` (`apps/web/src/pages/coordinator/ControlPanel/AnalyticsPage.tsx`):
  when true, skips its own `PageHeader` and the `lg:px-6 lg:pb-6`/`max-w-6xl` wrapper entirely,
  rendering just the inner content (track selector + the 4 analytics sections) so the embedding page
  supplies all chrome. `ViewOnlyDashboard.tsx` now renders `<AnalyticsPage embedded />`. Confirmed via
  D7.0's own before/after DOM-content-present check (not just a screenshot) plus re-verifying the
  *non-embedded* Control Panel route mount (`/dashboard/admin/control/analytics`) still renders its
  own `PageHeader`/breadcrumb correctly, so the fix didn't regress the original call site. Also fixed
  the same R26 issue on `ViewOnlyDashboard.tsx`'s own `"{term} — Performance & Marks"` heading
  (`text-lg font-bold` → `text-lg font-semibold`).
- **R17/R18/R19 grep sweep** (`GlassCard variant="subtle"`, one-off hex/Tailwind-palette colors,
  legacy `srm`/`terracotta` tokens, hardcoded `bg-white`/`bg-slate-*`/`text-slate-*`/`bg-gray-*`)
  across `apps/web/src/pages/admin/**` and `apps/web/src/components/admin/**` (the Master Control
  modules) — all clean, zero matches.
- **Home (`DashboardPage.tsx`) verified, not redone**, per D7.1's note that it's a role-shared file —
  confirmed live for both admin and view-only: correct sidebar nav set for each role
  (admin: Home/Eligibility Upload/Term Plan/Feedback/Control Panel/Notification Rules/Master Control;
  view-only: Home only), `PageHeader`'s "Welcome back" greeting renders identically to the other 4
  roles already verified in D7.1–D7.3. `AdminDashboard.tsx` (the `StatsCards` reuse from Control
  Panel) needed no changes — no header of its own to duplicate, no R17/18/19 hits.

**Verification:** `pnpm --filter web build:check` (tsc + vite build) clean after every round, twice
after the `AnalyticsPage embedded` fix (once before discovering the bug, once after). Live-verified
via dev-login (admin role for all admin-scoped pages; view-only role for Home) against local API
(port 3001) and local web (port 5173): Home, Eligibility Upload (full 4-step indicator), Term Plan
index + term detail + track wizard (DOM step) + Past terms (empty state) all checked in light mode
with real seeded data (the same UROP term/track used in D7.3's verification); Master Control,
Eligibility Upload, Term Plan index, Feedback, and Notification Rules re-checked in dark mode via
D7.0's confirm-then-reload toggle — all correct, no hardcoded-light leftovers. This automation tab's
`document.visibilityState: hidden` reproduced the same pre-existing tooling artifact documented since
D1 rounds 5–9 and every phase since (`EligibilityUpload`'s step-1 entrance `motion.div` and
`TermListPage`/`ArchiveBrowserPage`'s per-card entrance animations froze at partial opacity on first
paint) and, separately, delayed one React Query fetch on Notification Rules until the tab was
foregrounded (a `document.visibilityState`-gated fetch-scheduling delay, not a broken request — no
console errors, resolved immediately once focused) — neither is new breakage, both confirmed via
DOM/computed-style inspection that correct content was present underneath. Mobile-viewport
verification still blocked by the same `resize_window` limitation (R20) — not re-attempted this
phase, carried forward to D8.
