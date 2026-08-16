# Project Portal

## Any commits and push, do not mention Claude as Co-Author.

Single-tenant, per-university project management portal. SRM University-AP is the first deployment.

## For visual verification, it happens on port 5173 only becuase the backend is connected to this port, in terms of google auth and render. If there is already port being used, turn that off and start our server on 5173. But before that, if any api files are edited, then they need to be commited to render before visual verification, so please prompt me to first commit those and then proceed with visual verification. For multiple viewport test, use the viewport html to test all at once without me needing manual setting of dimension in developer console.

**Before ANY frontend-touching work in the monetization or premium-refresh tracks (and any other
look/layout/motion/scroll change), read `docs/design/FRONTEND_DESIGN_GUIDE.md` first** — it is the
canonical design system + verification bar, with the approved public pages (landing/login/legal/
verify) as the reference implementation.

## Monetization & institute-admin — fourth track, READ THIS TOO (task active)

A fourth, independent initiative adds real monetization (Razorpay recurring billing, itemized
invoicing, promo codes) and a new per-institute `institute-admin` role on top of the multi-tenancy
work above:

- **Plan (canonical):** `docs/plan/MONETIZATION_PLAN.md` — phases M0–M8, locked decisions
  MD1–MD11, the payment/DNS/access `Institute.accessState` state machine that the whole track hangs
  off of.
- **Execution trace:** `docs/plan/MONETIZATION_STATUS.md` — same protocol as the other status
  files: verify the prerequisite phase is `DONE` before starting the next, spot-check its evidence,
  update on completion.

When the user says "execute monetization phase N" (or similarly references pricing, Razorpay,
institute-admin, promo codes, or billing), follow the protocol at the top of
`MONETIZATION_PLAN.md`.

## Premium visual refresh — fifth track, READ THIS TOO (task active)

A fifth, independent initiative is a second, more ambitious visual pass beyond the Design Refresh
track above — new typography (Google Sans headings, system-font body), a reworked landing/login/
footer shell, and deeper-than-restyle redesign (layout, states, motion, not just tokens) across
every page, role by role:

- **Plan (canonical):** `docs/plan/PREMIUM_UX_PLAN.md` — phases V0–V10, locked decisions VD1–VD9.
  Supersedes `SIGNAL_DESIGN_SYSTEM.md`'s typography lock (VD1); everything else in that doc that
  isn't explicitly superseded stays in force.
- **Execution trace:** `docs/plan/PREMIUM_UX_STATUS.md` — same protocol as the other status files.

When the user says "execute premium refresh phase N" (or similarly references the pricing page's
visual design, the landing page redesign, or Google Sans typography), follow the protocol at the
top of `PREMIUM_UX_PLAN.md`.

## Active refactor — READ THIS FIRST (task ended)

A 10-phase production refactor is in progress:

- **Plan (canonical):** `docs/plan/MASTER_PLAN.md` — phases P0–P9, 17 locked product decisions
  (D1–D17: do NOT re-ask the user these), target domain architecture, per-phase verification criteria.
- **Execution trace:** `docs/plan/PHASE_STATUS.md` — before executing phase N, verify phase N−1 is
  `DONE` there and spot-check its evidence bullets; update it when a phase completes.

When the user says "execute phase N", follow the protocol at the top of MASTER_PLAN.md.

## Active visual design refresh — separate track, READ THIS TOO (task ended)

A full frontend visual restyle (features/content untouched, look-and-feel only) is in progress,
independent of the phase refactor above:

- **Plan (canonical):** `docs/plan/DESIGN_REFRESH_PLAN.md` — phases D0–D7, locked decisions
  R1–R12, full page inventory by role. Uses `D*` phase numbers to avoid clashing with the
  refactor's `P*` numbers — they are unrelated tracks.
- **Design tokens/patterns (canonical):** `docs/design/SIGNAL_DESIGN_SYSTEM.md` — the frozen
  Signal design system (colors, type, spacing, motion, sidebar/glass chrome spec, component
  patterns) extracted from a Claude Design exploration. Implementation follows this file, not the
  live Claude Design project.
- **Execution trace:** `docs/plan/DESIGN_REFRESH_STATUS.md` — same protocol as `PHASE_STATUS.md`:
  verify phase D(N−1) is `DONE` before starting D(N), spot-check its evidence, update on completion.

When the user says "execute design phase N" (or similarly references the design refresh), follow
the protocol at the top of `DESIGN_REFRESH_PLAN.md`, not the backend refactor's protocol.

## Platform generalization / multi-tenancy — third track, READ THIS TOO (task ended)

A third, independent initiative turns the portal from single-tenant (SRM-AP only) into a true
multi-university platform, plus two grade-visibility/window bug fixes on the existing single-tenant
code:

- **Plan (canonical):** `docs/plan/GENERALIZATION_PLAN.md` — phases W1–W2 (bug fixes, ship first)
  then G0–G13 (multi-tenancy build-out), locked decisions GD1–GD11. Uses `W`/`G` phase prefixes and
  `GD`-numbered decisions to avoid clashing with `MASTER_PLAN.md`'s `D1`–`D29` decisions or
  `DESIGN_REFRESH_PLAN.md`'s `D0`–`D9` phases.
- **Execution trace:** `docs/plan/GENERALIZATION_STATUS.md` — same protocol as the other two status
  files: verify the prerequisite phase is `DONE` before starting the next, spot-check its evidence,
  update on completion.

When the user says "execute generalization phase N" (or similarly references institute enrollment,
multi-university, or the grade-visibility fix), follow the protocol at the top of
`GENERALIZATION_PLAN.md`.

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

Main model is Sonnet 5. Consult the advisor at these checkpoints, not on routine turns:

- Before starting a new phase from MASTER_PLAN.md — validate the plan for that phase before executing it.
- Before marking a phase `DONE` in PHASE_STATUS.md — verify evidence bullets actually satisfy the phase's criteria.
- Before any schema change (Mongoose models, SystemConfig/TermTrack structure) — these are hard to
  reverse once data exists.
- When a bug or test failure recurs after a second fix attempt.
- Do NOT consult the advisor for routine implementation, styling, or single-file edits — Sonnet 5
  handles those directly.


## Portal is being generalised, so we dont use hardcoded IDP,UROP,Capstone anywhere, nor SRM branding hardcoded. (eg. srm logo, svgs, etc)
Every legacy traces still in code even after extensive master plan needs a careful strict analysis and fix.