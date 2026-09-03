# ColabHub

ColabHub is a multi-tenant project-management platform for universities and institutions. Each
institute self-enrols, gets its own isolated workspace, and runs its research/capstone project
lifecycle end to end — project proposals and applications, group formation, scheduled assessments
with Google Meet + Calendar sync, file submissions, grading and grade-release windows, meeting
minutes with digital signing, and notifications.

Nothing is hardcoded to a single institution. Institute name, branding, project types, assessment
names, email domains, and term structure are all configuration read at runtime.

- **Web:** `colabhub.in`
- **Package manager:** pnpm workspaces (monorepo)

## Architecture

| Package | Stack | Deploy target |
|---|---|---|
| `apps/web` | React 18 · Vite · TypeScript · Tailwind · HeroUI / Radix · TanStack Query · Zustand · Framer Motion | Vercel |
| `apps/api` | Node · Express · TypeScript · Mongoose (MongoDB) · Zod | Render |
| `packages/ui` | Shared React component library | — |
| `packages/config` | Shared ESLint / Prettier / Tailwind / TypeScript configs | — |

**Integrations:** Google OAuth 2.0 + Calendar/Meet · Cloudflare R2 (S3-compatible private file
storage) · Amazon SES / Resend (transactional email) · MSG91 (SMS OTP) · Cloudflare Turnstile
(bot protection) · Razorpay (recurring billing + invoicing) · Sentry (error tracking).

## Roles

- **student** — applies to projects, joins groups, submits work, attends assessments.
- **faculty** — owns projects, reviews applications, runs assessments, grades. May also hold a
  coordinator flag for term-wide administration.
- **view-only** — read-only oversight (deans / HODs).
- **institute-admin** — tenant-scoped administrator for one institute (billing, users, config).
- **admin** — cross-institute platform owner (global, not bound to any institute).

## Getting started

### Prerequisites

- Node.js 18+
- pnpm 8+ (repo pins `pnpm@10.20.0` via `packageManager`)
- A MongoDB instance (local or Atlas)

### Setup

```bash
git clone <repository-url>
cd ColabHub
pnpm install

cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
# fill in the values — see the comments in each .env.example

pnpm dev            # runs web (5173) and api (3001) in parallel
```

The web app must be served on **port 5173** for Google OAuth and backend redirects to resolve.

### Environment variables

Both `.env.example` files are the source of truth and document every variable inline. Minimum to
boot locally:

**`apps/api/.env`** — `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (`${FRONTEND_URL}/auth/callback`), `FRONTEND_URL`.
R2, email (SES/Resend), SMS (MSG91), Turnstile, and Razorpay are optional — each falls back to a
log-only / disabled mode when its credentials are absent.

**`apps/web/.env`** — `VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID`.

## Scripts

Run from the repo root:

| Command | Description |
|---|---|
| `pnpm dev` | Start web + api dev servers |
| `pnpm build` | Build every package |
| `pnpm test` | Run all test suites |
| `pnpm lint` | Lint every package |
| `pnpm type-check` | Type-check every package |
| `pnpm seed` | Seed the database with demo data |

Per-app:

- **Web build (no type-check):** `pnpm --filter web build` — use `build:check` for `tsc` validation.
- **API type-check:** `tsc -p apps/api/tsconfig.build.json`
- **Web E2E:** `pnpm --filter web test:e2e` (Playwright)
- **API tests:** `pnpm --filter api test` (Jest + mongodb-memory-server)

Every change must leave both builds green.

## Testing

```bash
pnpm --filter web test            # Vitest unit tests
pnpm --filter web test:e2e        # Playwright end-to-end
pnpm --filter api test            # Jest unit + integration
pnpm --filter api test:coverage   # with coverage
```

## API docs

Swagger / OpenAPI UI is served at `/docs` on the API (e.g. `http://localhost:3001/docs` in dev).

## Project layout

```
apps/
  web/                  React frontend
    src/
      components/       feature + shared UI components
      contexts/  hooks/  pages/  services/  stores/  utils/
      e2e/             Playwright specs
  api/                  Express backend
    src/
      config/  middleware/  models/  routes/  services/  utils/
      scripts/         seed / migration / maintenance scripts
      __tests__/       Jest suites
packages/
  ui/                   shared component library
  config/               shared tooling configs
docs/
  design/              FRONTEND_DESIGN_GUIDE.md — canonical design system
  plan/                phased execution plans + status traces
_legacy-backup/         gitignored quarantine of dead files (never import from it)
```

## Contributing

- TypeScript throughout; follow the existing ESLint + Prettier config.
- Server-side validation is the source of truth — every free-text field has a length cap.
- Every DB mutation is audited via the audit helper; every notification goes through the
  notification service interface.
- No hardcoded institution specifics — read from `SystemConfig` / `TermTrack`. Literals are only
  allowed in seed data.
- Frontend look/layout/motion work: read `docs/design/FRONTEND_DESIGN_GUIDE.md` first.

## License

Private and proprietary. All rights reserved.
