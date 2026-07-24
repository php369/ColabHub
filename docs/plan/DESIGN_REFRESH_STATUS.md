# Design refresh — execution trace

Canonical plan: [DESIGN_REFRESH_PLAN.md](DESIGN_REFRESH_PLAN.md). Canonical tokens/patterns:
[../design/SIGNAL_DESIGN_SYSTEM.md](../design/SIGNAL_DESIGN_SYSTEM.md).

Before executing phase N, confirm phase N−1 is `DONE` below and spot-check its evidence bullets.
Append an evidence entry here (and flip the status) before ending any session that made progress —
this file is what lets a fresh session pick up exactly where the last one stopped.

## Phase status

| Phase | Scope | Status | Date | Commit |
|---|---|---|---|---|
| D0 | Token foundation & framer-motion/investigation | NOT STARTED | | |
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

(Empty — first entry lands when D0 completes.)
