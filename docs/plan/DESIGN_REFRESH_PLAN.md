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
of them to the same system. If a page's current layout is genuinely inconvenient for users (not
just unstyled), fixing the layout is in scope — flag the change when it happens, don't silently
redesign without noting why.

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
- **D3 — Student surfaces.** Home, Application (incl. R12's "Marketplace" sub-tab rename),
  Submission, Assessment, Meetings, and their sub-pages.
- **D4 — Faculty surfaces.** Home, Projects, Applications, Assessment, Meetings, Panel Duties.
- **D5 — Coordinator surfaces.** Faculty pages inherited from D4 (verify, don't redo) + Control
  Panel and all its sub-pages (windows, wizards, grading, extensions, panels, exports, analytics).
- **D6 — Admin surfaces.** Home, Eligibility Upload (priority per inventory note), Term Plan
  wizard, Feedback, Notifications, Master Control. Plus **View-only** (Home) — give it a real,
  non-plain UI, not a stripped-down afterthought.
- **D7 — Cross-cutting QA & performance pass.** Full responsive sweep (all roles × 360/768/1024/
  1440), dark mode verification, contrast check on glass/blur elements (accessibility — text over
  translucent backdrops), bundle-size check against the 3k–10k user performance constraint (R10),
  full flicker re-verification (R9) with live navigation, final build green.

## Verification note (contrast with the backend refactor's phases)

Every `P9A.*`/`P9A.6`/`P9A.7` evidence entry in the backend `PHASE_STATUS.md` states verification
was code-reading + `tsc` only, explicitly for lack of a browser tool. That constraint doesn't
apply here — Chrome browser automation tools are available this session. Every `D*` phase that
touches a visible surface must include an actual dev-server look, not just a compile check.
