# SRM Project Portal (IDP / UROP / Capstone management)

Single-tenant, per-university project management portal. SRM University-AP is the first deployment.

## Active refactor — READ THIS FIRST

A 10-phase production refactor is in progress:

- **Plan (canonical):** `docs/plan/MASTER_PLAN.md` — phases P0–P9, 17 locked product decisions
  (D1–D17: do NOT re-ask the user these), target domain architecture, per-phase verification criteria.
- **Execution trace:** `docs/plan/PHASE_STATUS.md` — before executing phase N, verify phase N−1 is
  `DONE` there and spot-check its evidence bullets; update it when a phase completes.

When the user says "execute phase N", follow the protocol at the top of MASTER_PLAN.md.

## Repo layout

pnpm monorepo:

- `apps/web` — React 18 + Vite + Tailwind + HeroUI/Radix (deployed on Vercel)
- `apps/api` — Express + Mongoose (MongoDB) + Supabase storage (deployed on Render)
- `packages/config`, `packages/ui`
- `_legacy-backup/` — gitignored quarantine of dead files (restore point only; never import from it)

Production: web at projects.srmap.poojanhp.com, API at srm-portal-api.onrender.com.

## Build / verify

- Web: `pnpm --filter web build` does NOT type-check — use `build:check` for tsc validation.
- API: `tsc -p apps/api/tsconfig.build.json`
- Every phase/change must leave both builds green.

## Gotchas

- `.gitignore` ignores all `*.md` by default; only `docs/**/*.md` and `CLAUDE.md` are excepted.
  Any new tracked markdown needs its own exception.
- API has a compatibility route for a legacy `/api/v1/api/v1` URL-duplication frontend bug.
- Some stale tests reference a removed plain `student` role (pre-refactor roles are
  `idp-student`/`urop-student`/`capstone-student`; the refactor's P1 collapses them to `student`).

## Standing rules (from MASTER_PLAN.md — apply to all new code)

- No hardcoded institution specifics (names, email domains, project types, assessment names) —
  read from `SystemConfig` / `TermTrack` config; literals allowed only in seed data.
- Audit every DB mutation via the audit helper (built in P0).
- All notifications go through the notification service interface (Resend-backed; log-only without credentials).
- Server-side validation is the source of truth; every free-text field has length caps.

## Model usage policy

Main model is Sonnet 5. Consult the advisor (Fable 5) at these checkpoints, not on routine turns:

- Before starting a new phase from MASTER_PLAN.md — validate the plan for that phase before executing it.
- Before marking a phase `DONE` in PHASE_STATUS.md — verify evidence bullets actually satisfy the phase's criteria.
- Before any schema change (Mongoose models, SystemConfig/TermTrack structure) — these are hard to
  reverse once data exists.
- When a bug or test failure recurs after a second fix attempt.
- Do NOT consult the advisor for routine implementation, styling, or single-file edits — Sonnet 5
  handles those directly.


## Portal is being generalised, so we dont use hardcoded IDP,UROP,Capstone anywhere, nor SRM branding hardcoded. (eg. srm logo, svgs, etc)
Every legacy traces still in code even after extensive master plan needs a careful strict analysis and fix.