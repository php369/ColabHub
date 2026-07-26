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
| D1 | Shell rebuild (sidebar/AppLayout) + flicker fix (R9) | NOT STARTED | | |
| D2 | Public/auth surfaces + legal | NOT STARTED | | |
| D3 | Student surfaces | NOT STARTED | | |
| D4 | Faculty surfaces | NOT STARTED | | |
| D5 | Coordinator surfaces (Control Panel) | NOT STARTED | | |
| D6 | Admin surfaces + View-only | NOT STARTED | | |
| D7 | Cross-cutting QA & performance pass | NOT STARTED | | |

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
