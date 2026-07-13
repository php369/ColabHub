# Phase 0 notes — Foundation & safety net

Executed 2026-07-13. Companion to [MASTER_PLAN.md](MASTER_PLAN.md) / [PHASE_STATUS.md](PHASE_STATUS.md).

## 1. JWT secret rotation (D15) — ACTION REQUIRED ON RENDER

`apps/api/tokens.txt` (long-lived prod JWTs committed to git history) motivated this. Done in P0:

- New `JWT_SECRET` / `JWT_REFRESH_SECRET` generated and written to the local `apps/api/.env`
  (gitignored). Rotating the secret invalidates **all** previously issued access + refresh tokens,
  including everything in `tokens.txt`'s history.
- Deleted the token-minting tooling: `apps/api/scripts/generate-tokens.js` and the frontend
  mock-auth path (`apps/web/src/utils/mockAuth.ts` + the `mock_role`/`mock_token` URL handling in
  `authStore.ts`).

**Manual step (only the owner can do this):** in the Render dashboard for `srm-portal-api`, set new
values for `JWT_SECRET` and `JWT_REFRESH_SECRET` (generate with
`node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`), then redeploy.
Until then, tokens signed with the leaked-era production secret remain valid **in production**.
Recommended at the same time (also present in git history / local files at some point): rotate the
MongoDB Atlas password, Supabase service-role key, and Google OAuth client secret.

## 2. Input hardening

- Global JSON/urlencoded body limit dropped from 10 MB to `JSON_BODY_LIMIT` (default **1 MB**);
  `/api/v1/eligibility` keeps an 8 MB ceiling for CSV-in-JSON uploads. Binary files go through
  multer (50 MB, unchanged). Oversized bodies → **413 PAYLOAD_TOO_LARGE**.
- New `payloadGuard` middleware (mounted globally): rejects any body string field > 20 000 chars
  (8 M on the eligibility prefix), arrays > 10 000 items, nesting > 20 levels → **400
  PAYLOAD_FIELD_TOO_LARGE** with the offending field path.
- Feedback routes got real zod schemas (title ≤ 200, description ≤ 5000, adminNotes ≤ 5000, all
  context fields capped). The feedback widget mirrors the caps with `maxLength` + live counters.
- Per-field caps for the remaining domain forms follow their owning phases (P3 applications,
  P4 MoM, P5 submissions) on top of this safety net.

## 3. New foundation modules (used by all later phases)

| Module | Path |
|---|---|
| SystemConfig model (singleton) | `apps/api/src/models/SystemConfig.ts` |
| Cached config service + `isEmailAllowed()` | `apps/api/src/services/systemConfigService.ts` |
| Admin API | `GET/PUT /api/v1/admin/system-config` in `apps/api/src/routes/admin.ts` |
| AuditLog model | `apps/api/src/models/AuditLog.ts` |
| `audit()` helper (never throws) | `apps/api/src/services/auditService.ts` |
| Notification model (in-app + email outbox) | `apps/api/src/models/Notification.ts` |
| Email adapter (Resend / log-only) | `apps/api/src/services/notifications/emailAdapter.ts` |
| Template registry | `apps/api/src/services/notifications/templates.ts` |
| `sendNotification()` | `apps/api/src/services/notifications/notificationService.ts` |

Email/domain sign-in rules now read SystemConfig (`allowedEmailDomains` + `allowlistEmails`, D2)
in `googleAuth.verifyDomainRestriction`, the User model email validator, and the auth routes'
error copy. A bootstrap fallback (`srmap.edu.in`) applies only until the seed runs — remove in P1.

New env vars (all optional): `RESEND_API_KEY` (absent → log-only email), `EMAIL_FROM`,
`JSON_BODY_LIMIT`.

## 4. Seed script v1 (D2)

`pnpm --filter @srm-portal/api seed --yes` — **drops the whole database**, then creates:
SystemConfig (SRM University-AP, domain `srmap.edu.in`, allowlist `patelpoojan308@gmail.com`),
admins `krish_nariya@srmap.edu.in` + `patelpoojan308@gmail.com` (googleId pending until first
sign-in), and a `seed.run` audit row. Refuses `NODE_ENV=production` unless `SEED_ALLOW_PROD=true`.

## 5. Test & build baseline

Baseline before P0 (2026-07-13): API tests **66 failed / 92 passed** (12 of 15 suites failing);
API `tsc` build green; web `vite build` green but `build:check` (tsc) **failing** with 15 errors
(mockAuth type drift, missing `vite/client` types, dead `Submission` type exports, `error` prop on
`Input`, `.tsx` import in `main.tsx`).

After P0: API tests **46 passed / 0 failed** (4 suites), web `build:check` green, API build green.

- **Quarantined suites** (12, listed in `jest.config.js` `testPathIgnorePatterns`): written against
  the pre-refactor domain model (plain `student` role, `User.profile/preferences`, old `req.user`
  shape, stale auth mocks). They get rewritten with the P1 remodel — do not un-quarantine before then.
- **New suite:** `src/__tests__/p0/foundation.test.ts` — config-driven email rules, User validator,
  audit writes, payloadGuard rejections, notification log-only flow, template escaping.

### CI-able scripts

| Check | Command |
|---|---|
| API type-check/build | `pnpm --filter @srm-portal/api build` |
| API tests | `pnpm --filter @srm-portal/api test` |
| Web type-check + build | `pnpm --filter web build:check` |
| Web build (no tsc, what Vercel runs) | `pnpm --filter web build` |
| Seed (destructive) | `pnpm --filter @srm-portal/api seed --yes` |
